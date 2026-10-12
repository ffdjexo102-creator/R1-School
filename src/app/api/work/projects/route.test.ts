import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// Work project creation — failure observability + success contract,
// with a mocked Supabase client (no production data touched).

const mocks = vi.hoisted(() => ({
  single: vi.fn(),
  logSpy: vi.fn(),
  zenResponse: null as null | Response,
}));

vi.mock('@/lib/work/zen', () => ({
  requireZen: vi.fn(async () => mocks.zenResponse),
}));

vi.mock('@/lib/auth/rbac', () => ({
  // Work Mode is admin-only beta: tests authenticate as an admin so the
  // beta gate passes and the DB/Zen contracts under test are exercised.
  requireAuth: vi.fn(async () => ({ ok: true as const, user: { id: 'user-1' }, roles: ['admin'] })),
}));

vi.mock('@/lib/auth/origin', () => ({
  originGuard: vi.fn(() => null),
}));

vi.mock('@/lib/rate-limit', () => ({
  rateLimit: vi.fn(async () => ({})),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({
    from: () => ({
      insert: () => ({
        select: () => ({
          single: (...args: unknown[]) => (mocks.single as (...a: unknown[]) => unknown)(...args),
        }),
      }),
    }),
  })),
  createServiceSupabaseClient: vi.fn(() => null),
}));

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/work/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/work/projects', () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.single.mockReset();
    mocks.logSpy.mockReset();
    mocks.zenResponse = null;
    vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      (mocks.logSpy as (...a: unknown[]) => void)(...args);
    });
  });

  it('missing work_projects table → safe 500 AND real DB code in server log', async () => {
    mocks.single.mockResolvedValue({
      data: null,
      error: {
        message: "Could not find the table 'public.work_projects' in the schema cache",
        code: 'PGRST205',
        details: null,
        hint: null,
      },
    });
    const { POST } = await import('@/app/api/work/projects/route');
    const res = await POST(makeRequest({ name: 'Landing page' }));
    expect(res.status).toBe(500);
    const body = (await res.json()) as Record<string, unknown>;
    // Browser stays safe: no internal codes leak.
    expect(body.error).toBe('Could not create the project.');
    expect(body.code).toBeUndefined();
    // Server log carries the real diagnostic.
    const logged = (mocks.logSpy.mock.calls as unknown[][])
      .map((c) => String(c[0] ?? ''))
      .join('\n');
    expect(logged).toContain('project.create.failed');
    expect(logged).toContain('PGRST205');
  });

  it('RLS denial → safe 500 with the real code logged, not bypassed', async () => {
    mocks.single.mockResolvedValue({
      data: null,
      error: {
        message: 'new row violates row-level security policy for table "work_projects"',
        code: '42501',
        details: null,
        hint: null,
      },
    });
    const { POST } = await import('@/app/api/work/projects/route');
    const res = await POST(makeRequest({ name: 'Landing page' }));
    expect(res.status).toBe(500);
    const logged = (mocks.logSpy.mock.calls as unknown[][])
      .map((c) => String(c[0] ?? ''))
      .join('\n');
    expect(logged).toContain('42501');
  });

  it('success → 201 with the created project', async () => {
    const row = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Landing page',
      description: '',
      visibility: 'private',
      storage_provider: 'db',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    mocks.single.mockResolvedValue({ data: row, error: null });
    const { POST } = await import('@/app/api/work/projects/route');
    const res = await POST(makeRequest({ name: 'Landing page' }));
    expect(res.status).toBe(201);
    const body = (await res.json()) as { project?: { id?: string; name?: string } };
    expect(body.project?.id).toBe(row.id);
    expect(body.project?.name).toBe('Landing page');
  });

  it('rejects empty names with 400 before touching the database', async () => {
    const { POST } = await import('@/app/api/work/projects/route');
    const res = await POST(makeRequest({ name: '   ' }));
    expect(res.status).toBe(400);
    expect(mocks.single).not.toHaveBeenCalled();
  });

  it('without a Zen key → 401 zen_key_required, database untouched', async () => {
    mocks.zenResponse = new Response(
      JSON.stringify({ error: 'Work Mode requires your OpenCode API key.', code: 'zen_key_required' }),
      { status: 401 }
    ) as unknown as Response;
    const { POST } = await import('@/app/api/work/projects/route');
    const res = await POST(makeRequest({ name: 'Landing page' }));
    expect(res.status).toBe(401);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.code).toBe('zen_key_required');
    expect(mocks.single).not.toHaveBeenCalled();
  });
});
