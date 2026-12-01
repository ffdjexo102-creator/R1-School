// ─── R1 Presentation Agent: model call (M3) ────────────────────────────────
// The ONLY broker touchpoint: existing resolveAiKey() precedence + existing
// generateJson() transport (same Gemini path as lessons/chat). No new keys,
// providers, SDKs, or billing. The transport is injectable for tests.
//
// A reply that cannot be used is an ANSWER problem, not a transport problem:
// whether it came back as unbalanced JSON or as a schema violation, the turn is
// recovered once with a correction prompt that names the exact reason, the
// offending value, and the values that would have been accepted. Only a genuine
// outage or a safety block is reported as an error.

import { generateJson, LlmProviderError } from '@/lib/lessons/llm';
import { resolveAiKey } from '@/lib/ai/resolve-key';
import { hasUsableProviderConnection } from '@/lib/ai/store';
import { isProviderError } from '@/lib/ai/providers/errors';
import type { AgentResponse } from './ops-schema';
import { parseAgentResponse } from './ops-schema';
import { DEFAULT_AGENT_MODEL } from './model-choice';

export type ModelTransport = <T>(options: {
  systemPrompt: string;
  userPrompt: string;
  apiKey: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  /** Cooperative cancellation from the request-level execution budget. */
  signal?: AbortSignal;
  /** User-selected model, honored by the transport when it supports one. */
  model?: string;
  /** Skip corrective retry turns when fast-failing parallel shards. */
  noRetry?: boolean;
  /** Cap fallback model candidates in the transport. */
  maxAttempts?: number;
  /** Cap per-candidate retries in the combo runner. */
  maxRetries?: number;
}) => Promise<T>;

export interface AgentModelResult<T = AgentResponse> {
  response: T;
  model: string;
}

export type AgentErrorCode =
  | 'no_key'
  | 'auth_error'
  | 'invalid_model'
  | 'invalid_request'
  | 'rate_limited'
  | 'safety'
  | 'bad_response'
  | 'transport'
  | 'timeout';

/**
 * Run one agent turn. Throws AgentError with a user-safe message on any
 * failure (no key, auth/config failure, rate limit, timeout, bad JSON, transport outage).
 */
export class AgentError extends Error {
  code: AgentErrorCode;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
  constructor(
    code: AgentErrorCode,
    message: string,
    options: { retryable?: boolean; retryAfterMs?: number } = {},
  ) {
    super(message);
    this.code = code;
    this.retryable =
      options.retryable ??
      (code === 'rate_limited' ||
        code === 'timeout' ||
        code === 'transport' ||
        code === 'bad_response');
    this.retryAfterMs = options.retryAfterMs;
  }
}

/**
 * Sanitized request-budget message (no provider internals, no keys). Shared by
 * the transport and the route so every timeout reads the same — and never
 * claims that generation succeeded.
 */
export const AGENT_TIMEOUT_MESSAGE =
  'The AI request timed out before producing a usable result. Nothing was saved. Try a smaller request or try again.';

const VALID_OPS = [
  'create_slide', 'duplicate_slide', 'delete_slide', 'reorder_slide', 'rename_slide',
  'set_slide_background', 'set_slide_notes', 'toggle_slide_hidden', 'set_slide_transition',
  'add_element', 'duplicate_element', 'remove_element', 'move_element', 'resize_element',
  'rotate_element', 'update_text', 'update_run', 'update_appearance', 'set_layer',
  'set_lock', 'set_hidden', 'update_slot', 'set_crop', 'group', 'ungroup', 'align',
  'distribute', 'stack', 'update_data', 'apply_theme', 'update_theme', 'update_title',
  'set_animation', 'set_custom_code', 'set_slide_source',
  'set_deck_story',
].join(', ');

/** Transport failures that mean "the model answered, we could not read it". */
const ANSWER_ERROR_RE = /json|unbalanced|unexpected token|not valid/i;

function isAnswerError(message: string): boolean {
  return ANSWER_ERROR_RE.test(message);
}

