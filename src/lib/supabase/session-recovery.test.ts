import { describe, expect, it } from 'vitest';
import {
  classifyInvalidAuthSession,
  collectSupabaseAuthCookieNames,
  isInvalidAuthSession,
  isSupabaseAuthSessionCookieName,
} from '@/lib/supabase/session-recovery';

/**
 * Regression tests for invalid/orphaned Supabase session recovery.
 *
 * Ground truth for the message/status combinations:
 *   - observed live from GoTrue v2.197.0: garbage and forged-signature JWTs
 *     answer HTTP 403 + `error_code:"bad_jwt"` +
 *     "invalid JWT: unable to parse or verify signature, ..."
 *   - "User from sub claim in JWT does not exist" = JWT valid, user deleted.
 *   - auth-js maps these to AuthApiError { name, message, status, code }.
 */

const authApiError = (fields: {
  message: string;
  status?: number;
  code?: string;
}) => ({ name: 'AuthApiError', ...fields });

describe('classifyInvalidAuthSession — permanent rejections', () => {
  it('classifies a deleted user ("sub claim ... does not exist") as orphaned-user', () => {
    const error = authApiError({
      message: 'User from sub claim in JWT does not exist',
      status: 401,
    });
    expect(classifyInvalidAuthSession(error)).toBe('orphaned-user');
    expect(isInvalidAuthSession(error)).toBe(true);
  });

  it('classifies a garbage JWT (live GoTrue 403 bad_jwt shape) as invalid-token', () => {
    const error = authApiError({
      message:
        'invalid JWT: unable to parse or verify signature, token is malformed: token contains an invalid number of segments',
      status: 403,
      code: 'bad_jwt',
    });
    expect(classifyInvalidAuthSession(error)).toBe('invalid-token');
  });

  it('classifies a forged-signature JWT (live GoTrue 403 bad_jwt shape) as invalid-token', () => {
    const error = authApiError({
      message:
        'invalid JWT: unable to parse or verify signature, token signature is invalid: signature is invalid',
      status: 403,
      code: 'bad_jwt',
    });
    expect(classifyInvalidAuthSession(error)).toBe('invalid-token');
  });

  it('classifies message-only bad-JWT shapes (older GoTrue 401) as invalid-token', () => {
    const error = authApiError({
      message: 'invalid JWT: unable to parse or verify signature',
      status: 401,
    });
    expect(classifyInvalidAuthSession(error)).toBe('invalid-token');
  });

  it('classifies a revoked/terminated session ("session_id ... does not correspond to an active session") as invalid-token', () => {
    const error = authApiError({
      message:
        'Session from session_id claim in JWT does not correspond to an active session',
      status: 400,
    });
    expect(classifyInvalidAuthSession(error)).toBe('invalid-token');
  });

  // Live ground truth (GoTrue v2.197.0, measured 2026-10-20): a revoked
  // session answers POST /auth/v1/logout'd token on GET /auth/v1/user with
  // HTTP 403, error_code "session_not_found" and the message
  // "Session from session_id claim in JWT does not exist".
  it('classifies the live GoTrue v2.197 revoked-session shape ("session_id ... does not exist", session_not_found, 403) as invalid-token', () => {
    const error = authApiError({
      message: 'Session from session_id claim in JWT does not exist',
      status: 403,
      code: 'session_not_found',
    });
    expect(classifyInvalidAuthSession(error)).toBe('invalid-token');
    expect(isInvalidAuthSession(error)).toBe(true);
  });

  it('classifies "session_id ... does not exist" even when error_code is absent (message-only shape)', () => {
    const error = authApiError({
      message: 'Session from session_id claim in JWT does not exist',
      status: 403,
    });
    expect(classifyInvalidAuthSession(error)).toBe('invalid-token');
  });

  it('classifies the `session_not_found` code even if the message phrasing drifts again', () => {
    const error = authApiError({
      message: 'Session from session_id claim in JWT is no longer available',
      status: 403,
      code: 'session_not_found',
    });
    expect(classifyInvalidAuthSession(error)).toBe('invalid-token');
  });

  it('classifies an invalid refresh token as invalid-token', () => {
    const error = authApiError({
      message: 'Invalid Refresh Token: Session Not Found',
      status: 401,
    });
    expect(classifyInvalidAuthSession(error)).toBe('invalid-token');
  });
});

