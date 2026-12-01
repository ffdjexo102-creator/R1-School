import { NextRequest, NextResponse } from 'next/server';
import {
  SYSTEM_PERSONAS,
  PersonaType,
  GEMINI_INFERENCE_DEFAULTS,
  MAX_IMAGE_SIZE_BYTES,
  ChatContentPart,
  getGeminiModel,
  getGeminiFallbackModel,
  toGeminiParts,
  geminiErrorToR1Error,
  isMaxTokensFinishReason,
  resolveGeminiThinkingConfig,
} from '@/lib/ai/gemini';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { requireWelcomeCompleted } from '@/lib/r1/guard-server';
import { rateLimit } from '@/lib/rate-limit';
import { buildTrustedIdentityBlock } from '@/lib/ai/identity';
import { resolveAiKey } from '@/lib/ai/resolve-key';
import { getActiveProviderConfig } from '@/lib/ai/provider-registry';
import { loadMyAiConfig } from '@/lib/ai/store';
import { resolveTutorSystemContext } from '@/lib/ai/tutor-context';
import { buildCandidates, executeWithCandidates, type RunCompletionOutcome } from '@/lib/ai/runtime';
import { resolveRequestModel } from '@/lib/ai/model-selection.server';
import { ProviderError } from '@/lib/ai/providers/errors';
import { readChunkWithIdleTimeout } from '@/lib/ai/providers/stream-timeout';
import type { ComboCandidate } from '@/lib/ai/combo';
import type { CompletionMessage, ContentPart } from '@/lib/ai/providers/types';
import {
  MAX_DOCUMENT_SIZE_BYTES,
  MAX_DOCUMENTS_PER_MESSAGE,
  formatDocumentText,
} from '@/lib/ai/documents';

export const maxDuration = 120;

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

const ADAPTIVE_LENGTH_RULE =
  'RESPONSE PACING: Be direct and concise for simple questions; provide thorough, structured explanations for complex study topics without filler.';

function getDefaultModel(): string {
  return getGeminiModel();
}
function getFallbackModels(): string[] {
  const primary = getGeminiModel();
  const fallback = getGeminiFallbackModel();
  return primary === fallback ? [primary] : [primary, fallback];
}

// Server-side quota budget
const MAX_MESSAGES = 32;
const MAX_MESSAGE_CHARS = 16000;
const MAX_TOTAL_CHARS = 48000;
// Extracted document text is counted on its own budget: it is reference
// material, not a user message, and must not eat the conversation budget.
const MAX_DOCUMENT_TEXT_CHARS = 120000;

const RATE_LIMIT_PER_WINDOW = 12;
const RATE_LIMIT_WINDOW_MS = 60_000;

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], data: m[2] };
}

/**
 * Characters a message actually contributes to the prompt. Binary parts
 * (images, PDFs) are excluded on purpose — their base64 payload is measured
 * by the size limits, not by the text budget.
 */
function countPromptChars(payload: unknown): number {
  if (typeof payload === 'string') return payload.length;
  if (!Array.isArray(payload)) return 0;
  let total = 0;
  for (const part of payload as ChatContentPart[]) {
    if (part?.type === 'text' && typeof part.text === 'string') total += part.text.length;
  }
  return total;
}

function toGeminiContents(messages: any[]): Array<{ role: string; parts: any[] }> {
  const out: Array<{ role: string; parts: any[] }> = [];
  for (const m of messages) {
    if (m.role === 'system') continue;
    const role = m.role === 'assistant' ? 'model' : 'user';
    const parts = toGeminiParts(m.content);
    if (parts.length === 0) continue;
    out.push({ role, parts });
  }
  return out;
}

