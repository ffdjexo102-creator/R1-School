/**
 * Invalid Supabase auth session classification + stale-cookie recovery set.
 *
 * WHY THIS EXISTS
 * ───────────────
 * A browser can keep holding a session cookie for a session that Supabase
 * Auth will never accept again, for example when the user account was
 * deleted in the Dashboard. Every request then repeats the same
 * round-trip failure:
 *
 *   AuthApiError: User from sub claim in JWT does not exist
 *
 * supabase-js removes the local session itself in some cases (expired /
 * missing session, refresh-token failures on the browser client), but the
 * server client used by middleware/route handlers (persistSession, no
 * auto-refresh) keeps re-sending the stale cookie verbatim, so the error
 * repeats for every page and API call until the cookie is cleared.
 *
 * This module answers two questions for the recovery path:
 *   1. Is this auth error a PERMANENT rejection of the presented token?
 *      Only then is clearing the cookie a safe, gate-preserving action
 *      (downgrade to anonymous — never an upgrade).
 *   2. Which cookies belong to the Supabase auth session (including the
 *      chunked parts and PKCE verifier leftovers) so they can be removed
 *      precisely, without touching unrelated cookies.
 *
 * Transient conditions are deliberately NOT classified as invalid:
 *   - AuthRetryableFetchError (status 0 / 'fetch failed') — network blip;
 *     clearing would log users out during a momentary outage.
 *   - 'JWT expired at ...' — the browser client refreshes the session on
 *     its own; clearing would kill a still-refreshable session.
 *   - AuthSessionMissingError — that is the normal anonymous state.
 *   - 'Invalid API key' — a configuration problem (wrong key/project), not
 *     a per-user cookie problem.
 *
 * Pure logic only (no next/server imports) so middleware, the browser
 * AuthContext and unit tests can all use it.
 */

export type InvalidAuthSessionReason = 'orphaned-user' | 'invalid-token';

interface AuthErrorLike {
  name?: string;
  message?: string;
  status?: number;
  code?: string | number;
}

/** Supabase Auth answers the /user endpoint with this exact sentence when
 * the JWT is cryptographically valid but the account behind the `sub`
 * claim no longer exists (deleted in the Dashboard / purged). */
const ORPHANED_USER_PATTERN = /user from sub claim in JWT does not exist/i;

/** Supabase Auth emits this when the JWT carries a `session_id` claim that
 * no longer maps to an active auth.sessions row (e.g. the user signed out
 * globally, or the session was revoked): the refreshable session is gone.
 * Two phrasings are known from live GoTrue v2.19x:
 *   "Session from session_id claim in JWT does not correspond to an active session"
 *   "Session from session_id claim in JWT does not exist"   (error_code: session_not_found)
 */
const DEAD_SESSION_PATTERN =
  /session[_ ]id claim in JWT (?:does not correspond to an active session|does not exist)/i;

/** Message fragments that mean the presented token can never verify in this
 * project: malformed, forged signature, or a refresh token that is invalid
 * or already rotated away. */
const INVALID_TOKEN_PATTERNS = [
  /invalid jwt/i,
  /unable to parse or verify signature/i,
  /token signature is invalid/i,
  /malformed jwt/i,
  /invalid refresh token/i,
  /refresh token not found/i,
];

function toAuthErrorLike(error: unknown): AuthErrorLike | null {
  if (!error || typeof error !== 'object') {
    if (typeof error === 'string' && error.trim()) return { message: error };
    return null;
  }
  const e = error as AuthErrorLike;
  if (!e.message && !e.code && !e.name && !e.status) return null;
  return e;
}

/**
 * Classify a Supabase auth error:
 *   'orphaned-user'  — JWT valid, user gone → stale cookie per user.
 *   'invalid-token'  — token rejected outright (forged/garbage/rotated
 *                      refresh) → stale cookie, still safe to clear.
 *   null             — transient/normal (network, expired-but-refreshable,
 *                      missing session, project misconfiguration) → leave
 *                      the session handling untouched.
 */
export function classifyInvalidAuthSession(error: unknown): InvalidAuthSessionReason | null {
  const e = toAuthErrorLike(error);
  if (!e) return null;
  // Never treat network-level fetch failures or the anonymous state as
  // invalid sessions — clearing cookies for those would log people out
  // whenever DNS hiccups or on every anonymous request.
  if (e.name === 'AuthRetryableFetchError') return null;
  if (e.name === 'AuthSessionMissingError') return null;

  const status = typeof e.status === 'number' ? e.status : undefined;
  const code = typeof e.code === 'string' ? e.code : undefined;
  const message = typeof e.message === 'string' ? e.message : '';

  if (ORPHANED_USER_PATTERN.test(message)) return 'orphaned-user';
  if (DEAD_SESSION_PATTERN.test(message)) return 'invalid-token';
  // GoTrue marks unparseable/never-verifiable JWTs with the `bad_jwt`
  // error code (observed: HTTP 403 + "invalid JWT: unable to parse or
  // verify signature, ..."). Expect it on any GoTrue 2.x v2.19x+.
  if (code === 'bad_jwt') return 'invalid-token';
  // GoTrue marks revoked/gone sessions with `session_not_found` (observed:
  // HTTP 403 + "Session from session_id claim in JWT does not exist").
  if (code === 'session_not_found') return 'invalid-token';

  if (status === 401 || status === 403) {
    if (INVALID_TOKEN_PATTERNS.some((p) => p.test(message))) return 'invalid-token';
  }
  return null;
}

/** True when the presented auth state was authoritatively rejected and the
 * session cookie is safe (and correct) to remove. */
export function isInvalidAuthSession(error: unknown): boolean {
  return classifyInvalidAuthSession(error) !== null;
}

/**
 * Matches every cookie name @supabase/ssr / auth-js may mint for the auth
 * session of any project ref:
 *   sb-<ref>-auth-token[.N]                  (session, optionally chunked)
 *   sb-<ref>-auth-token-code-verifier[.N]    (PKCE code verifier)
 *   sb-<ref>-auth-token-flow-<id>-code-verifier[.N]  (per-flow verifier)
 *   sb-<ref>-auth-token-flows-code-verifier  (pending flow index)
 *   sb-<ref>-auth-token-user                 (userStorage companion)
 */
const SUPABASE_AUTH_COOKIE_PATTERN =
  /^sb-.+-auth-token(?:(?:-code-verifier|-user)?\.\d+|-code-verifier|-flows-code-verifier|-flow-[A-Za-z0-9_-]+-code-verifier|-user)?$/;

/** True only for R1's own Supabase auth session cookies (never unrelated
 * cookies such as theme or consent cookies). */
export function isSupabaseAuthSessionCookieName(name: string): boolean {
  return typeof name === 'string' && SUPABASE_AUTH_COOKIE_PATTERN.test(name);
}

/**
 * From a list of cookie names, return the ones belonging to the Supabase
 * auth session (the base token, every chunk, and PKCE verifier leftovers).
 * Used to sweep stale session state precisely when auth answers that the
 * session can never verify again.
 */
export function collectSupabaseAuthCookieNames(names: readonly string[]): string[] {
  return names.filter((name) => isSupabaseAuthSessionCookieName(name));
}
