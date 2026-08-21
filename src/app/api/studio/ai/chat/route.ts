import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { requireWelcomeCompleted } from '@/lib/r1/guard-server';
import { rateLimit } from '@/lib/rate-limit';
import { getMyAiKey } from '@/lib/ai/key-store';
import {
  studioAllowedModelIds,
  fallbackChainFor,
} from '@/features/studio/ai/models';

/**
 * R1 Studio AI endpoint.
 *
 * Mirrors the security posture of /api/ai/chat (origin guard → auth →
 * welcome gate → per-user rate limit → server-side key resolution) but with
 * a STUDIO-specific model allowlist derived from the model registry, and
 * larger message budgets because agent conversations carry file contents.
 *
 * The client resolves AUTO routing locally and sends a concrete model id;
 * the server re-validates it against the allowlist — client ids are never
 * trusted. Fallbacks stay inside the allowlist.
 */

const MAX_MESSAGES = 48;
const MAX_MESSAGE_CHARS = 24_000;
const MAX_TOTAL_CHARS = 120_000;

const RATE_LIMIT_PER_WINDOW = 12;
const RATE_LIMIT_WINDOW_MS = 60_000;

export async function POST(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const auth = await requireAuth();
    if (!auth.ok) return auth.response;

    const limited = await rateLimit({
      request: req,
      namespace: 'studio-ai-chat',
      limit: RATE_LIMIT_PER_WINDOW,
      windowMs: RATE_LIMIT_WINDOW_MS,
      userId: auth.user.id,
    });
    if (limited.response) return limited.response;

    const welcome = await requireWelcomeCompleted(auth.user.id);
    if (!welcome.ok) return welcome.response;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (messages.length === 0) {
      return NextResponse.json({ error: 'Message history is required.' }, { status: 400 });
    }
    if (messages.length > MAX_MESSAGES) {
      return NextResponse.json({ error: `Too many messages in one request (max ${MAX_MESSAGES}).` }, { status: 413 });
    }

    let totalChars = 0;
    for (const m of messages) {
      const content = typeof m?.content === 'string' ? m.content : '';
      if (typeof m?.role !== 'string' || !['system', 'user', 'assistant'].includes(m.role)) {
        return NextResponse.json({ error: 'Invalid message role.' }, { status: 400 });
      }
      totalChars += content.length;
      if (content.length > MAX_MESSAGE_CHARS) {
        return NextResponse.json({ error: `A message exceeds ${MAX_MESSAGE_CHARS} characters.` }, { status: 413 });
      }
    }
    if (totalChars > MAX_TOTAL_CHARS) {
      return NextResponse.json({ error: 'Conversation exceeds the size budget.' }, { status: 413 });
    }

    // Key resolution identical to /api/ai/chat: platform env key first, then
    // the user's server-stored BYO key. Never a public env var.
    const apiKey =
      process.env.OPENROUTER_API_KEY ||
      (await getMyAiKey());
    if (!apiKey || !apiKey.trim().startsWith('sk-or-v1-')) {
      return NextResponse.json(
        { error: 'OpenRouter API key is missing or invalid. Connect your AI in Settings to use R1 Studio.', code: 'no-key' },
        { status: 401 }
      );
    }

    // Allowlist enforcement + fallback chain (both registry-derived).
    const allowed = studioAllowedModelIds();
    const requested = typeof body.model === 'string' ? body.model : '';
    const primary = allowed.has(requested) ? requested : [...allowed][0];
    const candidateModels = fallbackChainFor(primary).filter((id) => allowed.has(id));

    const stream = Boolean(body.stream);
    let lastStatus = 502;
    let lastErrorText = '';

    for (const candidateModel of candidateModels) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 120_000);

      let openrouterRes: Response;
      try {
        openrouterRes = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey.trim()}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': 'https://r1-university.app',
            'X-Title': 'R1 University - R1 Studio',
          },
          body: JSON.stringify({
            model: candidateModel,
            messages,
            temperature: 0.4,
            top_p: 0.95,
            max_tokens: 4096,
            stream,
          }),
          signal: controller.signal,
        });
      } catch {
        clearTimeout(timeout);
        lastStatus = 408;
        lastErrorText = 'Upstream request timed out.';
        continue;
      }
      clearTimeout(timeout);

      if (openrouterRes.ok) {
        if (stream && openrouterRes.body) {
          const upstream = openrouterRes.body;
          const responseStream = new ReadableStream({
            async start(controller) {
              const reader = upstream.getReader();
              const encoder = new TextEncoder();
              try {
                while (true) {
                  const { done, value } = await reader.read();
                  if (done) {
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, model: candidateModel })}\n\n`));
                    controller.close();
                    break;
                  }
                  controller.enqueue(value);
                }
              } catch {
                controller.error(new Error('Stream interrupted'));
              }
            },
          });
          return new Response(responseStream, {
            headers: {
              'Content-Type': 'text/event-stream',
              'Cache-Control': 'no-cache',
              Connection: 'keep-alive',
            },
          });
        }

        const data = await openrouterRes.json();
        return NextResponse.json({
          message: data.choices?.[0]?.message?.content || '',
          model: candidateModel,
          tokens_used: data.usage?.total_tokens ?? 0,
        });
      }

      lastStatus = openrouterRes.status;
      lastErrorText = (await openrouterRes.text()).slice(0, 300);

      // Transient upstream failures → try next allowlisted model.
      if ([429, 404, 500, 502, 503].includes(openrouterRes.status)) continue;

      // Auth/validation failures are terminal — retrying another model
      // cannot fix them.
      return NextResponse.json(
        { error: 'AI request failed. Check your OpenRouter connection and try again.' },
        { status: lastStatus === 401 ? 401 : 400 }
      );
    }

    return NextResponse.json(
      { error: `All models are currently unavailable${lastErrorText ? '' : '.'} Please retry shortly.` },
      { status: lastStatus || 502 }
    );
  } catch (err) {
    console.error('[studio-ai-chat] exception:', err instanceof Error ? err.message : String(err));
    return NextResponse.json({ error: 'Internal server error during AI execution.' }, { status: 500 });
  }
}
