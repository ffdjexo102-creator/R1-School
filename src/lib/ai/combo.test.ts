import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_DEADLINE_MS,
  DEFAULT_MAX_ATTEMPTS,
  executeCombo,
  planCandidates,
  type ComboCandidate,
} from './combo';
import { ProviderError } from './providers/errors';
import type { CompletionResult, ResolvedConnection } from './providers/types';

function candidate(
  providerId: string,
  modelId: string,
  connectionId = `${providerId}-conn`,
): ComboCandidate {
  const connection: ResolvedConnection = {
    id: connectionId,
    providerId,
    label: providerId,
    baseUrl: 'https://example.test/v1',
    protocol: 'openai-chat',
    apiKey: 'test-key',
  };
  return { providerId, modelId, connectionId, label: providerId, connection };
}

function completion(text: string): CompletionResult {
  return { text, model: 'stub-model', providerId: 'stub' };
}

const baseRequest = { model: 'stub-model', messages: [] };

describe('planCandidates', () => {
  it('deduplicates by connection + provider + model', () => {
    const a = candidate('p1', 'm1', 'c1');
    const dup = candidate('p1', 'm1', 'c1');
    const other = candidate('p1', 'm1', 'c2');
    const planned = planCandidates([a, dup, other], 5);
    expect(planned).toHaveLength(2);
    expect(planned[0]).toBe(a);
    expect(planned[1]).toBe(other);
  });

  it('caps the plan at maxAttempts', () => {
    const many = Array.from({ length: 8 }, (_, i) => candidate(`p${i}`, `m${i}`, `c${i}`));
    expect(planCandidates(many, 5)).toHaveLength(5);
    expect(planCandidates(many, DEFAULT_MAX_ATTEMPTS)).toHaveLength(DEFAULT_MAX_ATTEMPTS);
    expect(planCandidates(many, 2)).toHaveLength(2);
  });

  it('never returns fewer than one candidate when the input is non-empty', () => {
    expect(planCandidates([candidate('p1', 'm1')], 0)).toHaveLength(1);
  });
});

