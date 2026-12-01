import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const state = vi.hoisted(() => ({
  headersMap: new Map<string, string>(),
  cookiesList: [] as { name: string; value: string }[],
  cookieSetCalls: [] as unknown[],
  getUserMock: vi.fn(),
}));

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => ({
    get: (name: string) => state.headersMap.get(name.toLowerCase()) ?? null,
  })),
  cookies: vi.fn(async () => ({
    getAll: () => state.cookiesList,
    set: (entry: unknown) => {
      state.cookieSetCalls.push(entry);
    },
  })),
}));

import { createServerSupabaseClient, extractBearerTokenFromHeader } from './server';

describe('extractBearerTokenFromHeader', () => {
  it('extracts valid Bearer tokens case-insensitively and rejects invalid headers', () => {
    expect(extractBearerTokenFromHeader('Bearer jwt.abc.def')).toBe('jwt.abc.def');
    expect(extractBearerTokenFromHeader('  bearer   jwt.xyz  ')).toBe('jwt.xyz');
    expect(extractBearerTokenFromHeader('Basic abc123')).toBeNull();
    expect(extractBearerTokenFromHeader('Bearer   ')).toBeNull();
    expect(extractBearerTokenFromHeader('')).toBeNull();
    expect(extractBearerTokenFromHeader(null)).toBeNull();
  });
});

describe('createServerSupabaseClient Authorization: Bearer fallback', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    state.headersMap.clear();
    state.cookiesList = [];
    state.cookieSetCalls = [];
    vi.clearAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('authenticates auth.getUser() and PostgREST RPCs via Bearer token without writing cookies', async () => {
    const jwt =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTQyIiwiZXhwIjo5OTk5OTk5OTk5fQ.sig';
    state.headersMap.set('authorization', `Bearer ${jwt}`);

    const observedRequests: Array<{ url: string; authHeader: string | null }> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const h = new Headers(init?.headers);
      observedRequests.push({ url, authHeader: h.get('authorization') });
      if (url.includes('/auth/v1/user')) {
        return new Response(
          JSON.stringify({
            id: 'user-42',
            email: 'student@r1.edu',
            email_confirmed_at: '2026-01-01T00:00:00Z',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('/rest/v1/rpc/get_my_roles')) {
        return new Response(JSON.stringify(['student']), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch;

    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase.auth.getUser();
    const rolesRes = await supabase.rpc('get_my_roles');

    expect(error).toBeNull();
    expect(data.user?.id).toBe('user-42');
    expect(rolesRes.data).toEqual(['student']);
    expect(observedRequests).toEqual([
      {
        url: expect.stringContaining('/auth/v1/user'),
        authHeader: `Bearer ${jwt}`,
      },
      {
        url: expect.stringContaining('/rest/v1/rpc/get_my_roles'),
        authHeader: `Bearer ${jwt}`,
      },
    ]);
    expect(state.cookieSetCalls).toHaveLength(0);
  });

  it('rejects forged or expired Bearer tokens via auth.getUser() without minting cookies', async () => {
    state.headersMap.set('authorization', 'Bearer expired.jwt.token');

    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ message: 'JWT expired', error_code: 'bad_jwt' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      }),
    ) as unknown as typeof fetch;

    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase.auth.getUser();

    expect(data.user).toBeNull();
    expect(error).toBeTruthy();
    expect(state.cookieSetCalls).toHaveLength(0);
  });
});

describe('middleware /api/* Authorization: Bearer verification', () => {
  beforeEach(() => {
    vi.resetModules();
    state.getUserMock.mockReset();
  });

  it('passes verified Bearer users through and enforces email confirmation without cookie sweeping', async () => {
    vi.doMock('@/lib/supabase/middleware', async (importOriginal) => {
      const actual = await importOriginal<typeof import('@/lib/supabase/middleware')>();
      return {
        ...actual,
        updateSession: async (request: NextRequest) => ({
          response: new (await import('next/server')).NextResponse(null, {
            headers: request.headers,
          }),
          supabase: {
            auth: {
              getUser: state.getUserMock,
            },
          },
          authVerdict: { revokedSession: false, observations: [] },
        }),
      };
    });

    const { middleware } = await import('@/middleware');

    state.getUserMock.mockResolvedValueOnce({
      data: { user: { id: 'u1', email_confirmed_at: '2026-01-01T00:00:00Z' } },
      error: null,
    });
    const okRes = await middleware(
      new NextRequest('http://localhost:3000/api/ai/chat', {
        method: 'POST',
        headers: { authorization: 'Bearer valid.jwt.tok' },
      }),
    );
    expect(state.getUserMock).toHaveBeenCalledWith('valid.jwt.tok');
    expect(okRes.status).toBe(200);

    state.getUserMock.mockResolvedValueOnce({
      data: { user: { id: 'u2', email_confirmed_at: null } },
      error: null,
    });
    const unverifiedRes = await middleware(
      new NextRequest('http://localhost:3000/api/ai/chat', {
        method: 'POST',
        headers: { authorization: 'Bearer unverified.jwt.tok' },
      }),
    );
    expect(unverifiedRes.status).toBe(403);
    expect(await unverifiedRes.json()).toEqual({ error: 'Email verification required' });
  });
});