describe('classifyInvalidAuthSession — NOT invalid (transient / normal)', () => {
  it('does NOT clear on an expired JWT (browser client refreshes it itself)', () => {
    const error = authApiError({
      message: 'JWT expired at 2026-10-20T10:00:00.000Z',
      status: 401,
    });
    expect(classifyInvalidAuthSession(error)).toBeNull();
  });

  it('does NOT clear on transient network failures', () => {
    expect(
      classifyInvalidAuthSession({
        name: 'AuthRetryableFetchError',
        message: 'fetch failed',
        status: 0,
      })
    ).toBeNull();
    // Even if the name is lost, a plain "fetch failed" message is not fatal.
    expect(classifyInvalidAuthSession({ message: 'fetch failed' })).toBeNull();
  });

  it('does NOT clear on the anonymous state (missing session)', () => {
    expect(
      classifyInvalidAuthSession({
        name: 'AuthSessionMissingError',
        message: 'Auth session missing!',
        status: 400,
      })
    ).toBeNull();
  });

  it('does NOT clear on project misconfiguration (invalid api key)', () => {
    const error = authApiError({
      message: 'Invalid API key',
      status: 401,
    });
    expect(classifyInvalidAuthSession(error)).toBeNull();
  });

  it('does NOT clear on server-side outages', () => {
    expect(
      classifyInvalidAuthSession({
        name: 'AuthRetryableFetchError',
        message: 'upstream unavailable',
        status: 503,
      })
    ).toBeNull();
  });

  it('returns null for null/undefined/empty errors', () => {
    expect(classifyInvalidAuthSession(null)).toBeNull();
    expect(classifyInvalidAuthSession(undefined)).toBeNull();
    expect(classifyInvalidAuthSession({})).toBeNull();
    expect(classifyInvalidAuthSession('')).toBeNull();
  });
});

describe('Supabase auth cookie name matching', () => {
  it('matches the base session cookie for any project ref', () => {
    expect(isSupabaseAuthSessionCookieName('sb-pdioqpxvgiotuhkvbchj-auth-token')).toBe(true);
    expect(isSupabaseAuthSessionCookieName('sb-r1-auth-token')).toBe(true);
  });

  it('matches every chunk index', () => {
    expect(isSupabaseAuthSessionCookieName('sb-pdioqpxvgiotuhkvbchj-auth-token.0')).toBe(true);
    expect(isSupabaseAuthSessionCookieName('sb-pdioqpxvgiotuhkvbchj-auth-token.1')).toBe(true);
    expect(isSupabaseAuthSessionCookieName('sb-pdioqpxvgiotuhkvbchj-auth-token.12')).toBe(true);
  });

  it('matches PKCE verifier leftovers (fixed, per-flow, index, chunked)', () => {
    expect(isSupabaseAuthSessionCookieName(
      'sb-pdioqpxvgiotuhkvbchj-auth-token-code-verifier'
    )).toBe(true);
    expect(isSupabaseAuthSessionCookieName(
      'sb-pdioqpxvgiotuhkvbchj-auth-token-flow-aB3dEf9gH1-code-verifier'
    )).toBe(true);
    expect(isSupabaseAuthSessionCookieName(
      'sb-pdioqpxvgiotuhkvbchj-auth-token-flows-code-verifier'
    )).toBe(true);
    expect(isSupabaseAuthSessionCookieName(
      'sb-pdioqpxvgiotuhkvbchj-auth-token-code-verifier.0'
    )).toBe(true);
  });

  it('matches the companion user-storage cookie', () => {
    expect(isSupabaseAuthSessionCookieName('sb-pdioqpxvgiotuhkvbchj-auth-token-user')).toBe(true);
  });

  it('never touches unrelated cookies', () => {
    for (const name of [
      'theme',
      'cookie-consent',
      'sb-pdioqpxvgiotuhkvbchj-auth-tokens', // not an auth-js key
      'next-auth.session-token',
      'connect.sid',
      'sb-pdioqpxvgiotuhkvbchj-auth-provider',
    ]) {
      expect(isSupabaseAuthSessionCookieName(name)).toBe(false);
    }
  });
});

describe('collectSupabaseAuthCookieNames', () => {
  it('returns exactly the auth cookies, preserving order, including chunks + verifier', () => {
    const names = [
      'sb-pdioqpxvgiotuhkvbchj-auth-token',
      'theme',
      'sb-pdioqpxvgiotuhkvbchj-auth-token.0',
      'sb-pdioqpxvgiotuhkvbchj-auth-token.1',
      'other.session',
      'sb-pdioqpxvgiotuhkvbchj-auth-token-code-verifier',
    ];
    expect(collectSupabaseAuthCookieNames(names)).toEqual([
      'sb-pdioqpxvgiotuhkvbchj-auth-token',
      'sb-pdioqpxvgiotuhkvbchj-auth-token.0',
      'sb-pdioqpxvgiotuhkvbchj-auth-token.1',
      'sb-pdioqpxvgiotuhkvbchj-auth-token-code-verifier',
    ]);
  });

  it('returns an empty list when no auth cookies exist', () => {
    expect(collectSupabaseAuthCookieNames(['theme', 'consent'])).toEqual([]);
    expect(collectSupabaseAuthCookieNames([])).toEqual([]);
  });
});
