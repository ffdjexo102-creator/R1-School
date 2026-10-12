// R1 Work — direct OpenCode Zen client (server-only).
//
// ARCHITECTURE (native, no embedding, no fallback):
//   R1 Work API → this module → https://opencode.ai/zen/* → selected Zen model
//   Credential: the authenticated user's OWN Zen key from the server-side
//   per-user store (user_faat_keys via SECURITY DEFINER RPC). Nothing else.
//
// EXPLICITLY FORBIDDEN in this module (and the whole Work stack):
//   - local OpenCode daemon/CLI/TUI/SDK (no loopback server, no local port)
//   - local OpenCode provider configuration / opencode.json auth
//   - developer-machine credentials, shared keys, env-key fallback
//   - Gemini, OpenRouter, Cloudflare, or any other model provider
//   - browser localStorage / URL / client responses carrying the key
//
// If the user's key is missing or Zen rejects it (401/402/403/quota), the
// caller MUST fail closed with `zen_key_required` — never silently switch
// providers. Key material is never logged.

import { getMyFaatKey } from '@/lib/faat/key-store';
import type { WorkModel } from '@/lib/work/catalog';

export const ZEN_BASE = 'https://opencode.ai/zen/v1';
export const ZEN_MODELS_URL = `${ZEN_BASE}/models`;
export const ZEN_CHAT_COMPLETIONS_URL = `${ZEN_BASE}/chat/completions`;
export const ZEN_RESPONSES_URL = `${ZEN_BASE}/responses`;

/**
 * Per official Zen docs, each model has ONE supported endpoint:
 *   muse-spark-1.2        → /responses (OpenAI Responses API)
 *   muse-spark-1.3        → /chat/completions (OpenAI Chat Completions)
 *   big-pickle            → /chat/completions
 *   nemotron-3-ultra-free → /chat/completions
 * Unknown ids default to chat/completions; a same-key fallback to the other
 * endpoint is attempted once when the primary reports "endpoint/model not
 * found" so a Zen-side routing change cannot silently break Work.
 */
const RESPONSES_MODELS = new Set<string>(['muse-spark-1.2']);

export function zenEndpointFor(modelId: string): string {
  return RESPONSES_MODELS.has(modelId) ? ZEN_RESPONSES_URL : ZEN_CHAT_COMPLETIONS_URL;
}

export function zenFallbackEndpointFor(modelId: string): string | null {
  const primary = zenEndpointFor(modelId);
  return primary === ZEN_RESPONSES_URL ? ZEN_CHAT_COMPLETIONS_URL : ZEN_RESPONSES_URL;
}

export class ZenAuthError extends Error {
  readonly code = 'zen_key_required';
  constructor(message = 'Your OpenCode key is no longer valid. Reconnect it to keep using Work.') {
    super(message);
  }
}

export interface ZenUsage {
  input: number;
  output: number;
  reasoning: number;
  cost: number;
  model?: string;
}

export interface ZenTurnResult {
  text: string;
  usage: ZenUsage;
}

const num = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0;

function usageFromChatCompletions(body: unknown, modelId: string): ZenUsage {
  const u = (body as { usage?: Record<string, unknown> } | null)?.usage ?? {};
  const input =
    num(u['prompt_tokens'] ?? u['input_tokens'] ?? u['input']);
  const output =
    num(u['completion_tokens'] ?? u['output_tokens'] ?? u['output']);
  const reasoning = num(
    (u['reasoning_tokens'] as unknown) ??
      ((u['completion_tokens_details'] as Record<string, unknown> | undefined)?.['reasoning_tokens'])
  );
  const cost = typeof u['cost'] === 'number' && Number.isFinite(u['cost']) ? (u['cost'] as number) : 0;
  return { input, output, reasoning, cost, model: `opencode/${modelId}` };
}

function textFromChatCompletions(body: unknown): string {
  const b = body as {
    choices?: Array<{ message?: { content?: unknown }; text?: unknown }>;
  };
  const choice = b?.choices?.[0];
  const content = choice?.message?.content ?? choice?.text ?? '';
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((p) => (typeof p === 'string' ? p : (p as { text?: unknown })?.text))
      .filter((t): t is string => typeof t === 'string')
      .join('\n')
      .trim();
  }
  return '';
}

