import { describe, expect, it } from 'vitest';
import {
  classifyApiError,
  DEFAULT_MODEL_REGISTRY,
  modelSupportsCapability,
  nextUtcMidnightMs,
  RequestQueue,
  selectCapableModels,
} from './index';

describe('@r1/resilience — registry, classifier, queue', () => {
  it('enforces explicit capabilities in Model Capability Registry', () => {
    const visionModels = selectCapableModels(DEFAULT_MODEL_REGISTRY, 'vision');
    expect(visionModels.map((m) => m.id)).toEqual(['gemini-4-hydrogen', 'gemini-3.8-flash']);
    expect(modelSupportsCapability(DEFAULT_MODEL_REGISTRY, 'gemini-3.5-flash-lite', 'vision')).toBe(false);
    expect(modelSupportsCapability(DEFAULT_MODEL_REGISTRY, 'gemini-3.5-flash-lite', 'fast_repair')).toBe(true);
    expect(modelSupportsCapability(DEFAULT_MODEL_REGISTRY, 'unknown-model', 'structured_json')).toBe(false);
  });

  it('distinguishes 429 RPM, 429 RPD, 500–504, and network errors deterministically', () => {
    expect(
      classifyApiError({
        status: 429,
        message: 'Too many requests',
        details: { quotaMetric: 'RequestsPerMinute' },
      }),
    ).toBe('RATE_LIMIT_RPM');

    expect(
      classifyApiError({
        status: 429,
        message: 'QuotaExceeded',
        details: { quotaMetric: 'RequestsPerDay' },
      }),
    ).toBe('QUOTA_EXHAUSTED_RPD');

    // Even if both words appear, RPD wins so daily quota is never retried!
    expect(
      classifyApiError({
        status: 429,
        message: 'Rate limit PerDay QuotaExceeded',
      }),
    ).toBe('QUOTA_EXHAUSTED_RPD');

    expect(classifyApiError({ status: 500, message: 'Internal Server Error' })).toBe('SERVICE_UNAVAILABLE');
    expect(classifyApiError({ status: 502, message: 'Bad Gateway' })).toBe('SERVICE_UNAVAILABLE');
    expect(classifyApiError({ status: 503, message: 'Service Unavailable' })).toBe('SERVICE_UNAVAILABLE');
    expect(classifyApiError({ status: 504, message: 'Gateway Timeout' })).toBe('SERVICE_UNAVAILABLE');

    expect(classifyApiError({ code: 'ECONNRESET', message: 'socket hang up' })).toBe('NETWORK_ERROR');
    expect(classifyApiError({ code: 'ETIMEDOUT', message: 'request timed out' })).toBe('NETWORK_ERROR');
    expect(classifyApiError(new Error('Offline'))).toBe('NETWORK_ERROR');
  });

  it('computes exact next UTC midnight timestamp', () => {
    const now = Date.UTC(2026, 11, 19, 14, 35, 12);
    const midnight = nextUtcMidnightMs(now);
    expect(midnight).toBe(Date.UTC(2026, 11, 20, 0, 0, 0, 0));
  });

  it('serializes concurrent tasks in RequestQueue FIFO order', async () => {
    const queue = new RequestQueue(1);
    const order: string[] = [];
    let maxActive = 0;

    const run = (id: string, delayMs: number) =>
      queue.enqueue(async () => {
        maxActive = Math.max(maxActive, queue.activeCount);
        order.push(`start:${id}`);
        await new Promise((r) => setTimeout(r, delayMs));
        order.push(`end:${id}`);
        return id;
      });

    const results = await Promise.all([run('a', 15), run('b', 5), run('c', 5)]);
    expect(results).toEqual(['a', 'b', 'c']);
    expect(maxActive).toBe(1);
    expect(order).toEqual(['start:a', 'end:a', 'start:b', 'end:b', 'start:c', 'end:c']);
  });
});
