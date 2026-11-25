import { beforeEach, describe, expect, it, vi } from 'vitest';

// requireAuth resilience: one bounded retry on transient Supabase Auth
// network failures, honest 503 only when the outage persists.

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  rpc: vi.fn(async () => ({ data: [], error: null })),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({
    auth: { getUser: (...args: unknown[]) => (mocks.getUser as (...a: unknown[]) => unknown)(...args) },
    rpc: (...args: unknown[]) => (mocks.rpc as (...a: unknown[]) => unknown)(...args),
  })),
  createServiceSupabaseClient: vi.fn(() => null),
}));

function retryable(): Error & { status: number } {
  const e = new Error('fetch failed') as Error & { status: number; name: string };
  e.name = 'AuthRetryableFetchError';
  e.status = 0;
  return e;
}

const USER = { id: 'user-1' } as unknown as import('@supabase/supabase-js').User;

describe('requireAuth transient-failure handling', () => {
  beforeEach(() => {
    mocks.getUser.mockReset();
    mocks.rpc.mockReset();
    mocks.rpc.mockResolvedValue({ data: [], error: null });
  });

  it('recovers after a single transient blip (no 503)', async () => {
    mocks.getUser
      .mockRejectedValueOnce(retryable())
      .mockResolvedValue({ data: { user: USER }, error: null });
    const { requireAuth } = await import('@/lib/auth/rbac');
    const res = await requireAuth();
    expect(res.ok).toBe(true);
    expect(mocks.getUser.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('persistent outage → 503 with the safe message (not 401/500)', async () => {
    mocks.getUser.mockRejectedValue(retryable());
    const { requireAuth } = await import('@/lib/auth/rbac');
    const res = await requireAuth();
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.response.status).toBe(503);
      const body = (await res.response.json()) as Record<string, unknown>;
      expect(body.error).toContain('temporarily unavailable');
    }
  });

  it('missing session → 401, never 503', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const { requireAuth } = await import('@/lib/auth/rbac');
    const res = await requireAuth();
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.response.status).toBe(401);
  });

  it('returns fresh Response instances on consecutive unauthenticated requests so bodies never drain', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const { requireAuth } = await import('@/lib/auth/rbac');
    const first = await requireAuth();
    const second = await requireAuth();
    expect(first.ok).toBe(false);
    expect(second.ok).toBe(false);
    if (!first.ok && !second.ok) {
      expect(first.response).not.toBe(second.response);
      expect(first.response.status).toBe(401);
      expect(second.response.status).toBe(401);
      await expect(first.response.json()).resolves.toEqual({ error: 'Authentication required.' });
      await expect(second.response.json()).resolves.toEqual({ error: 'Authentication required.' });
    }
  });

  it('non-retryable throw → 401, never 503', async () => {
    mocks.getUser.mockRejectedValue(new Error('boom'));
    const { requireAuth } = await import('@/lib/auth/rbac');
    const res = await requireAuth();
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.response.status).toBe(401);
  });
});