export async function POST(req: NextRequest) {
  const reqStartedAt = Date.now();
  const serverTimingHeader = () => ({
    'Server-Timing': `prep;dur=${Math.max(0, Date.now() - reqStartedAt)}`,
  });
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const auth = await requireAuth();
    if (!auth.ok) return auth.response;

    const [limited, welcome, parsedBody] = await Promise.all([
      rateLimit({
        request: req,
        namespace: 'ai-chat',
        limit: RATE_LIMIT_PER_WINDOW,
        windowMs: RATE_LIMIT_WINDOW_MS,
        userId: auth.user.id,
      }),
      requireWelcomeCompleted(auth.user.id),
      req.json().then(
        (value) => ({ ok: true as const, value }),
        (err) => ({ ok: false as const, err }),
      ),
    ]);
    if (limited.response) return limited.response;
    if (!welcome.ok) return welcome.response;
    if (!parsedBody.ok) throw parsedBody.err;

    const body = parsedBody.value ?? {};
    const {
      apiKey: clientApiKey,
      model: requestedModelRaw,
      persona = 'tutor',
      messages = [],
      stream = false,
    } = body;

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
      const content = countPromptChars(m?.content);
      totalChars += content;
      if (content > MAX_MESSAGE_CHARS) {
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

    const formatError = validateMultimodal(messages);
    if (formatError) {
      return NextResponse.json({ error: formatError }, { status: 413 });
    }

    const [userAiConfig, adminProvider, apiKey, tutorContext] = await Promise.all([
      loadMyAiConfig().catch(() => undefined),
      getActiveProviderConfig().catch(() => null),
      resolveAiKey({ clientKey: typeof clientApiKey === 'string' ? clientApiKey : undefined }),
      resolveTutorSystemContext(auth.user.id),
    ]);

    // Per-feature model selection: validate an explicit request against the
    // models this user can actually run (400 on a non-available model), else
    // fall back to their saved "tutor" preference, else the global default.
    const selection = await resolveRequestModel({
      feature: 'tutor',
      requested: requestedModelRaw,
      config: userAiConfig,
      legacyKey: apiKey,
      adminProvider,
    });
    if (selection.error) {
      return NextResponse.json({ error: selection.error.message, code: selection.error.code }, { status: selection.error.status });
    }
    const selectedModel = selection.model;

    const { temperature, top_p, max_tokens } = GEMINI_INFERENCE_DEFAULTS;

    // Generic validation — length only, no prefix enforcement (Gemini keys vary)
    const missingGeminiKey =
      !apiKey || !apiKey.trim() || apiKey.trim().length < 15 || apiKey.trim().length > 200;

    // Provider Layer (Agent 3): resolve the configured candidate chain once.
    // Empty candidates → nothing configured → the legacy Gemini loop below is
    // the whole behaviour. NOTE: missing/invalid AI provider keys must NEVER
    // return HTTP 401 (401 is reserved strictly for R1 session auth).
    const runtimePlan = await buildCandidates({
      modelOverride: selectedModel,
      config: userAiConfig,
      legacyKey: apiKey,
      adminProvider,
    }).catch(() => ({ configured: false, candidates: [] as ComboCandidate[] }));
    const useProviderLayer = runtimePlan.configured && runtimePlan.candidates.length > 0;

    if (missingGeminiKey && !useProviderLayer) {
      return NextResponse.json(
        {
          error: 'AI provider key is not configured. Please connect your Gemini or AI provider key in R1 AI Settings.',
          code: 'ai_key_missing',
        },
        { status: 400 }
      );
    }

    const personaConfig = SYSTEM_PERSONAS[persona as PersonaType] || SYSTEM_PERSONAS.tutor;
    const identityBlock = buildTrustedIdentityBlock();

    // Extract client-supplied system messages (e.g. active lesson context),
    // deduplicating against the authoritative server R1 block so neither path
    // drops lesson instructions or doubles system tokens.
    const extraSystemParts: string[] = [];
    const seenExtraSystem = new Set<string>();
    const formattedMessages: Array<{ role: string; content: unknown }> = [];
    for (const m of messages) {
      if (m?.role === 'system') {
        const text = typeof m?.content === 'string' ? m.content.trim() : '';
        if (text && !tutorContext.r1Block.includes(text) && !seenExtraSystem.has(text)) {
          seenExtraSystem.add(text);
          extraSystemParts.push(text);
        }
        continue;
      }
      formattedMessages.push({ role: m.role, content: m.content });
    }
    if (formattedMessages.length === 0) {
      return NextResponse.json({ error: 'Message history is required.' }, { status: 400 });
    }

    const extraSystem = extraSystemParts.join('\n\n').slice(0, 2000).trim();
    const mathFormatRule =
      'MATH NOTATION: Format all mathematical variables, equations, fractions, roots, matrices, integrals, and symbols in LaTeX using $...$ for inline math and $$...$$ on separate lines for block equations.';
    const systemInstruction = `${personaConfig.prompt}\n\n${ADAPTIVE_LENGTH_RULE}\n\n${mathFormatRule}\n\n${tutorContext.r1Block}${
      tutorContext.policyBlock ? `\n\n${tutorContext.policyBlock}` : ''
    }\n\n${identityBlock}${extraSystem ? `\n\n${extraSystem}` : ''}`;

    // Admin provider registry — if an admin has configured a Gemini provider, use its model/baseUrl
    const adminModel = adminProvider?.provider === 'gemini' && adminProvider.model_id ? adminProvider.model_id : null;
    const adminBaseUrl = adminProvider?.provider === 'gemini' && adminProvider.base_url ? adminProvider.base_url.replace(/\/$/, '') : null;
    const GEMINI_BASE = adminBaseUrl || GEMINI_API_BASE;
    const DEFAULT_MODEL = adminModel || getDefaultModel();
    const FALLBACK_MODELS = adminModel ? [adminModel, ...getFallbackModels().filter((m) => m !== adminModel)] : getFallbackModels();
    // Honor the resolved selection first, then the existing fallback chain.
    const requestedModel = selectedModel || DEFAULT_MODEL;
    const candidateModels = Array.from(new Set([requestedModel, ...FALLBACK_MODELS]));

    // Binary payloads (images, PDFs) make the model read the file first, so
    // those turns get the long timeout.
    const hasBinaryInput = formattedMessages.some(
      (m: any) =>
        Array.isArray(m.content) &&
        m.content.some((p: any) => p?.type === 'image_url' || p?.type === 'pdf_url')
    );
    const timeoutMs = hasBinaryInput ? 90_000 : 25_000;
    const maxRetries = hasBinaryInput ? 2 : 1;
    const deadlineMs = hasBinaryInput ? 115_000 : 55_000;
    const retryTimeouts = hasBinaryInput;

    // ── Provider Layer execution (configured providers/combos only) ────────
    if (useProviderLayer) {
      const runtimeOptions = {
        systemInstruction,
        messages: toRuntimeMessages(formattedMessages),
        temperature,
        topP: top_p,
        maxTokens: max_tokens,
        thinkingBudget: 0,
        timeoutMs,
        maxRetries,
        deadlineMs,
        retryTimeouts,
        signal: req.signal,
      };

      if (stream) {
        return new Response(providerSseStream(runtimePlan.candidates, runtimeOptions), {
          headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            'Connection': 'keep-alive',
            'X-Accel-Buffering': 'no',
            ...serverTimingHeader(),
          },
        });
      }

      try {
        const outcome: RunCompletionOutcome = await executeWithCandidates(
          runtimePlan.candidates,
          runtimeOptions,
        );
        const truncated = isMaxTokensFinishReason(outcome.finishReason);
        return NextResponse.json(
          {
            message: outcome.text,
            model: outcome.model,
            tokens_used: outcome.tokensUsed ?? 0,
            ...(outcome.finishReason ? { finish_reason: outcome.finishReason } : {}),
            ...(truncated ? { truncated: true } : {}),
          },
          { headers: serverTimingHeader() },
        );
      } catch (err: unknown) {
        const { status, message, code } = providerErrorStatus(err);
        console.warn(
          `[ai:chat] provider layer failed status=${status} category=${
            err instanceof ProviderError ? err.category : 'unknown'
          }`,
        );
        return NextResponse.json({ error: message, ...(code ? { code } : {}) }, { status });
      }
    }

    const contents = toGeminiContents(formattedMessages);
    let lastErrorText = '';
    let lastStatus = 404;

    for (const candidateModel of candidateModels) {
      const thinkingConfig = resolveGeminiThinkingConfig(candidateModel, 0);
      const payload: Record<string, unknown> = {
        contents,
        systemInstruction: { parts: [{ text: systemInstruction }] },
        generationConfig: {
          temperature,
          topP: top_p,
          maxOutputTokens: max_tokens,
          ...(thinkingConfig ? { thinkingConfig } : {}),
        },
      };

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      // Honor client cancellation
      if (req.signal) {
        req.signal.addEventListener('abort', () => controller.abort(), { once: true });
      }

      let geminiRes: Response;
      const url = `${GEMINI_BASE}/models/${encodeURIComponent(candidateModel)}:${stream ? 'streamGenerateContent' : 'generateContent'}?key=${encodeURIComponent(apiKey.trim())}${stream ? '&alt=sse' : ''}`;
      try {
        geminiRes = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey.trim() },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
      } catch (fetchErr: any) {
        clearTimeout(timeout);
        if (fetchErr?.name === 'AbortError') {
          // Client cancelled
          if (req.signal?.aborted) {
            return new Response(null, { status: 499 });
          }
          console.warn(`Model ${candidateModel} timed out. Trying next fallback...`);
          lastErrorText = fetchErr.message || 'Request timed out';
          lastStatus = 408;
          continue;
        }
        console.warn(`Model ${candidateModel} network error. Trying next fallback...`);
        lastErrorText = fetchErr.message || 'Network error';
        lastStatus = 502;
        continue;
      }
      clearTimeout(timeout);

      if (geminiRes.ok) {
        if (stream && geminiRes.body) {
          // Translate Gemini SSE to OpenAI-compatible SSE for frontend stability
          const upstream = geminiRes.body;
          const responseStream = new ReadableStream({
            async start(controller) {
              const reader = upstream.getReader();
              const decoder = new TextDecoder();
              const encoder = new TextEncoder();
              let buffer = '';
              let finishReason: string | undefined;
              let emittedAnyText = false;

              const processLines = (lines: string[]) => {
                let batchText = '';
                for (const line of lines) {
                  const trimmed = line.trim();
                  if (!trimmed || !trimmed.startsWith('data: ')) continue;
                  const dataStr = trimmed.slice(6).trim();
                  if (!dataStr || dataStr === '[DONE]') continue;
                  try {
                    const parsed = JSON.parse(dataStr);
                    // Gemini chunk: {candidates:[{content:{parts:[{text}]}}]}
                    if (parsed.promptFeedback?.blockReason) {
                      batchText += 'Response was blocked by safety filters. Please rephrase your request.';
                      continue;
                    }
                    const cands = parsed.candidates;
                    if (Array.isArray(cands)) {
                      for (const c of cands) {
                        if (c.finishReason === 'SAFETY') {
                          batchText += 'Response was blocked by safety filters.';
                          continue;
                        }
                        if (typeof c.finishReason === 'string' && c.finishReason) {
                          finishReason = c.finishReason;
                        }
                        const parts = c.content?.parts;
                        if (Array.isArray(parts)) {
                          for (const p of parts) {
                            if (typeof p.text === 'string' && p.text) {
                              batchText += p.text;
                            }
                          }
                        }
                      }
                    }
                  } catch {
                    // skip unparseable
                  }
                }
                if (batchText) {
                  emittedAnyText = true;
                  const chunk = { choices: [{ delta: { content: batchText } }] };
                  controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
                }
              };

              try {
                while (true) {
                  const { done, value } = await readChunkWithIdleTimeout(reader, timeoutMs, {
                    providerId: 'gemini',
                    modelId: candidateModel,
                    signal: req.signal,
                  });
                  if (done) {
                    buffer += decoder.decode();
                    if (buffer.trim()) processLines(buffer.split('\n'));
                    const truncated = isMaxTokensFinishReason(finishReason);
                    controller.enqueue(
                      encoder.encode(
                        `data: ${JSON.stringify({
                          done: true,
                          model: candidateModel,
                          ...(finishReason ? { finishReason } : {}),
                          ...(truncated ? { truncated: true } : {}),
                        })}\n\n`,
                      ),
                    );
                    controller.close();
                    break;
                  }
                  // Check client abort
                  if (req.signal?.aborted) {
                    await reader.cancel();
                    controller.close();
                    break;
                  }
                  buffer += decoder.decode(value, { stream: true });
                  const lines = buffer.split('\n');
                  buffer = lines.pop() || '';
                  processLines(lines);
                }
              } catch (e) {
                if (emittedAnyText) {
                  try {
                    controller.enqueue(
                      encoder.encode(
                        `data: ${JSON.stringify({
                          done: true,
                          model: candidateModel,
                          finishReason: 'STREAM_INTERRUPTED',
                          truncated: true,
                        })}\n\n`,
                      ),
                    );
                    controller.close();
                  } catch {}
                } else {
                  try {
                    const { message } = providerErrorStatus(e);
                    controller.enqueue(
                      encoder.encode(
                        `data: ${JSON.stringify({ error: message, done: true })}\n\n`,
                      ),
                    );
                    controller.close();
                  } catch {}
                }
              }
            },
          });

          return new Response(responseStream, {
            headers: {
              'Content-Type': 'text/event-stream',
              'Cache-Control': 'no-cache',
              'Connection': 'keep-alive',
              'X-Accel-Buffering': 'no',
              ...serverTimingHeader(),
            },
          });
        }

        // Non-streaming
        const data: any = await geminiRes.json();
        if (data.promptFeedback?.blockReason) {
          return NextResponse.json(
            { error: 'Response was blocked by safety filters. Please rephrase your request.' },
            { status: 422 }
          );
        }
        const candidate = data.candidates?.[0];
        if (candidate?.finishReason === 'SAFETY') {
          return NextResponse.json(
            { error: 'Response was blocked by safety filters. Please rephrase your request.' },
            { status: 422 }
          );
        }
        const parts = candidate?.content?.parts ?? [];
        const assistantContent = parts.map((p: any) => p.text ?? '').join('') || 'No completion returned from Gemini.';
        const tokensUsed = data.usageMetadata?.totalTokenCount ?? 0;

        const finishReason =
          typeof candidate?.finishReason === 'string' && candidate.finishReason
            ? candidate.finishReason
            : undefined;
        const truncated = isMaxTokensFinishReason(finishReason);

        return NextResponse.json(
          {
            message: assistantContent,
            model: candidateModel,
            tokens_used: tokensUsed,
            ...(finishReason ? { finish_reason: finishReason } : {}),
            ...(truncated ? { truncated: true } : {}),
          },
          { headers: serverTimingHeader() },
        );
      }

      const errorText = await geminiRes.text().catch(() => '');
      lastStatus = geminiRes.status;
      lastErrorText = errorText.slice(0, 500);
      const mapped = geminiErrorToR1Error(geminiRes.status, errorText);

      // Transient errors → try next model. Permanent errors (400,401,403) are
      // terminal for the whole chain. A 404 means invalid_model, which the
      // provider errors layer classifies as fallback-eligible — like llm.ts,
      // it must degrade to the next candidate instead of hard-failing the
      // request, so a selected/retired model id can no longer brick a turn.
      if ([500, 502, 503, 504, 429, 404].includes(geminiRes.status)) {
        console.warn(`Model ${candidateModel} returned ${geminiRes.status}. Trying next fallback...`);
        continue;
      }

      // Auth / validation / safety — terminal.
      // Never map upstream provider key failures to HTTP 401 (reserved for R1 session auth).
      if (mapped.code === 'safety_block') {
        return NextResponse.json({ error: mapped.message }, { status: 422 });
      }
      if (mapped.status === 401 || mapped.code === 'unauthorized') {
        return NextResponse.json(
          { error: mapped.message, code: 'invalid_ai_key' },
          { status: 400 }
        );
      }
      return NextResponse.json(
        { error: mapped.message, ...(mapped.code ? { code: mapped.code } : {}) },
        { status: mapped.status }
      );
    }

    // All candidates failed
    const finalMapped = geminiErrorToR1Error(lastStatus, lastErrorText);
    if (lastStatus === 429) {
      return NextResponse.json({ error: finalMapped.message }, { status: 429 });
    }
    if (lastStatus === 404) {
      return NextResponse.json({ error: 'All Gemini models are currently unavailable. The requested model may be retired — please try again.' }, { status: 404 });
    }
    const safeLastStatus = lastStatus === 401 ? 502 : (lastStatus || 502);
    return NextResponse.json(
      { error: `All AI models are currently unavailable. Please try again in a moment.` },
      { status: safeLastStatus }
    );
  } catch (err: any) {
    if (err?.status === 499) {
      return new Response(null, { status: 499 });
    }
    console.error('Server AI Route Exception:', err);
    if (err?.status && err?.message) {
      // PH25: never echo the upstream provider's raw message to the client
      // (it can carry provider internals); the status is safe to preserve,
      // except 401 which is reserved strictly for R1 session auth.
      const safeStatus = err.status === 401 ? 502 : err.status;
      return NextResponse.json({ error: 'The AI service returned an error. Please try again.' }, { status: safeStatus });
    }
    return NextResponse.json(
      { error: 'Internal Server Error during Gemini API execution' },
      { status: 500 }
    );
  }
}