/** Read the value the model actually sent at a schema path like `operations.0.direction`. */
function valueAtPath(raw: unknown, path: string): unknown {
  let cur: unknown = raw;
  for (const part of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

/**
 * Turn a schema rejection into a reason the model can act on: the failing
 * field, the accepted values, AND the value it actually sent (Zod reports
 * "received null" for a literal mismatch, which is useless feedback).
 */
function describeRejection(raw: unknown, detail: string): string {
  const m = /([A-Za-z_][\w.[\]]*)\s+—\s+(.*)$/.exec(detail);
  if (!m) return detail;
  const [, path, rawExpectation] = m;
  // Unquote so the model sees the literal vocabulary: row | column, not 'row'.
  const expectation = rawExpectation.replace(/'/g, '');
  const sent = valueAtPath(raw, path);
  if (sent === undefined) return `${path} — ${expectation}`;
  return `${path} — ${expectation} (you sent: ${JSON.stringify(sent).slice(0, 200)})`;
}

export interface AgentTurnOptions<T> {
  /**
   * Envelope parser. Defaults to the operation envelope; a discussion turn
   * supplies its own so both kinds of reply pass through the same strict,
   * bounded validation (and the same single correction retry).
   */
  parse?: (raw: unknown) => T;
  /** Extra instruction appended to the correction prompt. */
  retryHint?: string;
  /**
   * The model the user picked in the Presentation Agent. Passed through to the
   * transport so the selection is the model that actually runs this turn — and
   * so the correction retry uses the same model, never a different one.
   */
  model?: string;
  /**
   * Per-call ceiling for this turn. The route clamps it to the remaining
   * request budget, so a slow turn cannot outlive the request deadline.
   */
  timeoutMs?: number;
  /**
   * Request-level cancellation (deadline expiry, client disconnect). Aborts
   * the turn without starting another one; the route maps it to a timeout
   * response that never claims success.
   */
  signal?: AbortSignal;
  /** Skip corrective retry turns when fast-failing parallel shards. */
  noRetry?: boolean;
  /** Cap fallback model candidates in the transport. */
  maxAttempts?: number;
  /** Cap per-candidate retries in the combo runner. */
  maxRetries?: number;
}

function isTimeoutError(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  if (error instanceof AgentError && error.code === 'timeout') return true;
  if (error && typeof error === 'object') {
    const e = error as { name?: string; category?: string; status?: number; message?: string };
    if (
      e.name === 'AbortError' ||
      e.name === 'TimeoutError' ||
      e.category === 'timeout' ||
      e.status === 408
    ) {
      return true;
    }
    if (typeof e.message === 'string' && /timed out/i.test(e.message)) return true;
  }
  return false;
}

function classifyTransportError(error: unknown, signal?: AbortSignal): AgentError {
  if (error instanceof AgentError) return error;
  if (isTimeoutError(error, signal)) {
    return new AgentError('timeout', AGENT_TIMEOUT_MESSAGE, { retryable: true });
  }
  if (isProviderError(error)) {
    if (error.category === 'authentication_error') {
      return new AgentError('auth_error', error.toClientMessage(), { retryable: false });
    }
    if (error.category === 'invalid_model') {
      return new AgentError('invalid_model', error.toClientMessage(), { retryable: false });
    }
    if (error.category === 'invalid_request') {
      return new AgentError('invalid_request', error.toClientMessage(), { retryable: false });
    }
    if (error.category === 'content_policy') {
      return new AgentError(
        'safety',
        'The request was blocked by safety filters. Try rephrasing.',
        { retryable: false },
      );
    }
    if (error.category === 'rate_limited') {
      return new AgentError('rate_limited', error.toClientMessage(), {
        retryable: true,
        retryAfterMs: error.retryAfterMs,
      });
    }
    return new AgentError('transport', error.toClientMessage(), {
      retryable: true,
      retryAfterMs: error.retryAfterMs,
    });
  }
  if (error instanceof LlmProviderError) {
    if (error.status === 401 || error.status === 403) {
      return new AgentError('auth_error', error.message, { retryable: false });
    }
    if (error.status === 404) {
      return new AgentError('invalid_model', error.message, { retryable: false });
    }
    if (error.status === 400) {
      return new AgentError('invalid_request', error.message, { retryable: false });
    }
    if (error.status === 429) {
      return new AgentError('rate_limited', error.message, {
        retryable: true,
        retryAfterMs: error.retryAfterMs,
      });
    }
  }
  const msg = error instanceof Error ? error.message : String(error);
  if (/safety/i.test(msg)) {
    return new AgentError('safety', 'The request was blocked by safety filters. Try rephrasing.', {
      retryable: false,
    });
  }
  if (isAnswerError(msg)) {
    return new AgentError('bad_response', `The AI reply was not valid JSON: ${msg.slice(0, 200)}`, {
      retryable: true,
    });
  }
  return new AgentError('transport', `AI request failed: ${msg.slice(0, 200)}`, {
    retryable: true,
  });
}

export async function runAgentTurn<T = AgentResponse>(
  systemPrompt: string,
  userPrompt: string,
  transport: ModelTransport = generateJson,
  fieldGuide?: string,
  maxTokens = 6000,
  options: AgentTurnOptions<T> = {},
): Promise<AgentModelResult<T>> {
  const parse = options.parse ?? ((raw: unknown) => parseAgentResponse(raw) as unknown as T);
  const apiKey = await resolveAiKey();
  if (!apiKey) {
    const hasConnection = await hasUsableProviderConnection().catch(() => false);
    if (!hasConnection) {
      throw new AgentError(
        'no_key',
        'No AI key configured. Connect an AI provider key in AI settings first.',
        { retryable: false },
      );
    }
  }
  const timeoutMessage = AGENT_TIMEOUT_MESSAGE;
  if (options.signal?.aborted) {
    throw new AgentError('timeout', timeoutMessage, { retryable: true });
  }
  const call = (prompt: string, budget: number) => {
    if (options.signal?.aborted) {
      return Promise.reject(new AgentError('timeout', timeoutMessage, { retryable: true }));
    }
    return transport<unknown>({
      systemPrompt,
      userPrompt: prompt,
      apiKey,
      temperature: 0.3,
      maxTokens: budget,
      timeoutMs: options.timeoutMs ?? 120000,
      ...(options.signal ? { signal: options.signal } : {}),
      ...(options.model ? { model: options.model } : {}),
      ...(options.noRetry !== undefined ? { noRetry: options.noRetry } : {}),
      ...(options.maxAttempts !== undefined ? { maxAttempts: options.maxAttempts } : {}),
      ...(options.maxRetries !== undefined ? { maxRetries: options.maxRetries } : {}),
    });
  };

  /** One correction turn, then a controlled error. Never loops. */
  const recover = async (reason: string): Promise<AgentModelResult<T>> => {
    const correction = [
      userPrompt,
      '',
      'YOUR PREVIOUS REPLY COULD NOT BE USED.',
      `Reason: ${reason.slice(0, 800)}`,
      'Fix ONLY what is described above and reply with the full corrected JSON envelope, nothing else.',
      'Keep every operation that was already valid — change the smallest number of fields you can.',
      `Valid op names (exact, snake_case): ${VALID_OPS}`,
      'Reminder: every operation needs an exact "op" from that list; add_element needs a registry "kind"; authored markup/CSS/JS belong ONLY in code.html/code.css/code.js (add_element with kind "html", or set_custom_code) — never raw markup in text fields, no external URLs, no invented names. To target a slide created earlier in this batch, pass its create_slide ref as "slideRef" on ANY slide op (slide ops no longer require "slideId"); with neither, the current slide is used.',
      fieldGuide ?? '',
      options.retryHint ?? '',
    ].filter(Boolean).join('\n');

    let corrected: unknown;
    try {
      corrected = await call(correction, maxTokens);
    } catch (e) {
      throw classifyTransportError(e, options.signal);
    }
    try {
      return { response: parse(corrected), model: options.model ?? DEFAULT_AGENT_MODEL };
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      throw new AgentError('bad_response', `The AI reply was not valid JSON: ${detail.slice(0, 200)}`, {
        retryable: true,
      });
    }
  };

  let raw: unknown;
  try {
    raw = await call(userPrompt, maxTokens);
  } catch (e) {
    const classified = classifyTransportError(e, options.signal);
    if (classified.code === 'bad_response') {
      if (options.noRetry) throw classified;
      const msg = e instanceof Error ? e.message : String(e);
      return recover(`the reply could not be parsed — ${msg.slice(0, 300)}`);
    }
    throw classified;
  }

  try {
    return { response: parse(raw), model: options.model ?? DEFAULT_AGENT_MODEL };
  } catch (firstErr) {
    const detail = firstErr instanceof Error ? firstErr.message : String(firstErr);
    if (options.noRetry) {
      throw new AgentError('bad_response', `The AI reply was not valid JSON: ${detail.slice(0, 200)}`, {
        retryable: true,
      });
    }
    return recover(describeRejection(raw, detail));
  }
}
