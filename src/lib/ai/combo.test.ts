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
    });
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

  it('stops the whole chain on terminal categories (auth)', async () => {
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
    expect(outcome.attempts).toHaveLength(1);
    expect(runner).toHaveBeenCalledTimes(1);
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
});
