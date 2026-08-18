import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

// ─── Tower API routes — behavior tests with mocked Supabase ─────────────────

const mockUser = { id: 'user-1' };

function mockRouteDeps(overrides: {
  rpcResult?: unknown;
  rpcError?: Error | null;
  towerRow?: Record<string, unknown> | null;
  roles?: string[];
} = {}) {
  const rpc = vi.fn();
  // The beta gate resolves trusted roles via get_my_roles on every request.
  // Default: a teacher (beta-allowed). Pass `roles: ['student']` to test denial.
  if (overrides.rpcError) rpc.mockRejectedValue(overrides.rpcError);
  else
    rpc.mockImplementation((fn: string) =>
      fn === 'get_my_roles'
        ? Promise.resolve({ data: overrides.roles ?? ['teacher'], error: null })
        : Promise.resolve({ data: overrides.rpcResult, error: null }),
    );

  const from = vi.fn().mockReturnValue({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: overrides.towerRow ?? null, error: null }),
  });

  const supabase = {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: mockUser }, error: null }) },
    from,
    rpc,
  };

  return { rpc, from, supabase };
}

// ─── join ─────────────────────────────────────────────────────────────────────

describe('POST /api/tower/join', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const { supabase } = mockRouteDeps();
    supabase.auth.getUser.mockResolvedValueOnce({ data: { user: null }, error: null });

    vi.doMock('@/lib/supabase/server', () => ({ createServerSupabaseClient: () => supabase }));
    vi.doMock('@/lib/auth/origin', () => ({ originGuard: () => null }));
    vi.doMock('@/lib/r1/guard', () => ({
      resolveWelcomeCompleted: async () => true,
      WELCOME_REQUIRED_MESSAGE: 'Complete the welcome first.',
    }));
    vi.doMock('@/lib/rate-limit', () => ({
      rateLimit: async () => ({ response: null }),
    }));

    const { POST } = await import('@/app/api/tower/join/route');
    const req = new NextRequest('http://localhost/api/tower/join', {
      method: 'POST',
      body: JSON.stringify({ towerId: 't1' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('enforces the welcome gate before anything else', async () => {
    const { supabase } = mockRouteDeps();
    vi.doMock('@/lib/supabase/server', () => ({ createServerSupabaseClient: () => supabase }));
    vi.doMock('@/lib/auth/origin', () => ({ originGuard: () => null }));
    vi.doMock('@/lib/r1/guard', () => ({
      resolveWelcomeCompleted: async () => false,
      WELCOME_REQUIRED_MESSAGE: 'Complete the welcome first.',
    }));
    vi.doMock('@/lib/rate-limit', () => ({
      rateLimit: async () => ({ response: null }),
    }));

    const { POST } = await import('@/app/api/tower/join/route');
    const req = new NextRequest('http://localhost/api/tower/join', {
      method: 'POST',
      body: JSON.stringify({ towerId: 't1' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it('rejects a missing tower id', async () => {
    const { supabase, rpc } = mockRouteDeps();
    vi.doMock('@/lib/supabase/server', () => ({ createServerSupabaseClient: () => supabase }));
    vi.doMock('@/lib/auth/origin', () => ({ originGuard: () => null }));
    vi.doMock('@/lib/r1/guard', () => ({
      resolveWelcomeCompleted: async () => true,
      WELCOME_REQUIRED_MESSAGE: 'Complete the welcome first.',
    }));
    vi.doMock('@/lib/rate-limit', () => ({
      rateLimit: async () => ({ response: null }),
    }));

    const { POST } = await import('@/app/api/tower/join/route');
    const req = new NextRequest('http://localhost/api/tower/join', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(rpc).not.toHaveBeenCalledWith('tower_join_faculty', expect.anything());
  });

  it('rejects students — the tower is beta (teachers and admins only)', async () => {
    const { supabase, rpc } = mockRouteDeps({ roles: ['student'] });
    vi.doMock('@/lib/supabase/server', () => ({ createServerSupabaseClient: () => supabase }));
    vi.doMock('@/lib/auth/origin', () => ({ originGuard: () => null }));
    vi.doMock('@/lib/r1/guard', () => ({
      resolveWelcomeCompleted: async () => true,
      WELCOME_REQUIRED_MESSAGE: 'Complete the welcome first.',
    }));
    vi.doMock('@/lib/rate-limit', () => ({
      rateLimit: async () => ({ response: null }),
    }));

    const { POST } = await import('@/app/api/tower/join/route');
    const req = new NextRequest('http://localhost/api/tower/join', {
      method: 'POST',
      body: JSON.stringify({ towerId: 't1' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(rpc).not.toHaveBeenCalledWith('tower_join_faculty', expect.anything());
  });

  it('joins via the RPC when authorized', async () => {
    const { supabase, rpc } = mockRouteDeps({ rpcResult: true });
    vi.doMock('@/lib/supabase/server', () => ({ createServerSupabaseClient: () => supabase }));
    vi.doMock('@/lib/auth/origin', () => ({ originGuard: () => null }));
    vi.doMock('@/lib/r1/guard', () => ({
      resolveWelcomeCompleted: async () => true,
      WELCOME_REQUIRED_MESSAGE: 'Complete the welcome first.',
    }));
    vi.doMock('@/lib/rate-limit', () => ({
      rateLimit: async () => ({ response: null }),
    }));

    const { POST } = await import('@/app/api/tower/join/route');
    const req = new NextRequest('http://localhost/api/tower/join', {
      method: 'POST',
      body: JSON.stringify({ towerId: 't1' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('tower_join_faculty', { p_tower_id: 't1' });
    const body = await res.json();
    expect(body.joined).toBe(true);
  });
});

// ─── submit ───────────────────────────────────────────────────────────────────

describe('POST /api/tower/submit', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('forwards only safe fields to the grading RPC', async () => {
    const rpc = vi.fn().mockImplementation((fn: string) =>
      fn === 'get_my_roles'
        ? Promise.resolve({ data: ['teacher'], error: null })
        : Promise.resolve({ data: [{ result: { correct: true, xp_awarded: 8 } }], error: null }),
    );
    const supabase = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: mockUser }, error: null }) },
      from: vi.fn(),
      rpc,
    };
    vi.doMock('@/lib/supabase/server', () => ({ createServerSupabaseClient: () => supabase }));
    vi.doMock('@/lib/auth/origin', () => ({ originGuard: () => null }));
    vi.doMock('@/lib/r1/guard', () => ({
      resolveWelcomeCompleted: async () => true,
      WELCOME_REQUIRED_MESSAGE: 'Complete the welcome first.',
    }));
    vi.doMock('@/lib/rate-limit', () => ({
      rateLimit: async () => ({ response: null }),
    }));

    const { POST } = await import('@/app/api/tower/submit/route');
    const req = new NextRequest('http://localhost/api/tower/submit', {
      method: 'POST',
      body: JSON.stringify({ exerciseId: 'e1', answer: '42', timeMs: 5000, hintsUsed: 1 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('tower_submit_answer', {
      p_exercise_id: 'e1',
      p_answer: { value: '42' },
      p_time_ms: 5000,
      p_hints_used: 1,
    });
  });

  it('rejects students — the tower is beta (teachers and admins only)', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ result: { correct: true, xp_awarded: 8 } }], error: null });
    const supabase = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: mockUser }, error: null }) },
      from: vi.fn(),
      rpc,
    };
    vi.doMock('@/lib/supabase/server', () => ({ createServerSupabaseClient: () => supabase }));
    vi.doMock('@/lib/auth/origin', () => ({ originGuard: () => null }));
    vi.doMock('@/lib/r1/guard', () => ({
      resolveWelcomeCompleted: async () => true,
      WELCOME_REQUIRED_MESSAGE: 'Complete the welcome first.',
    }));
    vi.doMock('@/lib/rate-limit', () => ({
      rateLimit: async () => ({ response: null }),
    }));

    // get_my_roles answers with a plain student → beta denial.
    supabase.rpc.mockImplementation((fn: string) =>
      fn === 'get_my_roles'
        ? Promise.resolve({ data: ['student'], error: null })
        : Promise.resolve({ data: [{ result: { correct: true, xp_awarded: 8 } }], error: null }),
    );

    const { POST } = await import('@/app/api/tower/submit/route');
    const req = new NextRequest('http://localhost/api/tower/submit', {
      method: 'POST',
      body: JSON.stringify({ exerciseId: 'e1', answer: '42', timeMs: 5000, hintsUsed: 1 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(rpc).not.toHaveBeenCalledWith('tower_submit_answer', expect.anything());
  });

  it('rejects invalid payloads without calling the RPC', async () => {
    const rpc = vi.fn().mockImplementation((fn: string) =>
      fn === 'get_my_roles' ? Promise.resolve({ data: ['teacher'], error: null }) : Promise.resolve({ data: null, error: null }),
    );
    const supabase = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: mockUser }, error: null }) },
      from: vi.fn(),
      rpc,
    };
    vi.doMock('@/lib/supabase/server', () => ({ createServerSupabaseClient: () => supabase }));
    vi.doMock('@/lib/auth/origin', () => ({ originGuard: () => null }));
    vi.doMock('@/lib/r1/guard', () => ({
      resolveWelcomeCompleted: async () => true,
      WELCOME_REQUIRED_MESSAGE: 'Complete the welcome first.',
    }));
    vi.doMock('@/lib/rate-limit', () => ({
      rateLimit: async () => ({ response: null }),
    }));

    const { POST } = await import('@/app/api/tower/submit/route');
    for (const bad of [
      {},
      { exerciseId: 'e1', answer: '' },
      { exerciseId: 'e1', answer: 'x', timeMs: -5 },
      { exerciseId: 'e1', answer: 'x', hintsUsed: -1 },
    ]) {
      const req = new NextRequest('http://localhost/api/tower/submit', {
        method: 'POST',
        body: JSON.stringify(bad),
      });
      const res = await POST(req);
      expect(res.status).toBe(400);
    }
    expect(rpc).not.toHaveBeenCalledWith('tower_submit_answer', expect.anything());
  });
});