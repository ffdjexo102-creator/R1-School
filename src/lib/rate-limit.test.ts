import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';

// Force in-memory path for deterministic unit tests (no Supabase)
process.env.DISABLE_DISTRIBUTED_RATE_LIMIT = '1';

import { rateLimit, _clearRateLimitBucketsForTests } from './rate-limit';

function req(ip = '1.2.3.4'): NextRequest {
  return new NextRequest('http://localhost/api/test', {
    headers: { 'x-forwarded-for': ip },
  });
}

describe('rate-limit — distributed with in-memory fallback (P1-01)', () => {
  beforeEach(() => {
    _clearRateLimitBucketsForTests();
    vi.useRealTimers();
  });

  it('allows requests up to the limit', async () => {
    const r = req('10.0.0.1');
    for (let i = 0; i < 5; i++) {
      const { response } = await rateLimit({ request: r, namespace: 'test-allow', limit: 5, windowMs: 60_000, userId: 'u1' });
      expect(response).toBeNull();
    }
  });

  it('denies the (limit+1)th request with 429 and Retry-After', async () => {
    const r = req('10.0.0.2');
    for (let i = 0; i < 3; i++) {
      const { response } = await rateLimit({ request: r, namespace: 'test-deny', limit: 3, windowMs: 60_000, userId: 'u2' });
      expect(response).toBeNull();
    }
    const { response, retryAfter } = await rateLimit({ request: r, namespace: 'test-deny', limit: 3, windowMs: 60_000, userId: 'u2' });
    expect(response).not.toBeNull();
    expect(response!.status).toBe(429);
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(response!.headers.get('Retry-After')).toBe(String(retryAfter));
    const body = await response!.json();
    expect(body.error).toMatch(/Too many requests/);
  });

  it('expires after the window — allows again', async () => {
    vi.useFakeTimers();
    const r = req('10.0.0.3');
    const windowMs = 2000;
    for (let i = 0; i < 2; i++) {
      const { response } = await rateLimit({ request: r, namespace: 'test-expire', limit: 2, windowMs, userId: 'u3' });
      expect(response).toBeNull();
    }
    // third is blocked
    let res = await rateLimit({ request: r, namespace: 'test-expire', limit: 2, windowMs, userId: 'u3' });
    expect(res.response).not.toBeNull();
    expect(res.response!.status).toBe(429);

    // advance past window
    vi.advanceTimersByTime(2100);
    res = await rateLimit({ request: r, namespace: 'test-expire', limit: 2, windowMs, userId: 'u3' });
    expect(res.response).toBeNull();

    vi.useRealTimers();
  });

  it('handles concurrent requests — only limit allowed, rest denied (race-safe per process)', async () => {
    const r = req('10.0.0.4');
    const limit = 5;
    const namespace = 'test-concurrent';
    const userId = 'u4-concurrent';

    // Fire 10 concurrent checks for same identity
    const results = await Promise.all(
      Array.from({ length: 10 }, () => rateLimit({ request: r, namespace, limit, windowMs: 60_000, userId }))
    );
    const allowed = results.filter((x) => x.response === null).length;
    const denied = results.filter((x) => x.response !== null).length;
    expect(allowed).toBe(5);
    expect(denied).toBe(5);
    // All denied have 429
    for (const { response } of results.filter((x) => x.response !== null)) {
      expect(response!.status).toBe(429);
    }
  });

  it('isolates namespaces and identities', async () => {
    const r = req('10.0.0.5');
    const { response: r1 } = await rateLimit({ request: r, namespace: 'ns-a', limit: 1, windowMs: 60_000, userId: 'alice' });
    expect(r1).toBeNull();
    // same user different namespace — allowed
    const { response: r2 } = await rateLimit({ request: r, namespace: 'ns-b', limit: 1, windowMs: 60_000, userId: 'alice' });
    expect(r2).toBeNull();
    // same namespace different user — allowed
    const { response: r3 } = await rateLimit({ request: r, namespace: 'ns-a', limit: 1, windowMs: 60_000, userId: 'bob' });
    expect(r3).toBeNull();
    // same ns+user again — now denied
    const { response: r4 } = await rateLimit({ request: r, namespace: 'ns-a', limit: 1, windowMs: 60_000, userId: 'alice' });
    expect(r4).not.toBeNull();
    expect(r4!.status).toBe(429);
  });

  it('falls back to memory when distributed is disabled — does not allow unlimited', async () => {
    // Already disabled via env; verify that a tight limit still caps
    const r = req('10.0.0.6');
    for (let i = 0; i < 2; i++) {
      const { response } = await rateLimit({ request: r, namespace: 'test-fallback', limit: 2, windowMs: 60_000, userId: 'u-fallback' });
      expect(response).toBeNull();
    }
    const { response } = await rateLimit({ request: r, namespace: 'test-fallback', limit: 2, windowMs: 60_000, userId: 'u-fallback' });
    expect(response).not.toBeNull();
    expect(response!.status).toBe(429);
  });

  it('uses IP when userId is null (anonymous)', async () => {
    const r1 = new NextRequest('http://localhost/api/test', { headers: { 'x-forwarded-for': '9.9.9.9' } });
    const r2 = new NextRequest('http://localhost/api/test', { headers: { 'x-forwarded-for': '9.9.9.10' } });
    for (let i = 0; i < 1; i++) {
      const { response } = await rateLimit({ request: r1, namespace: 'test-ip', limit: 1, windowMs: 60_000, userId: null });
      expect(response).toBeNull();
    }
    const { response: denied } = await rateLimit({ request: r1, namespace: 'test-ip', limit: 1, windowMs: 60_000, userId: null });
    expect(denied).not.toBeNull();
    // different IP — allowed
    const { response: allowed } = await rateLimit({ request: r2, namespace: 'test-ip', limit: 1, windowMs: 60_000, userId: null });
    expect(allowed).toBeNull();
  });
});