/** Base64 payloads are ~4/3 of their decoded size — an estimate is enough. */
function approxDataUrlBytes(url: string): number {
  const comma = url.indexOf(',');
  return comma === -1 ? 0 : (url.length - comma + 1) * 0.75;
}

function validateImagePart(url: string): string | null {
  if (!url.startsWith('data:image/')) {
    return 'Invalid image data — only base64 data:image URLs are accepted.';
  }
  if (approxDataUrlBytes(url) > MAX_IMAGE_SIZE_BYTES) {
    return 'One of the images is larger than 20 MB. Please reduce it and try again.';
  }
  return null;
}

function validatePdfPart(url: string): string | null {
  if (!url.startsWith('data:application/pdf;base64,')) {
    return 'Invalid PDF data — only base64 data:application/pdf URLs are accepted.';
  }
  if (approxDataUrlBytes(url) > MAX_DOCUMENT_SIZE_BYTES) {
    return 'One of the documents is larger than 20 MB. Please reduce it and try again.';
  }
  return null;
}

type DocumentContentPart = Extract<ChatContentPart, { type: 'document_text' }>;

function validateDocumentPart(part: DocumentContentPart): string | null {
  const name = typeof part.document?.name === 'string' ? part.document.name : '';
  if (name.length > 200) return 'The attached document name is too long.';
  return null;
}

