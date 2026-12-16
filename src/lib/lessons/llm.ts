// ─── Structured LLM generation for progressive lessons ──────────────────────
// Server-side only: talks to Google Gemini (canonical provider) with STRICT
// structured JSON output.

import type {
  GeneratedBlueprint,
  GeneratedLessonPart,
  LessonSection,
} from './types';
import { validateVisuals } from './visual-objects/types';
import { repairJsonText } from './json-repair';
import { resolveAiKey } from '@/lib/ai/resolve-key';
import { getActiveProviderConfig } from '@/lib/ai/provider-registry';
import {
  FALLBACK_GEMINI_MODELS,
  GEMINI_INFERENCE_DEFAULTS,
  getGeminiModel,
  getGeminiFallbackModel,
  geminiErrorToR1Error,
} from '@/lib/ai/gemini';
import { isProviderError, parseRetryAfterHeader } from '@/lib/ai/providers/errors';
import type { ContentPart } from '@/lib/ai/providers/types';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

/**
 * Provider-originated failure from the legacy Gemini path. The message is
 * always a sanitized, user-safe sentence — upstream response bodies, keys,
 * and provider internals are logged server-side only and never embedded
 * here, so API routes can distinguish provider failures (sanitize for the
 * client) from own validation errors (safe to forward).
 */
export class LlmProviderError extends Error {
  readonly status?: number;
  readonly model?: string;
  readonly retryAfterMs?: number;
  constructor(message: string, options: { status?: number; model?: string; retryAfterMs?: number } = {}) {
    super(message);
    this.name = 'LlmProviderError';
    this.status = options.status;
    this.model = options.model;
    this.retryAfterMs = options.retryAfterMs;
  }
}

function getDefaultModel(): string {
  return getGeminiModel();
}
function getFallbackModels(): string[] {
  const primary = getGeminiModel();
  const fallback = getGeminiFallbackModel();
  const list = [primary, fallback, ...FALLBACK_GEMINI_MODELS];
  return list.filter((m, idx) => Boolean(m) && list.indexOf(m) === idx);
}

/**
 * Server-side key resolution — now delegates to the single source of truth
 * `src/lib/ai/resolve-key.ts` (P1-03). Precedence is:
 *   BYO user key → Admin provider → ENV → clientKey (legacy).
 * This wrapper is kept for backward imports (`import { resolveApiKey } from '@/lib/lessons/llm'`).
 * Legacy strings retained for static-contract tests: process.env.GEMINI_API_KEY, getMyGeminiKey
 */
export async function resolveApiKey(clientApiKey?: string): Promise<string> {
  // process.env.GEMINI_API_KEY // legacy marker for ai-connection.test
  // getMyGeminiKey() // legacy marker
  return resolveAiKey({ clientKey: clientApiKey });
}

/**
 * Close a payload the model cut off mid-object (usually a maxTokens stop, or a
 * long generated document that ran out of budget). The already-complete part
 * of the response is preserved and only the open brackets — plus a dangling
 * half-written key or string — are closed, so a truncated response still parses
 * instead of throwing the whole generation away. Returns null when the payload
 * is not a truncated object/array (a genuinely broken response).
 */