describe('executeCombo', () => {
  it('returns the first success without fallback', async () => {
    const runner = vi.fn().mockResolvedValue(completion('first'));
    const onAttempt = vi.fn();
    const outcome = await executeCombo(
      {
        candidates: [candidate('p1', 'm1', 'c1'), candidate('p2', 'm2', 'c2')],
        request: baseRequest,
        runner,
      },
      { onAttempt },
    );
    expect(outcome.ok).toBe(true);
    expect(outcome.value?.text).toBe('first');
    expect(outcome.fellBack).toBe(false);
    expect(outcome.attempts).toHaveLength(1);
    expect(outcome.attempts[0]).toMatchObject({ index: 0, status: 'ok', fallback: false });
    expect(runner).toHaveBeenCalledTimes(1);
    expect(onAttempt).toHaveBeenCalledTimes(1);
  });

  it('falls back on eligible errors and records both attempts', async () => {
    const runner = vi
      .fn()
      .mockRejectedValueOnce(new ProviderError('rate limited', { category: 'rate_limited' }))
      .mockResolvedValueOnce(completion('second'));
    const outcome = await executeCombo({
      candidates: [candidate('p1', 'm1', 'c1'), candidate('p2', 'm2', 'c2')],
      request: baseRequest,
      runner,
    }, { maxRetries: 0 });
    expect(outcome.ok).toBe(true);
    expect(outcome.value?.text).toBe('second');
    expect(outcome.fellBack).toBe(true);
    expect(outcome.attempts).toHaveLength(2);
    expect(outcome.attempts[0]).toMatchObject({
      index: 0,
      status: 'error',
      category: 'rate_limited',
      fallback: false,
    });
    expect(outcome.attempts[1]).toMatchObject({ index: 1, status: 'ok', fallback: true });
    expect(runner).toHaveBeenCalledTimes(2);
  });

  it('skips the dead connection on auth errors but still tries other connections', async () => {
    const runner = vi.fn().mockRejectedValue(
      new ProviderError('bad key', { category: 'authentication_error' }),
    );
    const outcome = await executeCombo({
      candidates: [candidate('p1', 'm1', 'c1'), candidate('p2', 'm2', 'c2')],
      request: baseRequest,
      runner,
    });
    expect(outcome.ok).toBe(false);
    expect(outcome.error?.category).toBe('authentication_error');
    // Both connections are tried once (different keys may differ); neither is
    // retried, because a rejected credential fails identically on retry.
    expect(runner).toHaveBeenCalledTimes(2);
    expect(outcome.attempts).toHaveLength(2);
  });

  it('never calls a second model on a connection whose credentials were rejected', async () => {
    const runner = vi.fn().mockRejectedValue(
      new ProviderError('bad key', { category: 'authentication_error' }),
    );
    const outcome = await executeCombo({
      candidates: [
        candidate('p1', 'm1', 'shared'),
        candidate('p1', 'm2', 'shared'),
        candidate('p2', 'm3', 'other'),
      ],
      request: baseRequest,
      runner,
    });
    expect(outcome.ok).toBe(false);
    // First candidate fails auth; the same-connection second candidate is
    // skipped without a call; the healthy connection is still tried.
    expect(runner).toHaveBeenCalledTimes(2);
    expect(outcome.attempts).toHaveLength(3);
    expect(outcome.attempts[1]).toMatchObject({ skipped: true, category: 'authentication_error' });
  });

  it('stops on content_policy and invalid_request without consuming the chain', async () => {
    for (const category of ['content_policy', 'invalid_request', 'cancelled'] as const) {
      const runner = vi.fn().mockRejectedValue(new ProviderError('x', { category }));
      const outcome = await executeCombo({
        candidates: [candidate('p1', 'm1', 'c1'), candidate('p2', 'm2', 'c2')],
        request: baseRequest,
        runner,
      });
      expect(outcome.ok).toBe(false);
      expect(outcome.error?.category).toBe(category);
      expect(runner).toHaveBeenCalledTimes(1);
    }
  });

  it('never falls back after a streamed chunk was already emitted', async () => {
    const runner = vi.fn().mockImplementation(async (_c, _r, onChunk) => {
      if (onChunk) onChunk('partial ');
      throw new ProviderError('provider died', { category: 'provider_unavailable' });
    });
    const onChunk = vi.fn();
    const outcome = await executeCombo(
      {
        candidates: [candidate('p1', 'm1', 'c1'), candidate('p2', 'm2', 'c2')],
        request: baseRequest,
        runner,
      },
      { onChunk },
    );
    expect(outcome.ok).toBe(false);
    expect(runner).toHaveBeenCalledTimes(1);
    expect(outcome.error?.message).toContain('Streaming output was interrupted');
    expect(onChunk).toHaveBeenCalledWith('partial ');
  });

  it('honours a pre-aborted signal as cancelled without running candidates', async () => {
    const controller = new AbortController();
    controller.abort();
    const runner = vi.fn();
    const outcome = await executeCombo(
      { candidates: [candidate('p1', 'm1')], request: baseRequest, runner },
      { signal: controller.signal },
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.error?.category).toBe('cancelled');
    expect(runner).not.toHaveBeenCalled();
  });

  it('fails fast with invalid_request when no candidates exist', async () => {
    const runner = vi.fn();
    const outcome = await executeCombo({ candidates: [], request: baseRequest, runner });
    expect(outcome.ok).toBe(false);
    expect(outcome.error?.category).toBe('invalid_request');
    expect(runner).not.toHaveBeenCalled();
  });

  it('records a transform failure as an attempt error, then falls back', async () => {
    const runner = vi.fn().mockResolvedValue(completion('raw'));
    const transform = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new ProviderError('bad shape', { category: 'unknown' });
      })
      .mockImplementationOnce((result: CompletionResult) => ({
        ...result,
        text: `parsed:${result.text}`,
      }));
    const outcome = await executeCombo(
      {
        candidates: [candidate('p1', 'm1', 'c1'), candidate('p2', 'm2', 'c2')],
        request: baseRequest,
        runner,
      },
      { transform },
    );
    expect(outcome.ok).toBe(true);
    expect(outcome.value?.text).toBe('parsed:raw');
    expect(outcome.attempts).toHaveLength(2);
    expect(outcome.attempts[0]).toMatchObject({ status: 'error', category: 'unknown' });
    expect(outcome.attempts[1]).toMatchObject({ status: 'ok', fallback: true });
  });

  it('stops after a failed transform when transformFallback is false', async () => {
    const runner = vi.fn().mockResolvedValue(completion('raw'));
    const outcome = await executeCombo(
      {
        candidates: [candidate('p1', 'm1', 'c1'), candidate('p2', 'm2', 'c2')],
        request: baseRequest,
        runner,
      },
      {
        transform: () => {
          throw new Error('boom');
        },
        transformFallback: false,
      },
    );
    expect(outcome.ok).toBe(false);
    expect(runner).toHaveBeenCalledTimes(1);
  });

  it('exposes the documented default bounds', () => {
    expect(DEFAULT_MAX_ATTEMPTS).toBe(5);
    expect(DEFAULT_DEADLINE_MS).toBe(120_000);
  });

  // Observed production sequence: `dots-studio/dots-3-note-preview:free`
  // succeeded once through OpenRouter, then a later request to the same model
  // failed with `server_error`. The chain must retry the transient failure on
  // the same model and then fall back — never stop after the first failure.
  describe('observed sequence: success, then transient server_error', () => {
    const dots = () => candidate('openrouter', 'dots-studio/dots-3-note-preview:free', 'conn-or');
    const geminiFallback = () => candidate('gemini', 'gemini-3.1-flash-lite', 'conn-gm');

    it('first request succeeds on the model without fallback', async () => {
      const runner = vi.fn().mockResolvedValue(completion('{"slides":true}'));
      const outcome = await executeCombo(
        { candidates: [dots(), geminiFallback()], request: baseRequest, runner },
        { retryDelayMs: () => 0 },
      );
      expect(outcome.ok).toBe(true);
      expect(outcome.providerId).toBe('openrouter');
      expect(outcome.fellBack).toBe(false);
      expect(outcome.attempts).toHaveLength(1);
      expect(runner).toHaveBeenCalledTimes(1);
    });

    it('transient server_error retries the same model, then falls back and recovers', async () => {
      const runner = vi
        .fn()
        .mockRejectedValueOnce(new ProviderError('upstream 500', { category: 'server_error' }))
        .mockRejectedValueOnce(new ProviderError('upstream 500', { category: 'server_error' }))
        .mockRejectedValueOnce(new ProviderError('upstream 500', { category: 'server_error' }))
        .mockResolvedValueOnce(completion('recovered'));
      const outcome = await executeCombo(
        { candidates: [dots(), geminiFallback()], request: baseRequest, runner },
        { retryDelayMs: () => 0 },
      );
      expect(outcome.ok).toBe(true);
      expect(outcome.value?.text).toBe('recovered');
      expect(outcome.fellBack).toBe(true);
      // Default maxRetries (2): three tries on dots-studio, then the fallback.
      expect(runner).toHaveBeenCalledTimes(4);
      expect(outcome.attempts).toHaveLength(4);
      expect(outcome.attempts[0]).toMatchObject({ status: 'error', category: 'server_error', retry: 0 });
      expect(outcome.attempts[2]).toMatchObject({ status: 'error', category: 'server_error', retry: 2 });
      expect(outcome.attempts[3]).toMatchObject({ status: 'ok', providerId: 'gemini' });
    });

    it('reports server_error with full history when every candidate keeps failing', async () => {
      const runner = vi.fn().mockRejectedValue(new ProviderError('upstream 500', { category: 'server_error' }));
      const outcome = await executeCombo(
        { candidates: [dots(), geminiFallback()], request: baseRequest, runner },
        { retryDelayMs: () => 0 },
      );
      expect(outcome.ok).toBe(false);
      expect(outcome.error?.category).toBe('server_error');
      // Bounded retries on each candidate (3 + 3) — the chain runs to the end.
      expect(runner).toHaveBeenCalledTimes(6);
      expect(outcome.attempts).toHaveLength(6);
      expect(outcome.fellBack).toBe(false);
    });
  });

  it('retries a transient failure on the same candidate with backoff, then succeeds', async () => {
    const runner = vi
      .fn()
      .mockRejectedValueOnce(new ProviderError('overloaded', { category: 'server_error' }))
      .mockRejectedValueOnce(new ProviderError('overloaded', { category: 'server_error' }))
      .mockResolvedValueOnce(completion('recovered'));
    const delays: number[] = [];
    const outcome = await executeCombo(
      { candidates: [candidate('p1', 'm1', 'c1')], request: baseRequest, runner },
      { retryDelayMs: (retry) => { delays.push(retry); return 0; } },
    );
    expect(outcome.ok).toBe(true);
    expect(outcome.value?.text).toBe('recovered');
    expect(runner).toHaveBeenCalledTimes(3);
    expect(delays).toEqual([0, 1]);
    expect(outcome.attempts).toHaveLength(3);
    expect(outcome.attempts[0]).toMatchObject({ status: 'error', retry: 0 });
    expect(outcome.attempts[2]).toMatchObject({ status: 'ok', retry: 2 });
  });

  it('advances immediately to fallback candidate on timeout when retryTimeouts is false', async () => {
    const runner = vi
      .fn()
      .mockRejectedValueOnce(new ProviderError('stalled candidate', { category: 'timeout' }))
      .mockResolvedValueOnce(completion('fast fallback'));
    const outcome = await executeCombo(
      {
        candidates: [candidate('p1', 'm1', 'c1'), candidate('p2', 'm2', 'c2')],
        request: { ...baseRequest, timeoutMs: 25_000 },
        runner,
      },
      { maxRetries: 1, retryTimeouts: false, deadlineMs: 55_000, retryDelayMs: () => 0 },
    );
    expect(outcome.ok).toBe(true);
    expect(outcome.value?.text).toBe('fast fallback');
    expect(outcome.fellBack).toBe(true);
    expect(runner).toHaveBeenCalledTimes(2);
    expect(outcome.attempts).toHaveLength(2);
    expect(outcome.attempts[0]).toMatchObject({ status: 'error', category: 'timeout', retry: 0 });
    expect(outcome.attempts[1]).toMatchObject({ status: 'ok', providerId: 'p2', fallback: true });
  });

  it('gives up on a candidate after maxRetries and moves to the next one', async () => {
    const runner = vi
      .fn()
      .mockRejectedValue(new ProviderError('timeout', { category: 'timeout' }));
    const outcome = await executeCombo(
      {
        candidates: [candidate('p1', 'm1', 'c1'), candidate('p2', 'm2', 'c2')],
        request: baseRequest,
        runner,
      },
      { maxRetries: 1, retryDelayMs: () => 0 },
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.error?.category).toBe('timeout');
    // 2 tries on the first candidate, then 2 on the second — bounded, never more.
    expect(runner).toHaveBeenCalledTimes(4);
  });

  it('does not retry invalid_model on the same candidate — the next model is the remedy', async () => {
    const runner = vi
      .fn()
      .mockRejectedValueOnce(new ProviderError('no such model', { category: 'invalid_model' }))
      .mockResolvedValueOnce(completion('second'));
    const outcome = await executeCombo(
      {
        candidates: [candidate('p1', 'bad-model', 'c1'), candidate('p1', 'good-model', 'c1')],
        request: baseRequest,
        runner,
      },
      { retryDelayMs: () => 0 },
    );
    expect(outcome.ok).toBe(true);
    expect(runner).toHaveBeenCalledTimes(2);
  });

  it('reports all-providers-failing with the last error and full attempt history', async () => {
    const runner = vi
      .fn()
      .mockRejectedValueOnce(new ProviderError('a', { category: 'server_error' }))
      .mockRejectedValueOnce(new ProviderError('b', { category: 'provider_unavailable' }));
    const outcome = await executeCombo(
      {
        candidates: [candidate('p1', 'm1', 'c1'), candidate('p2', 'm2', 'c2')],
        request: baseRequest,
        runner,
      },
      { maxRetries: 0 },
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.error?.category).toBe('provider_unavailable');
    expect(outcome.attempts).toHaveLength(2);
    expect(outcome.fellBack).toBe(false);
  });

  it('uses exponential backoff with jitter by default', async () => {
    const { defaultRetryDelayMs } = await import('./combo');
    for (let i = 0; i < 20; i += 1) {
      const first = defaultRetryDelayMs(0);
      const second = defaultRetryDelayMs(1);
      expect(first).toBeGreaterThanOrEqual(200);
      expect(first).toBeLessThanOrEqual(400);
      expect(second).toBeGreaterThanOrEqual(400);
      expect(second).toBeLessThanOrEqual(800);
    }
    expect(defaultRetryDelayMs(100)).toBeLessThanOrEqual(8000);
  });
});