function validateMultimodal(messages: any[]): string | null {
  if (!Array.isArray(messages)) return 'Invalid message payload.';
  let documentTextChars = 0;
  for (const m of messages) {
    if (typeof m?.content === 'string') continue;
    if (!Array.isArray(m.content)) return 'Invalid message content.';
    let imageCount = 0;
    let documentCount = 0;
    for (const part of m.content as ChatContentPart[]) {
      if (part?.type === 'text') continue;
      if (part?.type === 'image_url') {
        const url = typeof part.image_url?.url === 'string' ? part.image_url.url : '';
        const error = validateImagePart(url);
        if (error) return error;
        imageCount += 1;
        continue;
      }
      if (part?.type === 'pdf_url') {
        const url = typeof part.pdf_url?.url === 'string' ? part.pdf_url.url : '';
        const error = validatePdfPart(url);
        if (error) return error;
        documentCount += 1;
        continue;
      }
      if (part?.type === 'document_text') {
        const error = validateDocumentPart(part);
        if (error) return error;
        documentTextChars += typeof part.document?.text === 'string' ? part.document.text.length : 0;
        documentCount += 1;
        continue;
      }
      return 'Unsupported content part type.';
    }
    if (imageCount > 4) return 'Too many images in one message (max 4).';
    if (documentCount > MAX_DOCUMENTS_PER_MESSAGE) {
      return `Too many documents in one message (max ${MAX_DOCUMENTS_PER_MESSAGE}).`;
    }
  }
  if (documentTextChars > MAX_DOCUMENT_TEXT_CHARS) {
    return 'The attached documents are too long to process. Please attach shorter files.';
  }
  return null;
}

