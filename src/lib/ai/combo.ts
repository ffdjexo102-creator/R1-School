import { ProviderError, isFallbackEligible, toProviderError } from './providers/errors';
import type {
  CompletionRequest,
  CompletionResult,
  ProviderDefinition,
  ProviderErrorCategory,
  ResolvedConnection,
} from './providers/types';

export const DEFAULT_MAX_ATTEMPTS = 5;
export const DEFAULT_DEADLINE_MS = 120_000;
/** Same-candidate retries for transient errors (bounded; see executeCombo). */
export const DEFAULT_MAX_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 400;
const RETRY_MAX_DELAY_MS = 8_000;

export interface ComboCandidate {
  providerId: string;
  modelId: string;
  connectionId: string;
  label: string;
  connection: ResolvedConnection;
  definition?: ProviderDefinition;
}

export type ComboAttemptStatus = 'ok' | 'error';

export interface ComboAttempt {
  index: number;
  providerId: string;
  modelId: string;
  connectionId: string;
  status: ComboAttemptStatus;
  durationMs: number;
  category?: ProviderErrorCategory;
  fallback: boolean;
  /** 0-based retry count on the same candidate (absent/0 = first try). */
  retry?: number;
  /**
   * True when this candidate was never called: an earlier attempt proved its
   * connection's credentials are rejected, so calling it would fail the same
   * way without a configuration change.
   */
  skipped?: boolean;
}

export interface ComboOutcome<T = CompletionResult> {
  ok: boolean;
  value?: T;
  attempts: ComboAttempt[];
  providerId?: string;
  modelId?: string;
  connectionId?: string;
  error?: ProviderError;
  elapsedMs: number;
  fellBack: boolean;
}

export type ComboRunner = (
  candidate: ComboCandidate,
  request: CompletionRequest,
  onChunk: ((text: string) => void) | undefined,
) => Promise<CompletionResult>;

export interface ExecuteComboOptions<T = CompletionResult> {
  maxAttempts?: number;
  deadlineMs?: number;
  signal?: AbortSignal;
  onAttempt?: (attempt: ComboAttempt) => void;
  onChunk?: (text: string) => void;
  transform?: (result: CompletionResult) => T | Promise<T>;
  transformFallback?: boolean;
  /**
   * Same-candidate retries for transient errors (default 2, i.e. up to 3
   * tries per candidate). Total wall time stays bounded by deadlineMs.
   */
  maxRetries?: number;
  /**
   * Whether a `timeout` retries the same candidate before advancing to the next
   * candidate (default `true`). Interactive routes set `false` so a stalled
   * primary falls back cleanly on the first timeout instead of blocking 2x.
   */
  retryTimeouts?: boolean;
  /**
   * Backoff before retry N (0-based). Defaults to exponential backoff with
   * jitter; inject a constant in tests to keep them fast and deterministic.
   */
  retryDelayMs?: (retry: number, category: ProviderErrorCategory) => number;
}

interface ComboInput {
  candidates: ComboCandidate[];
  request: CompletionRequest;
  runner: ComboRunner;
}