function textFromResponses(body: unknown): string {
  const b = body as {
    output_text?: unknown;
    output?: Array<{ content?: Array<{ text?: unknown; type?: string }> }>;
  };
  if (typeof b?.output_text === 'string' && b.output_text.trim()) return b.output_text.trim();
  const parts: string[] = [];
  for (const item of b?.output ?? []) {
    for (const c of item?.content ?? []) {
      if (typeof c?.text === 'string') parts.push(c.text);
    }
  }
  return parts.join('\n').trim();
}

function usageFromResponses(body: unknown, modelId: string): ZenUsage {
  const u = (body as { usage?: Record<string, unknown> } | null)?.usage ?? {};
  return {
    input: num(u['input_tokens'] ?? u['prompt_tokens'] ?? u['input']),
    output: num(u['output_tokens'] ?? u['completion_tokens'] ?? u['output']),
    reasoning: num(
      (u['reasoning_tokens'] as unknown) ??
        ((u['output_tokens_details'] as Record<string, unknown> | undefined)?.['reasoning_tokens'])
    ),
    cost: typeof u['cost'] === 'number' && Number.isFinite(u['cost']) ? (u['cost'] as number) : 0,
    model: `opencode/${modelId}`,
  };
}

function classifyZenHttp(status: number, text: string): 'auth' | 'ok' | 'error' {
  if (status === 401 || status === 402 || status === 403) return 'auth';
  if (status >= 200 && status < 300) return 'ok';
  if (
    status === 404 ||
    (/invalid[^a-z0-9]{0,12}key|unauthorized|forbidden|expired|revoked|quota|payment|billing|insufficient/i.test(
      text
    ) &&
      status >= 400)
  ) {
    // 4xx carrying credential/quota language re-locks Work even when the
    // status is not exactly 401/402/403 (provider wording varies).
    if (/invalid[^a-z0-9]{0,12}key|unauthorized|forbidden|expired|revoked|quota|payment|billing|insufficient/i.test(text)) {
      return 'auth';
    }
  }
  return 'error';
}

async function postChatCompletions(input: {
  apiKey: string;
  modelId: string;
  system: string;
  user: string;
}): Promise<ZenTurnResult> {
  const res = await fetch(ZEN_CHAT_COMPLETIONS_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${input.apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      model: input.modelId,
      stream: false,
      messages: [
        { role: 'system', content: input.system },
        { role: 'user', content: input.user },
      ],
    }),
    signal: AbortSignal.timeout(90_000),
  });
  const text = await res.text().catch(() => '');
  const kind = classifyZenHttp(res.status, text);
  if (kind === 'auth') throw new ZenAuthError();
  if (kind === 'error') {
    const err = new Error(`Zen request failed (HTTP ${res.status}).`);
    (err as { status?: number }).status = res.status;
    (err as { body?: string }).body = text.slice(0, 500);
    throw err;
  }
  const body = text ? (JSON.parse(text) as unknown) : {};
  const reply = textFromChatCompletions(body);
  return { text: reply || '(no response)', usage: usageFromChatCompletions(body, input.modelId) };
}

async function postResponses(input: {
  apiKey: string;
  modelId: string;
  system: string;
  user: string;
}): Promise<ZenTurnResult> {
  const res = await fetch(ZEN_RESPONSES_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${input.apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      model: input.modelId,
      instructions: input.system,
      input: input.user,
      stream: false,
    }),
    signal: AbortSignal.timeout(90_000),
  });
  const text = await res.text().catch(() => '');
  const kind = classifyZenHttp(res.status, text);
  if (kind === 'auth') throw new ZenAuthError();
  if (kind === 'error') {
    const err = new Error(`Zen request failed (HTTP ${res.status}).`);
    (err as { status?: number }).status = res.status;
    (err as { body?: string }).body = text.slice(0, 500);
    throw err;
  }
  const body = text ? (JSON.parse(text) as unknown) : {};
  const reply = textFromResponses(body);
  return { text: reply || '(no response)', usage: usageFromResponses(body, input.modelId) };
}