/** Map validated chat messages onto the provider layer's content parts. */
function toRuntimeMessages(formatted: any[]): CompletionMessage[] {
  return formatted.map((m: any) => {
    const role = m.role === 'assistant' ? 'assistant' : m.role === 'system' ? 'system' : 'user';
    if (typeof m.content === 'string') return { role, content: m.content };
    const parts: ContentPart[] = [];
    for (const part of Array.isArray(m.content) ? m.content : []) {
      if (part?.type === 'text' && typeof part.text === 'string') {
        if (part.text.trim()) parts.push({ type: 'text', text: part.text });
        continue;
      }
      if (part?.type === 'document_text') {
        const text = typeof part.document?.text === 'string' ? part.document.text : '';
        if (text.trim()) {
          parts.push({ type: 'text', text: formatDocumentText(part.document?.name ?? '', text) });
        }
        continue;
      }
      const url =
        part?.type === 'image_url' && typeof part.image_url?.url === 'string'
          ? part.image_url.url
          : part?.type === 'pdf_url' && typeof part.pdf_url?.url === 'string'
            ? part.pdf_url.url
            : '';
      if (url.startsWith('data:image/')) parts.push({ type: 'image', dataUrl: url });
      else if (url.startsWith('data:application/pdf;base64,')) parts.push({ type: 'pdf', dataUrl: url });
    }
    return { role, content: parts.length > 0 ? parts : '' };
  });
}