function dedupe(candidates: ComboCandidate[]): ComboCandidate[] {
  const seen = new Set<string>();
  const out: ComboCandidate[] = [];
  for (const candidate of candidates) {
    const key = `${candidate.connectionId}|${candidate.providerId}|${candidate.modelId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(candidate);
  }
  return out;
}

export function planCandidates(
  candidates: ComboCandidate[],
  maxAttempts: number = DEFAULT_MAX_ATTEMPTS,
): ComboCandidate[] {
  return dedupe(candidates).slice(0, Math.max(1, maxAttempts));
}

/**
 * Transient outages worth retrying on the SAME candidate before moving on.
 * Authentication failures are deliberately absent: a rejected credential will
 * fail identically on retry, so the remedy is skipping that connection, not
 * retrying it. Unknown-model errors are absent too — the next candidate (a
 * different model) is the remedy, not a second call to a model that 404'd.
 */
const RETRYABLE: Record<ProviderErrorCategory, boolean> = {
  rate_limited: true,
  timeout: true,
  provider_unavailable: true,
  server_error: true,
  network_error: true,
  unknown: true,
  authentication_error: false,
  invalid_model: false,
  invalid_request: false,
  content_policy: false,
  cancelled: false,
};

export function defaultRetryDelayMs(retry: number): number {
  const capped = Math.min(RETRY_MAX_DELAY_MS, RETRY_BASE_DELAY_MS * 2 ** Math.max(0, retry));
  return Math.floor(capped * (0.5 + Math.random() * 0.5));
}

function sleep(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (ms <= 0) return Promise.resolve(!(signal?.aborted ?? false));
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      cleanup();
      resolve(!(signal?.aborted ?? false));
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      cleanup();
      resolve(false);
    };
    const cleanup = () => signal?.removeEventListener('abort', onAbort);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function executeCombo<T = CompletionResult>(
  input: ComboInput,
  options: ExecuteComboOptions<T> = {},
): Promise<ComboOutcome<T>> {
  const startedAt = Date.now();
  const maxAttempts = Math.max(1, options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS);
  const deadlineMs = Math.max(1_000, options.deadlineMs ?? DEFAULT_DEADLINE_MS);
  const maxRetries = Math.max(0, options.maxRetries ?? DEFAULT_MAX_RETRIES);
  const retryDelayMs = options.retryDelayMs ?? defaultRetryDelayMs;
  const planned = planCandidates(input.candidates, maxAttempts);
  const attempts: ComboAttempt[] = [];
  /** Connections whose credentials were definitively rejected this run. */
  const authDead = new Set<string>();

  if (planned.length === 0) {
    return {
      ok: false,
      attempts,
      elapsedMs: Date.now() - startedAt,
      fellBack: false,
      error: new ProviderError('No AI candidates were configured for this request.', {
        category: 'invalid_request',
      }),
    };
  }

  let lastError: ProviderError | undefined;

  for (let index = 0; index < planned.length; index += 1) {
    if (options.signal?.aborted) {
      lastError = new ProviderError('Request was cancelled.', { category: 'cancelled' });
      break;
    }
    if (Date.now() - startedAt > deadlineMs) {
      lastError = lastError
        ? new ProviderError('Combo deadline exceeded.', {
            category: 'timeout',
            providerId: lastError.providerId,
            modelId: lastError.modelId,
          })
        : new ProviderError('Combo deadline exceeded.', { category: 'timeout' });
      break;
    }

    const candidate = planned[index];
    if (authDead.has(candidate.connectionId)) {
      const skipped: ComboAttempt = {
        index,
        providerId: candidate.providerId,
        modelId: candidate.modelId,
        connectionId: candidate.connectionId,
        status: 'error',
        durationMs: 0,
        category: 'authentication_error',
        fallback: false,
        skipped: true,
      };
      attempts.push(skipped);
      options.onAttempt?.(skipped);
      continue;
    }

    let advanced = false;
    let halt = false;
    for (let retry = 0; retry <= maxRetries && !advanced && !halt; retry += 1) {
      if (options.signal?.aborted) {
        lastError = new ProviderError('Request was cancelled.', { category: 'cancelled' });
        break;
      }
      const attemptStarted = Date.now();
      let emittedChunk = false;
      const onChunk = (text: string) => {
        if (!text) return;
        emittedChunk = true;
        options.onChunk?.(text);
      };

      try {
        const remaining = Math.max(1_000, deadlineMs - (Date.now() - startedAt));
        const scopedRequest =
          input.request.timeoutMs !== undefined
            ? { ...input.request, timeoutMs: Math.min(input.request.timeoutMs, remaining) }
            : options.deadlineMs !== undefined
              ? { ...input.request, timeoutMs: remaining }
              : input.request;
        const completion = await input.runner(candidate, scopedRequest, options.onChunk ? onChunk : undefined);
        let value: T;
        if (options.transform) {
          try {
            value = await options.transform(completion);
          } catch (transformErr) {
            const error = toProviderError(transformErr, {
              providerId: candidate.providerId,
              modelId: candidate.modelId,
            });
            lastError = error;
            const attempt: ComboAttempt = {
              index,
              providerId: candidate.providerId,
              modelId: candidate.modelId,
              connectionId: candidate.connectionId,
              status: 'error',
              durationMs: Date.now() - attemptStarted,
              category: error.category,
              fallback: false,
              retry,
            };
            attempts.push(attempt);
            options.onAttempt?.(attempt);
            if (options.transformFallback === false) {
              halt = true;
              break;
            }
            advanced = true;
            continue;
          }
        } else {
          value = completion as unknown as T;
        }
        const attempt: ComboAttempt = {
          index,
          providerId: candidate.providerId,
          modelId: candidate.modelId,
          connectionId: candidate.connectionId,
          status: 'ok',
          durationMs: Date.now() - attemptStarted,
          fallback: index > 0,
          retry,
        };
        attempts.push(attempt);
        options.onAttempt?.(attempt);
        return {
          ok: true,
          value,
          attempts,
          providerId: candidate.providerId,
          modelId: candidate.modelId,
          connectionId: candidate.connectionId,
          elapsedMs: Date.now() - startedAt,
          fellBack: index > 0,
        };
      } catch (err) {
        let error = toProviderError(err, { providerId: candidate.providerId, modelId: candidate.modelId });
        let eligible = isFallbackEligible(error.category);

        if (emittedChunk) {
          error = new ProviderError('Streaming output was interrupted after content was sent.', {
            category: error.category,
            providerId: error.providerId,
            modelId: error.modelId,
            cause: err,
          });
          eligible = false;
        }

        lastError = error;
        const attempt: ComboAttempt = {
          index,
          providerId: candidate.providerId,
          modelId: candidate.modelId,
          connectionId: candidate.connectionId,
          status: 'error',
          durationMs: Date.now() - attemptStarted,
          category: error.category,
          fallback: false,
          retry,
        };
        attempts.push(attempt);
        options.onAttempt?.(attempt);

        if (!eligible) {
          if (error.category === 'authentication_error') {
            // Definitive for THIS connection only: other connections (a
            // different key, the Gemini safety net) may still succeed, so the
            // chain continues — but nothing on the dead connection is called
            // again without a configuration change.
            authDead.add(candidate.connectionId);
            advanced = true;
          } else {
            halt = true;
          }
          break;
        }
        if (
          options.retryTimeouts === false &&
          error.category === 'timeout' &&
          index < planned.length - 1
        ) {
          advanced = true;
          break;
        }
        if (!RETRYABLE[error.category] || retry >= maxRetries) {
          advanced = true;
          break;
        }
        const computedDelay = Math.max(0, retryDelayMs(retry, error.category));
        const delay =
          !options.retryDelayMs &&
          typeof error.retryAfterMs === 'number' &&
          Number.isFinite(error.retryAfterMs) &&
          error.retryAfterMs > 0
            ? Math.min(RETRY_MAX_DELAY_MS, Math.max(computedDelay, error.retryAfterMs))
            : computedDelay;
        if (Date.now() - startedAt + delay > deadlineMs) {
          advanced = true;
          break;
        }
        const slept = await sleep(delay, options.signal);
        if (!slept) {
          lastError = new ProviderError('Request was cancelled.', { category: 'cancelled' });
          break;
        }
      }
    }
    if (halt || lastError?.category === 'cancelled') break;
  }

  const error =
    lastError ??
    new ProviderError('All AI candidates failed.', { category: 'unknown' });
  return {
    ok: false,
    attempts,
    elapsedMs: Date.now() - startedAt,
    fellBack: attempts.some((attempt) => attempt.fallback),
    error,
  };
}