function looksLikeEndpointMismatch(err: unknown): boolean {
  const body = String((err as { body?: unknown })?.body ?? (err as Error)?.message ?? '');
  return /endpoint|not.?found|unsupported|unknown.?model|model.?not/i.test(body);
}

/**
 * Run one model turn DIRECTLY against OpenCode Zen with the caller's key.
 * No local daemon, no SDK, no other provider — ever.
 */
export async function runZenTurn(input: {
  apiKey: string;
  model: WorkModel;
  system: string;
  user: string;
}): Promise<ZenTurnResult> {
  if (!input.apiKey) throw new ZenAuthError();
  const primary = zenEndpointFor(input.model.modelID);
  try {
    if (primary === ZEN_RESPONSES_URL) {
      return await postResponses({
        apiKey: input.apiKey,
        modelId: input.model.modelID,
        system: input.system,
        user: input.user,
      });
    }
    return await postChatCompletions({
      apiKey: input.apiKey,
      modelId: input.model.modelID,
      system: input.system,
      user: input.user,
    });
  } catch (err) {
    if (err instanceof ZenAuthError) throw err;
    // Same-key fallback to the sibling Zen endpoint exactly once, only when
    // the error smells like an endpoint/model routing mismatch.
    if (!looksLikeEndpointMismatch(err)) throw err;
    const fallback = zenFallbackEndpointFor(input.model.modelID);
    if (!fallback) throw err;
    if (fallback === ZEN_RESPONSES_URL) {
      return await postResponses({
        apiKey: input.apiKey,
        modelId: input.model.modelID,
        system: input.system,
        user: input.user,
      });
    }
    return await postChatCompletions({
      apiKey: input.apiKey,
      modelId: input.model.modelID,
      system: input.system,
      user: input.user,
    });
  }
}

/** Load the current user's Zen key (server-side only). Empty = not connected. */
export async function loadUserZenKey(): Promise<string> {
  try {
    const { getMyFaatKey } = await import('@/lib/faat/key-store');
    void getMyFaatKey;
    const key = await getMyFaatKey();
    return typeof key === 'string' ? key : '';
  } catch {
    return '';
  }
}

/**
 * Real server-side Zen verification: the candidate key must successfully
 * authenticate against Zen. Any 401/402/403 (or credential-worded 4xx) is
 * invalid; network errors and 5xx are upstream failures (not proof of
 * validity) and MUST NOT unlock Work.
 */
export async function verifyZenKey(
  apiKey: string
): Promise<{ ok: true } | { ok: false; code: 'invalid_key' | 'upstream_error'; error: string }> {
  const key = apiKey.trim();
  if (key.length < 15 || key.length > 500) {
    return { ok: false, code: 'invalid_key', error: 'Invalid API key format.' };
  }
  let res: Response;
  try {
    res = await fetch(ZEN_MODELS_URL, {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return {
      ok: false,
      code: 'upstream_error',
      error: 'Could not reach OpenCode Zen. Check your connection and try again.',
    };
  }
  if (res.status === 401 || res.status === 402 || res.status === 403) {
    return { ok: false, code: 'invalid_key', error: 'Invalid OpenCode Zen API key.' };
  }
  if (!res.ok) {
    // Read a snippet for credential-worded 4xx without leaking key material.
    const snippet = await res.text().catch(() => '');
    if (
      res.status >= 400 &&
      res.status < 500 &&
      /invalid[^a-z0-9]{0,12}key|unauthorized|forbidden|expired|revoked/i.test(snippet)
    ) {
      return { ok: false, code: 'invalid_key', error: 'Invalid OpenCode Zen API key.' };
    }
    return {
      ok: false,
      code: 'upstream_error',
      error: 'OpenCode Zen is temporarily unavailable. Please try again shortly.',
    };
  }
  return { ok: true };
}
