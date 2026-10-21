import { describe, expect, it } from 'vitest';
import {
  createAuthServerObserver,
  isRevokedSessionErrorCode,
  REVOKED_SESSION_ERROR_CODES,
} from '@/lib/supabase/auth-server-verdict';

const AUTH_URL = 'https://pdioqpxvgiotuhkvbchj.supabase.co';

function jsonResponse(status: number, body: unknown, contentType = 'application/json'): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': contentType } });
}

describe('isRevokedSessionErrorCode', () => {
  it('matches exactly the codes that mean the session is permanently dead', () => {
    for (const code of REVOKED_SESSION_ERROR_CODES) {
      expect(isRevokedSessionErrorCode(code)).toBe(true);
    }
    expect(isRevokedSessionErrorCode('bad_jwt')).toBe(false);
    expect(isRevokedSessionErrorCode('user_not_found')).toBe(false);
    expect(isRevokedSessionErrorCode(undefined)).toBe(false);
    expect(isRevokedSessionErrorCode(403)).toBe(false);
  });
});

describe('createAuthServerObserver — verdict recording via observed fetch', () => {
  it('records a revoked-session verdict for a GoTrue session_not_found response', async () => {
    const { verdict, fetch } = createAuthServerObserver(AUTH_URL);
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      jsonResponse(403, {
        code: 403,
        error_code: 'session_not_found',
        msg: 'Session from session_id claim in JWT does not exist',
      })) as typeof globalThis.fetch;
    try {
      // The wrapper only forwards/observes; it does not construct responses.
      const response = await (fetch as any)(`${AUTH_URL}/auth/v1/user`, {
        headers: { apikey: 'x' },
        method: 'GET',
      });

      expect(response.status).toBe(403);
      expect(verdict.revokedSession).toBe(true);
      expect(verdict.observations.join('\n')).toContain('/auth/v1/user');
      expect(await response.json()).toEqual(
        expect.objectContaining({ error_code: 'session_not_found' })
      );
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it('does NOT flag revoked for other auth rejections (bad_jwt, user_not_found)', async () => {
    const realFetch = globalThis.fetch;

    globalThis.fetch = (async () =>
      jsonResponse(403, { code: 403, error_code: 'bad_jwt', msg: 'invalid JWT: ...' })) as typeof globalThis.fetch;
    try {
      const badJwt = createAuthServerObserver(AUTH_URL);
      await (badJwt.fetch as any)(`${AUTH_URL}/auth/v1/user`, { method: 'GET' });
      expect(badJwt.verdict.revokedSession).toBe(false);
    } finally {
      globalThis.fetch = realFetch;
    }

    globalThis.fetch = (async () =>
      jsonResponse(401, {
        error_code: 'user_not_found',
        msg: 'User from sub claim in JWT does not exist',
      })) as typeof globalThis.fetch;
    try {
      const orphanedUser = createAuthServerObserver(AUTH_URL);
      await (orphanedUser.fetch as any)(`${AUTH_URL}/auth/v1/user`, { method: 'GET' });
      expect(orphanedUser.verdict.revokedSession).toBe(false);
      // The un-normalized rejections (bad_jwt / user_not_found) ARE visible on
      // the wire — those are recorded as plain observations for the log line,
      // while semantic classification stays with classifyInvalidAuthSession.
      expect(orphanedUser.verdict.observations.some((o) => o.startsWith('401 '))).toBe(true);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it('passes successful auth responses through untouched and stays silent', async () => {
    const payload = { id: 'u-1', aud: 'authenticated', role: 'authenticated' };
    const original = jsonResponse(200, payload);
    const { fetch } = createAuthServerObserver(AUTH_URL);

    // The wrapper delegates to globalThis.fetch — swap it briefly.
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => original) as typeof globalThis.fetch;
    try {
      const response = await (fetch as any)(`${AUTH_URL}/auth/v1/user`, { method: 'GET' });
      expect(await response.json()).toEqual(payload);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it('ignores non-auth-endpoint responses (PostgREST / Storage)', async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      jsonResponse(400, { error: 'row-level security violation' })) as typeof globalThis.fetch;
    try {
      const { verdict, fetch } = createAuthServerObserver(AUTH_URL);
      const response = await (fetch as any)(`${AUTH_URL}/rest/v1/profiles?select=*`, {
        method: 'GET',
      });
      expect(response.status).toBe(400);
      expect(verdict.revokedSession).toBe(false);
      expect(verdict.observations).toEqual([]);
      // Body remains readable for the actual consumer.
      const body = await response.json();
      expect(body.error).toBe('row-level security violation');
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it('falls back to the untouched fetch for a malformed auth URL', () => {
    const observer = createAuthServerObserver('not a url');
    expect(observer.verdict.revokedSession).toBe(false);
    expect(observer.fetch).toBe(globalThis.fetch);
  });
});