/** Sanitized client-facing failure for the provider layer (no upstream bodies). */
function providerErrorStatus(err: unknown): { status: number; message: string; code?: string } {
  if (err instanceof ProviderError) {
    if (err.category === 'authentication_error') {
      return {
        status: 400,
        message: err.toClientMessage(),
        code: 'invalid_ai_key',
      };
    }
    return { status: err.clientStatus, message: err.toClientMessage() };
  }
  return { status: 502, message: 'The AI service returned an error. Please try again.' };
}

/** OpenAI-compatible SSE built from the combo engine (same shape as legacy). */
function providerSseStream(
  candidates: ComboCandidate[],
  options: Parameters<typeof executeWithCandidates>[1],
): ReadableStream {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      let emittedChunk = false;
      const write = (payload: unknown) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          /* client disconnected */
        }
      };
      executeWithCandidates(candidates, {
        ...options,
        onChunk: (text: string) => {
          if (text) emittedChunk = true;
          write({ choices: [{ delta: { content: text } }] });
        },
      })
        .then((outcome) => {
          const truncated = isMaxTokensFinishReason(outcome.finishReason);
          write({
            done: true,
            model: outcome.model,
            provider: outcome.providerId,
            ...(outcome.finishReason ? { finishReason: outcome.finishReason } : {}),
            ...(truncated ? { truncated: true } : {}),
          });
          controller.close();
        })
        .catch((err: unknown) => {
          if (emittedChunk) {
            write({
              done: true,
              finishReason: 'STREAM_INTERRUPTED',
              truncated: true,
            });
          } else {
            const { message, code } = providerErrorStatus(err);
            write({ error: message, ...(code ? { code } : {}), done: true });
          }
          controller.close();
        });
    },
  });
}
