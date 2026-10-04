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

export async function executeCombo<T = CompletionResult>(
  input: ComboInput,
  options: ExecuteComboOptions<T> = {},
): Promise<ComboOutcome<T>> {
  const startedAt = Date.now();
  const maxAttempts = Math.max(1, options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS);
  const deadlineMs = Math.max(1_000, options.deadlineMs ?? DEFAULT_DEADLINE_MS);
  const planned = planCandidates(input.candidates, maxAttempts);
  const attempts: ComboAttempt[] = [];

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
    const attemptStarted = Date.now();
    let emittedChunk = false;
    const onChunk = (text: string) => {
      if (!text) return;
      emittedChunk = true;
      options.onChunk?.(text);
    };

    try {
      const completion = await input.runner(candidate, input.request, options.onChunk ? onChunk : undefined);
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
          };
          attempts.push(attempt);
          options.onAttempt?.(attempt);
          if (options.transformFallback === false) break;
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
      };
      attempts.push(attempt);
      options.onAttempt?.(attempt);

      if (!eligible) break;
    }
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