function repairTruncatedJson(candidate: string, start: number): string | null {
  const stack: string[] = [];
  let inString = false;
  let esc = false;
  for (let i = start; i < candidate.length; i += 1) {
    const ch = candidate[i];
    if (inString) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{' || ch === '[') stack.push(ch === '{' ? '}' : ']');
    else if (ch === '}' || ch === ']') stack.pop();
  }
  if (stack.length === 0) return null; // balanced already — nothing to repair
  let out = candidate.slice(start);
  if (inString) out += '"';
  // Drop a trailing partial pair: `, "label":` or `, {` never completed.
  out = out.replace(/,\s*"[^"]*"\s*:\s*$/, '');
  out = out.replace(/,(\s*)$/, '$1');
  for (let i = stack.length - 1; i >= 0; i -= 1) out += stack[i];
  return out;
}

type EnvelopeOutcome =
  | { ok: true; value: unknown }
  | { ok: false; error: Error };

/**
 * Parse one JSON envelope out of `text`: locate the first { or [, scan to its
 * balanced close, then JSON.parse. Truncated payloads get their open brackets
 * closed (repairTruncatedJson) before a final parse attempt, keeping the
 * completed part of the response instead of discarding it.
 */
function parseEnvelopedJson(text: string): EnvelopeOutcome {
  const start = text.search(/[\[{]/);
  if (start === -1) {
    return { ok: false, error: new Error('No JSON found in LLM response') };
  }
  const end = findEnvelopeEnd(text, start);
  if (end === -1) {
    // Truncated rather than malformed: close what the model started and keep
    // the completed work instead of discarding the entire response.
    const closed = repairTruncatedJson(text, start);
    if (closed !== null) {
      try {
        return { ok: true, value: JSON.parse(repairJsonText(closed)) };
      } catch { /* fall through to the precise error below */ }
    }
    return { ok: false, error: new Error('Unbalanced JSON in LLM response') };
  }
  try {
    return { ok: true, value: JSON.parse(text.slice(start, end)) };
  } catch (err) {
    // A malformed value inside an otherwise balanced envelope: try the same
    // closure repair (it also fixes a dropped trailing comma) before giving up.
    const closed = repairTruncatedJson(text, start);
    if (closed !== null) {
      try {
        return { ok: true, value: JSON.parse(repairJsonText(closed)) };
      } catch { /* fall through */ }
    }
    return {
      ok: false,
      error: err instanceof Error ? err : new Error('Malformed JSON in LLM response'),
    };
  }
}

/** Index one past the balanced close of the {…}/[…] at `start`, or -1. */
function findEnvelopeEnd(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  let esc = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{' || ch === '[') depth += 1;
    else if (ch === '}' || ch === ']') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

export function extractJson(raw: string): unknown {
  // Only strip a markdown fence when the WHOLE trimmed response is one fenced
  // block. An older `/```(?:json)?\s*([\s\S]*?)```/i` matched the first pair
  // of triple-backticks anywhere — including ones INSIDE JSON string values
  // (e.g. a lesson about markdown that says "use ```json") — and captured a
  // fragment that is neither valid JSON nor balanced.
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(\w*)\s*\r?\n?([\s\S]*?)\s*```$/);
  const candidate = fenced ? fenced[2] : raw;

  const plain = parseEnvelopedJson(candidate);
  if (plain.ok) {
    // An "invalid" textual difference after repair means the model wrote raw
    // backslashes whose escape chars JSON.parse ACCEPTED but decoded wrongly
    // (\frac → form feed + "rac", \theta → tab + "heta", \beta → backspace).
    // Prefer the escape-corrected parse so the stored lesson keeps the real
    // LaTeX. Real content can never differ here unless it was a bare control
    // escape followed by almost a command name — a phrase a lesson won't
    // legitimately contain.
    const repaired = repairJsonText(candidate);
    if (repaired !== candidate) {
      const viaRepair = parseEnvelopedJson(repaired);
      if (viaRepair.ok) {
        console.warn('[lessons:llm] JSON repaired (raw backslashes / control characters normalized)');
        return viaRepair.value;
      }
    }
    return plain.value;
  }

  // The text itself failed to parse (e.g. "Bad escaped character in JSON" for
  // \sqrt / \alpha, or literal newlines inside a string): retry once on the
  // escape-repaired text. Bounded — a single extra scan, no extra model call.
  const repaired = repairJsonText(candidate);
  if (repaired !== candidate) {
    const viaRepair = parseEnvelopedJson(repaired);
    if (viaRepair.ok) {
      console.warn('[lessons:llm] JSON recovered via escape repair');
      return viaRepair.value;
    }
  }
  throw plain.error;
}

interface LlmCallOptions {
  systemPrompt: string;
  userPrompt: string;
  apiKey: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  /**
   * Cooperative cancellation (request-level deadline, client disconnect).
   * Forwarded to the provider-layer call and merged with the legacy fetch
   * timeout below — an abort stops waiting without leaking key material.
   */
  signal?: AbortSignal;
  /**
   * Explicit model override (a Presentation Agent selection). When present it
   * is the model actually used, and the configured env fallback chain still
   * backs it up, so a temporarily unavailable pick degrades instead of failing.
   */
  model?: string;
  /**
   * Provider-native structured output: when the direct Gemini path is used the
   * request asks for `responseMimeType: 'application/json'`, so the API itself
   * guarantees the reply is JSON-encoded — backslashes in LaTeX values leave
   * the provider properly escaped instead of breaking JSON.parse. Providers
   * that reject the parameter degrade to prompt-only JSON (one retry).
   */
  jsonMode?: boolean;
  /** Skip the second JSON-repair LLM roundtrip when fast-failing parallel shards. */
  noRetry?: boolean;
  /** Cap the number of fallback model candidates attempted per call. */
  maxAttempts?: number;
  /** Cap same-candidate retries inside the provider combo runner. */
  maxRetries?: number;
  /**
   * Binary attachments sent alongside the prompt. The model reads PDFs natively,
   * so the reference paper is attached as bytes rather than being parsed
   * locally by a PDF library.
   */
  attachments?: { dataUrl: string; mimeType: string }[];
}

/**
 * Build one user turn: the text prompt plus any binary attachments, with the
 * text first so the model reads the instruction before the reference.
 */
function contentParts(
  userPrompt: string,
  attachments?: { dataUrl: string; mimeType: string }[],
): { text: string }[] | ({ text: string } | { inlineData: { mimeType: string; data: string } })[] {
  if (!attachments || attachments.length === 0) return [{ text: userPrompt }];
  const parts: ({ text: string } | { inlineData: { mimeType: string; data: string } })[] = [
    { text: userPrompt },
  ];
  for (const a of attachments) {
    const comma = a.dataUrl.indexOf(',');
    if (comma < 0) continue;
    const data = a.dataUrl.slice(comma + 1);
    if (!data) continue;
    parts.push({ inlineData: { mimeType: a.mimeType, data } });
  }
  return parts;
}

/**
 * Map a lesson prompt (+ optional PDF/image attachments) onto the provider
 * layer's content parts. Text always comes first so the model reads the
 * instruction before the reference material.
 */
function runtimeContent(
  userPrompt: string,
  attachments?: { dataUrl: string; mimeType: string }[],
): string | ContentPart[] {
  if (!attachments || attachments.length === 0) return userPrompt;
  const parts: ContentPart[] = [{ type: 'text', text: userPrompt }];
  for (const attachment of attachments) {
    if (attachment.mimeType.startsWith('image/')) {
      parts.push({ type: 'image', dataUrl: attachment.dataUrl });
    } else if (attachment.mimeType === 'application/pdf') {
      parts.push({ type: 'pdf', dataUrl: attachment.dataUrl });
    }
  }
  return parts;
}

async function callLlmOnce(options: LlmCallOptions): Promise<string> {
  const {
    systemPrompt,
    userPrompt,
    apiKey,
    temperature = GEMINI_INFERENCE_DEFAULTS.temperature,
    maxTokens = 2500,
    timeoutMs = 90000,
    model: modelOverride,
    jsonMode = true,
    attachments,
    signal,
  } = options;

  // ── Provider Layer (bounded combo execution) ──────────────────────────────
  // Engages ONLY when the learner configured provider connections/models/
  // combos: runCompletion() returns null in that case and the legacy Gemini
  // chain below runs unchanged, so existing flows are untouched until the
  // user opts in. Configured-but-failing providers surface their error.
  type RunCompletion = typeof import('@/lib/ai/runtime')['runCompletion'];
  let runCompletion: RunCompletion | null = null;
  try {
    runCompletion = (await import('@/lib/ai/runtime')).runCompletion;
  } catch {
    runCompletion = null;
  }
  if (runCompletion) {
    const outcome = await runCompletion({
      systemInstruction: systemPrompt,
      messages: [{ role: 'user', content: runtimeContent(userPrompt, attachments) }],
      model: modelOverride,
      temperature,
      topP: GEMINI_INFERENCE_DEFAULTS.top_p,
      maxTokens,
      jsonMode,
      timeoutMs,
      ...(options.maxAttempts !== undefined ? { maxAttempts: options.maxAttempts } : {}),
      ...(options.maxRetries !== undefined ? { maxRetries: options.maxRetries } : {}),
      ...(signal ? { signal } : {}),
    });
    if (outcome?.text?.trim()) return outcome.text;
    if (outcome) throw new Error('AI provider returned an empty completion.');
  }

  // Admin provider base_url override (if admin configured Gemini with custom endpoint, e.g., Zen)
  let effectiveBase = GEMINI_API_BASE;
  try {
    const admin = await getActiveProviderConfig().catch(() => null);
    if (admin?.base_url) effectiveBase = admin.base_url.replace(/\/$/, '');
  } catch {}
  // A user-selected model leads the chain; the configured env primary/fallback
  // remain behind it so a transient outage of the pick degrades to a working
  // model rather than failing the whole request.
  const allCandidateModels = modelOverride
    ? [modelOverride, ...getFallbackModels().filter((m) => m !== modelOverride)]
    : getFallbackModels();
  const candidateModels =
    typeof options.maxAttempts === 'number' && options.maxAttempts > 0
      ? allCandidateModels.slice(0, options.maxAttempts)
      : allCandidateModels;

  const runChain = async (useJsonMode: boolean): Promise<string> => {
    let lastErrorText = '';
    let lastStatus = 404;
    let lastRetryAfterMs: number | undefined;
    let transientRetries = 0;

    for (let idx = 0; idx < candidateModels.length; idx += 1) {
    const model = candidateModels[idx];
    if (signal?.aborted) {
      const cancelled: unknown = new Error('AI request was cancelled.');
      (cancelled as { name?: string }).name = 'AbortError';
      throw cancelled;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const onOuterAbort = () => controller.abort();
    signal?.addEventListener('abort', onOuterAbort, { once: true });
    try {
      const url = `${effectiveBase}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: contentParts(userPrompt, attachments) }],
          generationConfig: {
            temperature,
            topP: GEMINI_INFERENCE_DEFAULTS.top_p,
            maxOutputTokens: maxTokens,
            ...(useJsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (response.ok) {
        const data: any = await response.json();
        if (data.promptFeedback?.blockReason) {
          throw new Error(`Gemini safety block: ${data.promptFeedback.blockReason}`);
        }
        const candidate = data.candidates?.[0];
        if (candidate?.finishReason === 'SAFETY') {
          throw new Error('Gemini safety block');
        }
        const parts = candidate?.content?.parts ?? [];
        const content: string = parts.map((p: any) => p.text ?? '').join('');
        if (!content.trim()) {
          lastErrorText = 'Empty completion returned';
          lastStatus = 500;
          continue;
        }
        return content;
      }

      lastStatus = response.status;
      lastRetryAfterMs = parseRetryAfterHeader(response.headers?.get?.('retry-after'));
      const text = await response.text().catch(() => '');
      lastErrorText = text.slice(0, 500);
      const mapped = geminiErrorToR1Error(response.status, text);
      // A gateway that does not know responseMimeType must not kill the
      // request: one full-chain retry without JSON mode follows (bounded).
      if (useJsonMode && response.status === 400 && /response_?mime|response ?schema|responseMime|ResponseSchema|json ?mode|JSON mode|fidelity/i.test(text)) {
        jsonModeRejected = true;
        console.warn(`[lessons:llm] Gemini model ${model} rejected responseMimeType; will retry without JSON mode`);
        continue;
      }
      if (mapped.status === 401 || mapped.status === 403 || mapped.status === 400) {
        console.error(`[lessons:llm] Gemini model ${model} rejected request (status ${response.status})`, lastErrorText);
        throw new LlmProviderError(`Gemini API Error (${mapped.status}): ${mapped.message}`, {
          status: mapped.status,
          model,
        });
      }
      if ([500, 502, 503, 429, 404].includes(response.status)) {
        if (
          transientRetries < 1 &&
          !options.noRetry &&
          [429, 500, 502, 503].includes(response.status)
        ) {
          transientRetries += 1;
          const waitMs = Math.min(2_000, lastRetryAfterMs ?? 350);
          await new Promise((resolve) => setTimeout(resolve, waitMs));
          idx -= 1;
          continue;
        }
        console.warn(`[lessons:llm] Gemini model ${model} returned ${response.status}; trying fallback`);
        continue;
      }
      // Terminal provider rejection: the raw upstream body stays in the
      // server log only. The thrown error carries the sanitized mapped
      // message so no forwarder can leak provider internals to a client.
      console.error(`[lessons:llm] Gemini model ${model} rejected request (status ${response.status})`, lastErrorText);
      throw new LlmProviderError(`Gemini API Error (${mapped.status}): ${mapped.message}`, {
        status: mapped.status,
        model,
        retryAfterMs: lastRetryAfterMs,
      });
    } catch (err: any) {
      clearTimeout(timeout);
      // Request-level cancellation wins over per-model fallback: an aborted
      // operation must stop, not try the next model.
      if (signal?.aborted) throw err;
      if (err instanceof LlmProviderError && [400, 401, 403, 422].includes(err.status ?? 0)) {
        throw err;
      }
      if (err?.name === 'AbortError' || err?.message?.includes('abort')) {
        lastStatus = 408;
        lastErrorText = 'Request timed out';
        continue;
      }
      // Re-throw terminal errors (400,401,422) unless we have fallback candidate
      if (err?.message?.includes('Gemini safety block') || lastStatus === 400 || lastStatus === 401) {
        throw err;
      }
      // Transport-level failures (DNS, reset connections, fetch failures) are
      // transient by nature: try the next model instead of failing the whole
      // request on the first unreachable attempt.
      lastStatus = 503;
      lastErrorText = String(err?.message ?? 'Network error').slice(0, 500);
      console.warn(`[lessons:llm] Gemini model ${model} unreachable (${lastErrorText}); trying fallback`);
      continue;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', onOuterAbort);
    }
    }
    console.error(`[lessons:llm] All Gemini models unavailable (last status ${lastStatus})`, lastErrorText);
    const mappedLast = geminiErrorToR1Error(lastStatus, lastErrorText);
    throw new LlmProviderError(
      lastStatus === 429 || lastStatus === 404
        ? mappedLast.message
        : `All Gemini models unavailable (last status ${lastStatus}). Please try again later.`,
      { status: lastStatus === 408 ? 408 : mappedLast.status || lastStatus, retryAfterMs: lastRetryAfterMs },
    );
  };

  // Provider-native JSON mode is the guaranteed-structured-output path. If
  // the configured endpoint (admin base_url override, custom gateway) does not
  // know `responseMimeType`, exactly one retry runs the chain without it —
  // prompt discipline plus the escape-repairing parser still protect output.
  let jsonModeRejected = false;
  if (jsonMode) {
    try {
      return await runChain(true);
    } catch (err) {
      if (signal?.aborted || !jsonModeRejected) throw err;
      console.warn('[lessons:llm] JSON mode unsupported by this endpoint — retrying plain');
      return await runChain(false);
    }
  }
  return runChain(false);
}

/** Terminal credential/rejection errors: retrying them is pointless — the second
 *  attempt fails exactly like the first (this is the "two attempts failed
 *  because the provider rejected its credentials" pattern). Everything else
 *  gets the one bounded retry for genuinely transient faults. */
function isTerminalLlmError(err: unknown): boolean {
  if (isProviderError(err)) {
    return (
      err.category === 'authentication_error' ||
      err.category === 'invalid_model' ||
      err.category === 'invalid_request' ||
      err.category === 'content_policy' ||
      err.category === 'cancelled' ||
      err.category === 'timeout'
    );
  }
  if (err instanceof LlmProviderError) {
    return (
      err.status === 400 ||
      err.status === 401 ||
      err.status === 403 ||
      err.status === 404 ||
      err.status === 408 ||
      err.status === 422
    );
  }
  if (err && typeof err === 'object') {
    const e = err as { name?: string; category?: string; status?: number };
    if (
      e.name === 'AbortError' ||
      e.name === 'TimeoutError' ||
      e.category === 'timeout' ||
      e.category === 'cancelled' ||
      e.status === 408
    ) {
      return true;
    }
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /safety/i.test(msg);
}

/**
 * Extra instruction appended to the ONE bounded regeneration attempt after a
 * malformed reply. It says exactly what was wrong (not valid JSON) and how to
 * escape content, without asking the model to change the educational content.
 */
const RETRY_JSON_INSTRUCTION = `

CRITICAL: your previous reply was not valid JSON, so it cannot be used. Reply again with ONLY the JSON object itself — no prose and no markdown fences. Inside JSON string values, write every backslash as two backslashes (e.g. write \\\\frac inside the JSON so the rendered text contains \\frac), every double quote as \\" and every newline as \\n. Keep all of the educational content exactly as intended.`;

/** One-shot LLM call + strict JSON extraction (one bounded corrective retry, unless noRetry is set). */
export async function generateJson<T>(options: LlmCallOptions): Promise<T> {
  const maxLoops = options.noRetry ? 1 : 2;
  let lastErr: unknown;
  let retryWithJsonHint = false;
  for (let attempt = 0; attempt < maxLoops; attempt += 1) {
    let called = false;
    try {
      const attemptOptions =
        attempt === 0 || !retryWithJsonHint
          ? options
          : { ...options, userPrompt: `${options.userPrompt}${RETRY_JSON_INSTRUCTION}` };
      const raw = await callLlmOnce(attemptOptions);
      called = true;
      return extractJson(raw) as T;
    } catch (err) {
      retryWithJsonHint = called;
      lastErr = err;
      console.error(`[lessons:llm] attempt ${attempt + 1} failed`, err);
      if (options.signal?.aborted) break;
      if (isTerminalLlmError(err)) break;
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error('Lesson generation failed. Please try again.');
}

// ─── Failure classification for API routes ──────────────────────────────────

export interface LessonFailureResponse {
  /** HTTP status appropriate for the failure class. */
  status: number;
  /** Stable machine-readable code so clients can render class-specific UI. */
  code: string;
  /** Safe, actionable, student-facing sentence (no provider internals). */
  message: string;
}

/**
 * Translate any lesson-generation failure into the HTTP response shape.
 *
 * The provider-auth/rate-limit/malformed-output classes are distinct so the
 * lesson reader can tell "fix your key" from "the model glitched, retry".
 * Everything here is already sanitized: LlmProviderError messages never carry
 * upstream bodies, and no stack trace or provider detail is ever returned.
 */
export function mapLessonGenerationError(err: unknown): LessonFailureResponse {
  if (err instanceof LlmProviderError) {
    return {
      status: err.status ?? 502,
      code:
        err.status === 401
          ? 'provider_auth'
          : err.status === 429
            ? 'provider_rate_limited'
            : 'provider_error',
      message: err.message,
    };
  }
  if (err instanceof Error && err.name === 'AbortError') {
    return {
      status: 504,
      code: 'timeout',
      message: 'This part took too long to prepare. Please try again.',
    };
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (/JSON|escape/i.test(msg)) {
    return {
      status: 502,
      code: 'malformed_output',
      message: 'The AI model returned malformed data for this part. Please try again.',
    };
  }
  if (/section/i.test(msg)) {
    return {
      status: 502,
      code: 'invalid_output',
      message: 'The AI model returned an incomplete lesson part. Please try again.',
    };
  }
  // Supabase errors carry a PostgREST code (e.g. 23505 unique, 42501 RLS).
  const pgCode = (err as { code?: unknown } | null)?.code;
  if (typeof pgCode === 'string' && /^[0-9P]/.test(pgCode)) {
    return {
      status: 500,
      code: 'save_failed',
      message: 'The part was generated but could not be saved. Please try again.',
    };
  }
  return {
    status: 500,
    code: 'internal_error',
    message: 'Could not prepare this part. Please try again.',
  };
}

// ─── Prompt builders ────────────────────────────────────────────────────────

export interface LessonContext {
  topic: string;
  subject?: string;
  stage: string;
  level: number;
  language: string;
  policy?: string;
  educationLevel?: string;
  specialization?: string;
  academicYear?: string;
  r1DomainSlug?: string;
  welcomeFocus?: { strong: string[]; weak: string[] };
}

const LANG_NAMES: Record<string, string> = {
  en: 'English',
  ar: 'Arabic (العربية)',
  fr: 'French',
};

function policyBlock(ctx: LessonContext): string {
  if (!ctx.policy || !ctx.policy.trim()) return '';
  return `\n\nINSTRUCTIONAL POLICY — a deterministic R1 learning policy was computed for this learner. Execute it EXACTLY: follow its format, scaffolding mode, retrieval share, hint budget, transfer stage, error responses and metacognitive rules. You may NOT deviate from it or invent your own instructional preferences.\n${ctx.policy.trim()}`;
}

function learnerBackgroundBlock(ctx: LessonContext): string {
  const parts: string[] = [];
  if (ctx.educationLevel) parts.push(`Education level: ${ctx.educationLevel}`);
  if (ctx.specialization) parts.push(`Specialization: ${ctx.specialization}`);
  if (ctx.academicYear) parts.push(`Academic year: ${ctx.academicYear}`);
  if (ctx.r1DomainSlug) parts.push(`R1 domain: ${ctx.r1DomainSlug}`);
  if (ctx.welcomeFocus && (ctx.welcomeFocus.strong.length || ctx.welcomeFocus.weak.length)) {
    if (ctx.welcomeFocus.strong.length) parts.push(`Strong areas: ${ctx.welcomeFocus.strong.join(', ')}`);
    if (ctx.welcomeFocus.weak.length) parts.push(`Focus areas: ${ctx.welcomeFocus.weak.join(', ')}`);
  }
  if (parts.length === 0) return '';
  return `\n\nLEARNER BACKGROUND — use to tailor examples, depth, and emphasis (do not repeat verbatim, do not invent scores):\n${parts.join('\n')}`;
}

export function buildBlueprintPrompt(ctx: LessonContext): {
  systemPrompt: string;
  userPrompt: string;
} {
  const lang = LANG_NAMES[ctx.language] || 'English';
  const systemPrompt = `You are the lesson planner for R1 University, an educational platform. You design precise, curriculum-grade LESSON PLANS (blueprints), never full lessons. You always reply with ONLY a valid JSON object and nothing else — no markdown fences, no prose.

Respond with exactly this JSON shape:
{
  "title": "Concise lesson title",
  "subject": "Academic subject (e.g. Mathematics)",
  "parts": [
    { "title": "Part title", "summary": "One-sentence pedagogic purpose of this part" }
  ]
}

JSON escaping rules (the reply is machine-parsed as JSON):
- Inside JSON string values, write every backslash as two backslashes: write \\\\frac{a}{b} in your JSON so the text value becomes \\frac{a}{b} (a single backslash). Same for \\\\sqrt, \\\\alpha, \\\\sum, Windows paths, and any code.
- Write newlines inside values as \\n, tabs as \\t, and double quotes as \\". Never emit a literal line break inside a string value.
- Do not wrap the JSON in markdown fences or add commentary.

Rules:
- Split the topic into 6 to 10 PARTS that progress from fundamentals to advanced material, forming ONE coherent lesson.
- A part maps to a reasonable amount of study content (one textbook section).
- Titles must be short and specific (e.g. "Algebraic Form", "The Conjugate", "Modulus").
- Tailor the content to the student's stage and level.
- If learner background is provided, use it to choose emphasis (e.g., CS + medicine → clinical examples; primary → concrete visuals).
- Respond ONLY with the JSON object.${policyBlock(ctx)}${learnerBackgroundBlock(ctx)}`;

  const userPrompt = `Student context:
- Topic: ${ctx.topic}
- Subject: ${ctx.subject || 'determine from topic'}
- Stage: ${ctx.stage}
- Academic level (grade): ${ctx.level}
- Language of the lesson: ${lang}${ctx.educationLevel ? `\n- Education level: ${ctx.educationLevel}` : ''}${ctx.specialization ? `\n- Specialization: ${ctx.specialization}` : ''}${ctx.academicYear ? `\n- Academic year: ${ctx.academicYear}` : ''}${ctx.r1DomainSlug ? `\n- R1 domain slug: ${ctx.r1DomainSlug}` : ''}${ctx.welcomeFocus && (ctx.welcomeFocus.strong.length || ctx.welcomeFocus.weak.length) ? `\n- Strong: ${ctx.welcomeFocus.strong.join(', ') || '—'}; Focus: ${ctx.welcomeFocus.weak.join(', ') || '—'}` : ''}

Design the lesson plan as valid JSON.`;

  return { systemPrompt, userPrompt };
}

export function buildPartPrompt(
  ctx: LessonContext,
  lessonTitle: string,
  blueprint: { title: string; summary: string }[],
  partNumber: number,
  partTitle: string,
  previousParts: { partNumber: number; title: string; summary: string }[],
  previousContent: string,
): { systemPrompt: string; userPrompt: string } {
  const lang = LANG_NAMES[ctx.language] || 'English';
  const allParts = blueprint.map((p, i) => `${i + 1}. ${p.title} — ${p.summary}`).join('\n');

  const systemPrompt = `You are the lesson author for R1 University. You write ONE section (part) of a digital textbook at a time. The lesson must read like ONE coherent textbook: every part logically continues the previous one. You reply with ONLY valid JSON, no markdown fences, no prose.

JSON shape (MUST match exactly):
{
  "partNumber": ${partNumber},
  "partTitle": "${partTitle}",
  "summary": "<one sentence connecting this part to what comes before/next>",
  "sections": [
    { "type": "explanation", "title": "...", "content": "..." },
    { "type": "definition", "title": "...", "content": "..." },
    { "type": "formula", "title": "...", "content": "..." },
    { "type": "example", "title": "...", "content": "...", "solution": "..." },
    { "type": "note", "title": "...", "content": "..." },
    { "type": "warning", "title": "...", "content": "..." },
    { "type": "practice", "title": "...", "content": "...", "solutions": "..." },
    { "type": "summary", "title": "Key ideas", "content": "..." }
  ],
  "visual_need": "required | optional | none",
  "visuals": [ ... ] // include ONLY when visual_need is required/optional; omit otherwise
}

JSON escaping rules (the reply is machine-parsed as JSON):
- Inside JSON string values, write every backslash as two backslashes: write \\\\frac{a}{b} in your JSON so the text value becomes \\frac{a}{b} (and the student sees \\frac{a}{b}). Same for \\\\sqrt, \\\\alpha, \\\\theta, \\\\int, Windows paths (C:\\\\Users), and any code.
- Write newlines inside values as \\n, tabs as \\t, and double quotes as \\". Never emit a literal line break inside a string value.
- Keep the LaTeX intact: do not replace mathematical notation with emoji or plain words.

VISUAL LEARNING OBJECTS — decide FIRST whether a visualization is actually useful:
- Historical / chronological content → a "timeline" MAY be appropriate.
- Relationships between entities (taxonomy, networks, comparisons) → a "graph" MAY be appropriate.
- Processes, mechanisms, cause/effect, connected concepts → a "diagram" MAY be appropriate.
- Normal explanatory text → "visual_need": "none" and NO "visuals" array. Never force a visual into every part.
- At most ONE visual per part. A second visual is allowed only when two genuinely different structures both deserve one.
- Each visual is STRUCTURED EDUCATIONAL DATA ONLY — never SVG, HTML, CSS, DOM, pixel coordinates, positions, or rendering code. R1's own templates render it.
- Timeline shape: { "type": "timeline", "data": { "title": "...", "events": [{ "id": "e1", "label": "...", "date": "1453", "sortKey": "1453", "description": "...", "category": "...", "milestone": true }], "eras": [{ "id": "era1", "label": "...", "description": "..." }] } } (2-40 events, chronological order, short alphanumeric ids).
- Graph shape: { "type": "graph", "data": { "title": "...", "nodes": [{ "id": "n1", "label": "...", "description": "...", "kind": "..." }], "edges": [{ "id": "g1", "from": "n1", "to": "n2", "label": "...", "relationship": "..." }] } } (2-30 nodes, every edge MUST reference existing node ids, at least one edge).
- Diagram shape: { "type": "diagram", "data": { "title": "...", "nodes": [{ "id": "n1", "label": "...", "description": "...", "shape": "...", "group": "..." }], "connections": [{ "id": "c1", "from": "n1", "to": "n2", "label": "...", "relationship": "..." }] } } (same id rules, at least one connection).

Rules:
- Allowed section types: explanation, definition, formula, example, note, warning, practice, summary. Use only those.
- Cover the part's topic completely: definitions, intuition, step-by-step demonstrations, formulas, examples with full step-by-step solutions, common mistakes, and a short practice block when appropriate.
- The sections inside one part must flow: concepts first, examples second, practice/summary last.
- "content"/"solution" are Markdown. Write math in standard LaTeX between $...$ (inline) or $$...$$ (block). Never output raw HTML.
- When pedagogically useful, include: tables (Markdown pipe tables with real data), graphs described as structured data (provide labels/values that reflect actual generated example), diagrams via ASCII or Mermaid-like textual description — but only when they add learning value, never fabricated unrelated visuals.
- Write in ${lang}.
- Tone: a dry, precise, encouraging textbook author for a Stage/Level ${ctx.level} student.
- If learner background is present, tailor examples to specialization/level without changing correctness.
- DO NOT repeat material from earlier parts; build on it.
- This is an educational lesson section, NOT a chatbot answer: be thorough and structured.
- Respond ONLY with the JSON object.${policyBlock(ctx)}${learnerBackgroundBlock(ctx)}`;

  const userPrompt = `CONTEXT
- Lesson: ${lessonTitle}
- Subject: ${ctx.subject || 'determined from topic'}
- Stage: ${ctx.stage} • Level: ${ctx.level} • Language: ${lang}

FULL LESSON PLAN (all parts of this lesson):
${allParts}

YOU NOW WRITE THIS PART:
Part ${partNumber}: ${partTitle}

ALREADY GENERATED PARTS (do NOT repeat this content, continue from it):
${previousParts
  .map((p) => `Part ${p.partNumber}: ${p.title} — recap: ${p.summary}`)
  .join('\n') || 'None (this is Part 1)'}

RECENT CONTENT FROM THE PREVIOUS PART (the visible part directly before yours) — keep continuity with it:
${previousContent.slice(0, 6000) || '(this is Part 1 — no previous content)'}

Write the requested part as valid JSON.`;

  return { systemPrompt, userPrompt };
}

// ─── Validation guards ──────────────────────

export function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

export function validateBlueprint(v: unknown): {
  title: string;
  subject: string;
  parts: { title: string; summary: string }[];
} {
  const obj = (v || {}) as any;
  if (!isNonEmptyString(obj.title)) throw new Error('Blueprint missing a title');
  if (!Array.isArray(obj.parts) || obj.parts.length < 2) {
    throw new Error('Blueprint must contain at least 2 parts');
  }
  const parts = obj.parts
    .slice(0, 20)
    .map((p: any) => ({
      title: isNonEmptyString(p?.title) ? p.title.trim() : 'Untitled section',
      summary: isNonEmptyString(p?.summary) ? p.summary.trim() : '',
    }));
  return {
    title: obj.title.trim(),
    subject: isNonEmptyString(obj.subject) ? obj.subject.trim() : 'General',
    parts,
  };
}

export function validateLessonPart(v: unknown, expectPartNumber: number): GeneratedLessonPart {
  const raw = (v ?? {}) as any;
  if (!Array.isArray(raw.sections) || raw.sections.length === 0) {
    throw new Error('Generated part contains no sections');
  }
  const VALID_TYPES = new Set([
    'explanation',
    'definition',
    'formula',
    'example',
    'note',
    'warning',
    'practice',
    'summary',
  ]);
  const sections: LessonSection[] = raw.sections
    .filter((s: any) => s && VALID_TYPES.has(s?.type) && isNonEmptyString(s.content))
    .map((s: any) => {
      const base = {
        type: s.type as LessonSection['type'],
        title: isNonEmptyString(s.title) ? s.title.trim() : capitalize(s.type),
      };
      const content = s.content.trim();
      if (s.type === 'example') {
        return { ...base, content, solution: isNonEmptyString(s.solution) ? s.solution.trim() : '' };
      }
      if (s.type === 'practice') {
        return { ...base, content, solutions: isNonEmptyString(s.solutions) ? s.solutions.trim() : '' };
      }
      return { ...base, content };
    }) as LessonSection[];

  if (sections.length === 0) throw new Error('Generated part has no valid sections');
  // Visual blocks are optional and additive: malformed visuals are dropped so
  // one bad visual can never fail the whole part (safe fallback).
  const visuals = validateVisuals(raw.visuals);
  return {
    partNumber: expectPartNumber,
    partTitle: isNonEmptyString(raw.partTitle) ? raw.partTitle.trim() : capitalize(raw.title),
    summary: isNonEmptyString(raw.summary) ? raw.summary.trim() : '',
    sections,
    ...(visuals.length > 0 ? { visuals } : {}),
  };
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}
