import { describe, expect, it, vi } from 'vitest';

// Real helper under test. The 800ms backoff inside withSupabaseQueryRetry is
// part of the contract (matches rbac.ts), so a retry test will take ~0.8s.

import { isRetryableSupabaseError, withSupabaseQueryRetry } from './retry';

describe('isRetryableSupabaseError', () => {
  it('flags auth retryable fetch errors (status 0)', () => {
    const e = Object.assign(new Error('fetch failed'), { name: 'AuthRetryableFetchError', status: 0 });
    expect(isRetryableSupabaseError(e)).toBe(true);
  });

  it('flags Undici socket failures', () => {
    const e = new TypeError('fetch failed');
    (e as unknown as { cause: { code: string; message: string } }).cause = {
      code: 'UND_ERR_SOCKET',
      message: 'other side closed',
    };
    expect(isRetryableSupabaseError(e)).toBe(true);
  });

  it('flags Postgrest network failures carried in the error field', () => {
    expect(isRetryableSupabaseError({ message: 'TypeError: fetch failed', code: '' })).toBe(true);
  });

  it('never flags Postgrest business errors', () => {
    expect(isRetryableSupabaseError({ message: 'relation does not exist', code: 'PGRST205' })).toBe(false);
    expect(isRetryableSupabaseError({ message: 'column does not exist', code: '42703' })).toBe(false);
    expect(isRetryableSupabaseError(null)).toBe(false);
  });
});

describe('withSupabaseQueryRetry', () => {
  it('retries once when the first Postgrest result is a network blip', async () => {
    const blip = { error: { message: 'TypeError: fetch failed' } };
    const ok = { error: null, data: { id: 1 } };
    let calls = 0;
    const result = await withSupabaseQueryRetry(async () => {
      calls += 1;
      return calls === 1 ? (blip as never) : (ok as never);
    });
    expect(calls).toBe(2);
    expect(result).toEqual(ok);
  });

  it('does not retry Postgrest business errors', async () => {
    let calls = 0;
    await withSupabaseQueryRetry(async () => {
      calls += 1;
      return { error: { code: 'PGRST205', message: 'table missing' } } as never;
    });
    expect(calls).toBe(1);
  });
});

describe('guard-server requireWelcomeCompleted transient handling', () => {
  const USER = { id: 'user-9' };

  it('503s honestly when the auth endpoint is unreachable after retry', async () => {
    vi.resetModules();
    vi.doMock('@/lib/auth/rbac', () => ({
      getVerifiedUser: vi.fn(async () => ({ user: null, unreachable: true })),
    }));
    vi.doMock('@/lib/supabase/server', () => ({
      createServerSupabaseClient: vi.fn(() => ({})),
    }));
    const { requireWelcomeCompleted } = await import('@/lib/r1/guard-server');
    const res = await requireWelcomeCompleted();
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.response.status).toBe(503);
      const body = (await res.response.json()) as Record<string, unknown>;
      expect(body.error).toContain('temporarily unavailable');
    }
  });

  it('401s when the session is genuinely absent', async () => {
    vi.resetModules();
    vi.doMock('@/lib/auth/rbac', () => ({
      getVerifiedUser: vi.fn(async () => ({ user: null, unreachable: false })),
    }));
    vi.doMock('@/lib/supabase/server', () => ({
      createServerSupabaseClient: vi.fn(() => ({})),
    }));
    const { requireWelcomeCompleted } = await import('@/lib/r1/guard-server');
    const res = await requireWelcomeCompleted();
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.response.status).toBe(401);
      const body = (await res.response.json()) as Record<string, unknown>;
      expect(body.error).toContain('Authentication');
    }
  });

  it('passes when a verified user exists', async () => {
    vi.resetModules();
    vi.doMock('@/lib/auth/rbac', () => ({
      getVerifiedUser: vi.fn(async () => ({ user: USER, unreachable: false })),
    }));
    vi.doMock('@/lib/supabase/server', () => ({
      createServerSupabaseClient: vi.fn(() => ({})),
    }));
    vi.doMock('@/lib/r1/guard', () => ({
      resolveWelcomeCompleted: vi.fn(async () => true),
      WELCOME_REQUIRED_MESSAGE: 'Welcome required.',
    }));
    const { requireWelcomeCompleted } = await import('@/lib/r1/guard-server');
    const res = await requireWelcomeCompleted();
    expect(res.ok).toBe(true);
  });
});
