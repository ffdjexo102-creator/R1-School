import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

/**
 * Regression tests for the middleware invalid-session recovery contract:
 *   - nonexistent users / revoked sessions / forged tokens (authoritatively
 *     rejected by the auth server) → stale auth cookies swept + visitor sent
 *     to sign-in (pages) or clean anonymous pass-through (APIs);
 *   - expired tokens → NOT swept (the browser client refreshes them itself);
 *   - valid authenticated sessions → untouched passthrough;
 *   - anonymous visitors → behaviour identical to before.
 *
 * updateSession is mocked so no real Supabase network call happens; the mock
 * replays the auth-server result the middleware would receive.
 */

const harness = vi.hoisted(() => ({
  getUser: vi.fn(),
  // Mutable per-test auth-server verdict (see auth-server-verdict.ts):
  // normally cleared/neutral; flip `revokedSession` for revoked-session tests.
  verdict: { revokedSession: false, observations: [] },
}));

vi.mock('@/lib/supabase/middleware', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/lib/supabase/middleware')>();
  return {
    ...actual, // keep the REAL recoverInvalidAuthSession / clearSupabaseAuthCookiesOnResponse
    updateSession: async (request: NextRequest) => ({
      response: NextResponse.next({ request: { headers: request.headers } }),
      supabase: {
        auth: {
          getUser: harness.getUser,
        },
      },
      authVerdict: harness.verdict,
    }),
  };
});

// Keep gating decisions deterministic: user is onboarded and AI-connected.
vi.mock('@/lib/r1/guard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/r1/guard')>();
  return {
    ...actual,
    resolveAiConnected: async () => true,
    resolveWelcomeCompleted: async () => true,
  };
});

import { middleware } from '@/middleware';

const REF = 'sb-testref-auth-token';

function request(path: string, cookies: string[] = []): NextRequest {
  const headers: Record<string, string> = { 'x-request-id': 'test-req-id' };
  if (cookies.length > 0) headers.cookie = cookies.join('; ');
  return new NextRequest(`http://localhost:3000${path}`, { headers });
}

const userDoesNotExistError = {
  name: 'AuthApiError',
  message: 'User from sub claim in JWT does not exist',
  status: 401,
};
const expiredTokenError = {
  name: 'AuthApiError',
  message: 'JWT expired at 2026-10-20T10:00:00.000Z',
  status: 401,
};
const sessionMissingError = {
  name: 'AuthSessionMissingError',
  message: 'Auth session missing!',
  status: 400,
};

const validUser = {
  id: '11111111-1111-1111-1111-111111111111',
  email: 'student@example.com',
  email_confirmed_at: '2026-01-01T00:00:00.000Z',
};

function deletionNames(response: NextResponse): string[] {
  return response.cookies
    .getAll()
    .filter((c) => c.maxAge === 0 || (c.expires && new Date(c.expires).getTime() <= 0))
    .map((c) => c.name);
}

