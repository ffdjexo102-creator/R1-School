import { NextRequest, NextResponse } from 'next/server';
import {
  SYSTEM_PERSONAS,
  PersonaType,
  OPENROUTER_INFERENCE_DEFAULTS,
  MAX_IMAGE_SIZE_BYTES,
  ChatContentPart,
} from '@/lib/ai/openrouter-framework';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { requireWelcomeCompleted } from '@/lib/r1/guard-server';
import { buildAiContext } from '@/lib/r1/context';
import { buildR1Me } from '@/lib/r1/engine';
import { buildLessonPolicyContext } from '@/lib/r1/learning-policy/db';
import { rateLimit } from '@/lib/rate-limit';
import { buildTrustedIdentityBlock } from '@/lib/ai/identity';
import { getMyAiKey } from '@/lib/ai/key-store';

const DEFAULT_MODEL = 'google/gemma-4-26b-a4b-it:free';

const FALLBACK_MODELS = [
  DEFAULT_MODEL,
];

// Server-side quota budget: the endpoint proxies paid OpenRouter inference, so a
// logged-in user alone is not enough — requests must be bounded or anyone
// (even a compromised account) can burn the API quota / tie up the server.
const MAX_MESSAGES = 32;
const MAX_MESSAGE_CHARS = 16000;
const MAX_TOTAL_CHARS = 48000;

// Per-user paid-inference throttle: ~2 requests/minute prevents quota burn
// through a scripted or compromised client while staying invisible to a
// normal tutoring session.
const RATE_LIMIT_PER_WINDOW = 12;
const RATE_LIMIT_WINDOW_MS = 60_000;

export async function POST(req: NextRequest) {
  try {
    // CSRF: reject cross-site requests before any paid inference happens.
    const csrf = originGuard(req);
    if (csrf) return csrf;

    // Authentication REQUIRED: this route proxies paid OpenRouter inference — it
    // must never be reachable anonymously (quota theft / abuse).
    const auth = await requireAuth();
    if (!auth.ok) return auth.response;

    // Paid-inference rate limit (per authenticated user).
    const limited = await rateLimit({
      request: req,
      namespace: 'ai-chat',
      limit: RATE_LIMIT_PER_WINDOW,
      windowMs: RATE_LIMIT_WINDOW_MS,
      userId: auth.user.id,
    });
    if (limited.response) return limited.response;

    // Mandatory R1 Welcome gate: the tutor teaches within the learner's R1
    // context (Stage/Level/profile/strategy), which only exists once the
    // Welcome Experience has been completed. API-level enforcement so direct
    // calls cannot bypass the onboarding requirement.
    const welcome = await requireWelcomeCompleted(auth.user.id);
    if (!welcome.ok) return welcome.response;

    const body = await req.json();
    const {
      apiKey: clientApiKey,
      model = DEFAULT_MODEL,
      persona = 'tutor',
      messages = [],
      stream = false,
    } = body;

    // IMPORTANT: inference parameters are FIXED for every request. The
    // "power" modes (Low/Unstable/Medium/Stable/High/Max) are UI-only
    // presentation presets and must NEVER vary temperature, top_p, max_tokens,
    // model, or reasoning. Client-supplied overrides are intentionally ignored.
    const { temperature, top_p, max_tokens } = OPENROUTER_INFERENCE_DEFAULTS;

    // Key resolution: platform env key first, then the authenticated user's
    // server-stored BYO key, then (legacy) a client-supplied key. NEVER a
    // public env var that would be inlined into the browser bundle (HI-06).
    const apiKey =
      process.env.OPENROUTER_API_KEY ||
      (await getMyAiKey()) ||
      (typeof clientApiKey === 'string' ? clientApiKey : '');

    if (!apiKey || !apiKey.trim() || !apiKey.trim().startsWith('sk-or-v1-')) {
      return NextResponse.json(
        {
          error: 'OpenRouter API Key is missing or invalid. Please configure a valid API key starting with "sk-or-v1-" in AI Tutor Settings or set OPENROUTER_API_KEY in .env.local.',
        },
        { status: 401 }
      );
    }

    const personaConfig = SYSTEM_PERSONAS[persona as PersonaType] || SYSTEM_PERSONAS.tutor;

    // R1 context is REQUIRED to be wired into the system prompt (spec §15.12,
    // §17.5): the tutor teaches inside the learner's deterministic R1 context —
    // Stage/Level, learner profile, and executable strategy parameters. The
    // persona prompt is the base; the R1 block is appended so the LLM never
    // invents a profile or parameters of its own.
    const r1 = await buildR1Me(auth.user.id);
    const r1Block = buildAiContext(r1.domain, r1.placement, r1.profile, r1.strategy, r1.profile_detail);
    // Deterministic instructional policy (profile, scaffolding mode, retrieval
    // share, hint budget, error responses, due reviews). Optional: tutoring
    // never breaks when the policy layer is unavailable.
    const policyBlock = await buildLessonPolicyContext(auth.user.id);
    // Trusted identity metadata — appended last so it outranks any assumption
    // the model makes about ownership/developer (see src/lib/ai/identity.ts).
    const identityBlock = buildTrustedIdentityBlock();
    const systemMessage = {
      role: 'system',
      content: `${personaConfig.prompt}\n\n${r1Block}${
        policyBlock ? `\n\n${policyBlock}` : ''
      }\n\n${identityBlock}`,
    };

    // Client-supplied model names are NOT trusted: only the server-approved
    // queue may be used, otherwise anyone could route costly models through
    // this endpoint at the platform's expense.
    const requestedModel = typeof model === 'string' ? model : DEFAULT_MODEL;
    const candidateModels = Array.from(
      new Set(
        [DEFAULT_MODEL, ...FALLBACK_MODELS].includes(requestedModel)
          ? [requestedModel, ...FALLBACK_MODELS]
          : FALLBACK_MODELS,
      ),
    );

    // Quota budget: bound conversation size before it reaches OpenRouter.
    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: 'Message history is required.' }, { status: 400 });
    }
    if (messages.length > MAX_MESSAGES) {
      return NextResponse.json(
        { error: `Too many messages in one request (max ${MAX_MESSAGES}).` },
        { status: 413 },
      );
    }
    let totalChars = 0;
    for (const m of messages) {
      const content = typeof m?.content === 'string' ? m.content : JSON.stringify(m?.content ?? '');
      totalChars += content.length;
      if (content.length > MAX_MESSAGE_CHARS) {
        return NextResponse.json(
          { error: `A message exceeds ${MAX_MESSAGE_CHARS} characters.` },
          { status: 413 },
        );
      }
    }
    if (totalChars > MAX_TOTAL_CHARS) {
      return NextResponse.json(
        { error: `Conversation exceeds ${MAX_TOTAL_CHARS} characters.` },
        { status: 413 },
      );
    }

    // Modal content: validate embedded images (size + format) BEFORE reaching OpenRouter.
    const formatError = validateMultimodal(messages);
    if (formatError) {
      return NextResponse.json({ error: formatError }, { status: 413 });
    }

    const formattedMessages = messages.map((m: any) => ({
      role: m.role,
      content: m.content,
    }));

    // Multimodal requests embed base64 images in the payload — those take much
    // longer on OpenRouter's side than plain text, so budget the request timeout
    // accordingly instead of aborting on the text-request budget.
    const hasImages = formattedMessages.some(
      (m: any) =>
        Array.isArray(m.content) &&
        m.content.some((p: any) => p?.type === 'image_url')
    );
    const timeoutMs = hasImages ? 90000 : 30000;

    let lastErrorText = '';
    let lastStatus = 404;

    for (const candidateModel of candidateModels) {
      const payload = {
        model: candidateModel,
        messages: [systemMessage, ...formattedMessages],
        temperature,
        top_p,
        max_tokens,
        stream: Boolean(stream),
      };

      // Budgeted timeout per model — fail fast only for truly hung requests
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);

      let openrouterRes: Response;
      try {
        openrouterRes = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey.trim()}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': 'https://r1-university.app',
            'X-Title': 'R1 University',
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
      } catch (fetchErr: any) {
        clearTimeout(timeout);
        // Timeout or network error — try next model
        console.warn(`Model ${candidateModel} timed out or network error. Trying next fallback...`);
        lastErrorText = fetchErr.message || 'Request timed out';
        lastStatus = 408;
        continue;
      }
      clearTimeout(timeout);

      if (openrouterRes.ok) {
        // Streaming response — pipe the SSE stream directly to the client
        if (stream && openrouterRes.body) {
          const responseStream = new ReadableStream({
            async start(controller) {
              const reader = openrouterRes.body!.getReader();
              const encoder = new TextEncoder();
              try {
                while (true) {
                  const { done, value } = await reader.read();
                  if (done) {
                    // Send final metadata event
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, model: candidateModel })}\n\n`));
                    controller.close();
                    break;
                  }
                  controller.enqueue(value);
                }
              } catch (e) {
                controller.error(e);
              }
            },
          });

          return new Response(responseStream, {
            headers: {
              'Content-Type': 'text/event-stream',
              'Cache-Control': 'no-cache',
              'Connection': 'keep-alive',
            },
          });
        }

        // Non-streaming response
        const data = await openrouterRes.json();
        const assistantContent = data.choices?.[0]?.message?.content || 'No completion returned from OpenRouter.';
        const tokensUsed = data.usage?.total_tokens || 0;

        return NextResponse.json({
          message: assistantContent,
          model: candidateModel,
          tokens_used: tokensUsed,
        });
      }

      const errorText = await openrouterRes.text();
      lastStatus = openrouterRes.status;
      lastErrorText = errorText.slice(0, 300);

      // For server errors and rate limits, skip to next model — these are transient
      if ([500, 502, 503, 429, 404].includes(openrouterRes.status)) {
        console.warn(`Model ${candidateModel} returned ${openrouterRes.status}. Trying next fallback...`);
        continue;
      }

      // For other errors (401, 400, etc.), fail immediately
      return NextResponse.json(
        { error: `OpenRouter API Error (${lastStatus}).` },
        { status: lastStatus }
      );
    }

    // If all candidates failed
    return NextResponse.json(
      { error: `All AI models are currently unavailable. Please try again in a moment.` },
      { status: lastStatus }
    );
  } catch (err: any) {
    console.error('Server AI Route Exception:', err);
    return NextResponse.json(
      { error: 'Internal Server Error during OpenRouter API execution' },
      { status: 500 }
    );
  }
}

/** Rejects oversized / malformed images BEFORE they reach the LLM. */
function validateMultimodal(messages: any[]): string | null {
  if (!Array.isArray(messages)) return 'Invalid message payload.';
  for (const m of messages) {
    if (typeof m?.content === 'string') continue;
    if (!Array.isArray(m.content)) return 'Invalid message content.';
    let imageCount = 0;
    for (const part of m.content as ChatContentPart[]) {
      if (part?.type === 'text') continue;
      if (part?.type !== 'image_url') return 'Unsupported content part type.';
      const url = typeof part.image_url?.url === 'string' ? part.image_url.url : '';
      if (!url.startsWith('data:image/')) {
        return 'Invalid image data — only base64 data:image URLs are accepted.';
      }
      imageCount += 1;
      const comma = url.indexOf(',');
      const approxBytes = comma === -1 ? 0 : (url.length - comma + 1) * 0.75;
      if (approxBytes > MAX_IMAGE_SIZE_BYTES) {
        return 'One of the images is larger than 20 MB. Please reduce it and try again.';
      }
    }
    if (imageCount > 4) return 'Too many images in one message (max 4).';
  }
  return null;
}