describe('middleware invalid-session recovery', () => {
  beforeEach(() => {
    harness.getUser.mockReset();
    harness.verdict.revokedSession = false;
  });

  describe('orphaned user (account deleted while a session cookie exists)', () => {
    it('redirects a gated page visit to sign-in and sweeps every auth cookie', async () => {
      harness.getUser.mockResolvedValue({ data: { user: null }, error: userDoesNotExistError });
      const res = await middleware(request('/community', [`${REF}=stalejwt`, `${REF}.0=part0`, `${REF}.1=part1`, 'theme=dark']));

      expect(res.status).toBe(307);
      expect(res.headers.get('location')).toBe('http://localhost:3000/auth/login?next=%2Fcommunity');
      const deletions = deletionNames(res);
      expect(deletions.sort()).toEqual([REF, `${REF}.0`, `${REF}.1`].sort());
      expect(deletions).not.toContain('theme');
      expect(res.headers.get('x-request-id')).toBe('test-req-id');
    });

    it('preserves the requested URL for sign-in on protected routes', async () => {
      harness.getUser.mockResolvedValue({ data: { user: null }, error: userDoesNotExistError });
      const res = await middleware(request('/admin', [`${REF}=stalejwt`]));
      expect(res.headers.get('location')).toBe('http://localhost:3000/auth/login?next=%2Fadmin');
      expect(deletionNames(res)).toEqual([REF]);
    });

    it('API requests keep their normal anonymous flow with a clean sweept cookie', async () => {
      harness.getUser.mockResolvedValue({ data: { user: null }, error: userDoesNotExistError });
      const res = await middleware(request('/api/r1/me', [`${REF}=stalejwt`]));

      expect(res.status).not.toBeGreaterThanOrEqual(300); // plain passthrough, NOT a 3xx redirect
      expect(res.headers.get('location')).toBeNull();
      expect(deletionNames(res)).toEqual([REF]);
      expect(res.headers.get('x-request-id')).toBe('test-req-id');
    });
  });

  describe('expired token (still refreshable by the browser client)', () => {
    it('is NOT swept and NOT classified invalid on a gated page', async () => {
      harness.getUser.mockResolvedValue({ data: { user: null }, error: expiredTokenError });
      const res = await middleware(request('/community', [`${REF}=stalejwt`]));

      expect(res.headers.get('location')).toBeNull();
      expect(deletionNames(res)).toEqual([]);
    });
  });

  describe('unparseable session cookie (AuthSessionMissingError WITH a cookie present)', () => {
    // getUser() answers AuthSessionMissingError only when the presented
    // cookie parsed to NO session at all (auth-js __loadSession, no network).
    // The cookie can never verify → deterministic sweep, in both branches.

    it('sweeps a gated page render WITHOUT redirecting (page flow identical to anonymous)', async () => {
      harness.getUser.mockResolvedValue({ data: { user: null }, error: sessionMissingError });
      const res = await middleware(
        request('/community', [`${REF}=not.a.jwt`, `${REF}.0=part0`, 'theme=dark'])
      );

      expect(res.status).toBe(200);
      expect(res.headers.get('location')).toBeNull();
      const deletions = deletionNames(res);
      expect(deletions.sort()).toEqual([REF, `${REF}.0`].sort());
      expect(deletions).not.toContain('theme');
      expect(res.headers.get('x-request-id')).toBe('test-req-id');
    });

    it('sweeps on the API branch while keeping the 401 contract path intact', async () => {
      harness.getUser.mockResolvedValue({ data: { user: null }, error: sessionMissingError });
      const res = await middleware(request('/api/r1/me', [`${REF}=not.a.jwt`]));

      expect(res.status).not.toBeGreaterThanOrEqual(300); // clean anonymous passthrough
      expect(res.headers.get('location')).toBeNull();
      expect(deletionNames(res)).toEqual([REF]);
      expect(res.headers.get('x-request-id')).toBe('test-req-id');
    });

    it('sweeps on the protected-route sign-in redirect too', async () => {
      harness.getUser.mockResolvedValue({ data: { user: null }, error: sessionMissingError });
      const res = await middleware(request('/admin', [`${REF}=not.a.jwt`]));

      expect(res.headers.get('location')).toBe('http://localhost:3000/auth/login?next=%2Fadmin');
      expect(deletionNames(res)).toEqual([REF]);
    });

    it('sweeps on the landing page without changing the render outcome', async () => {
      harness.getUser.mockResolvedValue({ data: { user: null }, error: sessionMissingError });
      const res = await middleware(request('/', [`${REF}=not.a.jwt`]));

      expect(res.status).toBe(200);
      expect(res.headers.get('location')).toBeNull();
      expect(deletionNames(res)).toEqual([REF]);
    });

    it('NEVER sweeps when the network failed transiently (valid session must survive blips)', async () => {
      harness.getUser.mockResolvedValue({
        data: { user: null },
        error: { name: 'AuthRetryableFetchError', message: 'fetch failed', status: 0 },
      });
      const res = await middleware(request('/community', [`${REF}=freshjwt`]));

      expect(res.headers.get('location')).toBeNull();
      expect(deletionNames(res)).toEqual([]);
    });
  });

  describe('revoked session observed via the auth-server verdict (the normalized case)', () => {
    // auth-js translates GoTrue session_not_found into AuthSessionMissingError
    // and self-removes the session — only the verdict observer can prove this
    // was a REAL revoked session (not the clean anonymous state).
    it('redirects a gated page visit to sign-in and sweeps every auth cookie', async () => {
      harness.verdict.revokedSession = true;
      harness.getUser.mockResolvedValue({
        data: { user: null },
        error: { name: 'AuthSessionMissingError', message: 'Auth session missing!', status: 400 },
      });
      const res = await middleware(request('/community', [`${REF}=revokedjwt`, `${REF}.0=part0`]));

      expect(res.status).toBe(307);
      expect(res.headers.get('location')).toBe('http://localhost:3000/auth/login?next=%2Fcommunity');
      expect(deletionNames(res).sort()).toEqual([REF, `${REF}.0`].sort());
      expect(res.headers.get('x-request-id')).toBe('test-req-id');
    });
  });

  describe('anonymous visitor (no session cookie)', () => {
    it('stays untouched on gated pages', async () => {
      harness.getUser.mockResolvedValue({ data: { user: null }, error: sessionMissingError });
      const res = await middleware(request('/community'));

      expect(res.headers.get('location')).toBeNull();
      expect(deletionNames(res)).toEqual([]);
    });
  });

  describe('valid authenticated session', () => {
    it('passes through without redirects or cookie churn on gated pages', async () => {
      harness.getUser.mockResolvedValue({ data: { user: validUser }, error: null });
      const res = await middleware(request('/community', [`${REF}=freshjwt`]));

      expect(res.headers.get('location')).toBeNull();
      expect(deletionNames(res)).toEqual([]);
      expect(res.headers.get('x-request-id')).toBe('test-req-id');
    });

    it('passes through the email-verification gate for verified users (API branch)', async () => {
      harness.getUser.mockResolvedValue({ data: { user: validUser }, error: null });
      const res = await middleware(request('/api/r1/me', [`${REF}=freshjwt`]));

      expect(res.status).toBe(200);
      expect(deletionNames(res)).toEqual([]);
    });

    it('still enforces the email-verification requirement (API branch)', async () => {
      harness.getUser.mockResolvedValue({
        data: { user: { ...validUser, email_confirmed_at: null } },
        error: null,
      });
      const res = await middleware(request('/api/r1/me', [`${REF}=freshjwt`]));

      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'Email verification required' });
    });
  });
});
