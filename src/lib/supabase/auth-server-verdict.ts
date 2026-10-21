/**
 * Authoritative auth-server verdict observation for the middleware.
 *
 * WHY THIS EXISTS
 * ───────────────
 * auth-js (supabase-js v2) normalizes certain auth-server rejections before
 * our code ever sees them. Measured against GoTrue v2.197.0 + auth-js 2.118
 * (dist/main/lib/fetch.js lines 82-86):
 *
 *   GoTrue error_code "session_not_found"
 *     ("Session from session_id claim in JWT does not exist",
 *      HTTP 403 — the JWT references a session row that no longer exists,
 *      i.e. the user signed out / session revoked / terminated)
 *   → is THROWN AS AuthSessionMissingError ("Auth session missing!")
 *   → and the client then removes the session itself
 *
 * That normalization is intentional (the client collapses it into the normal
 * anonymous state), but it makes recovery impossible from middleware when
 * relying on the error object alone: a REVOKED session presented in a stale
 * cookie looks exactly like an anonymous request, so the recovery sweep never
 * fires and the identical auth failure repeats on every navigation (the exact
 * reported runtime-error class).
 *
 * This module solves it WITHOUT bypassing auth-js: we wrap the client's fetch
 * and *observe* (clone) the auth-server response. The original response is
 * handed to auth-js untouched, so its self-healing behavior stays intact; we
 * merely record the authoritative verdict — "the auth server ITSELF rejected
 * the presented token with session_not_found" — for THIS REQUEST. The
 * middleware then treats that verdict as first-class recovery evidence,
 * exactly like classifyInvalidAuthSession(authError) does for error types
 * auth-js passes through unchanged.
 *
 * Only auth-server outcomes are recorded; PostgREST/Storage responses and
 * successful auth calls (2xx) are ignored. Nothing here trusts the cookie or
 * the client — the rejection decision still comes from the auth server; we
 * only stop a known-normalized rejection from becoming invisible.
 */

/** GoTrue error codes that prove the PRESENTED SESSION can never verify again
 * (revoked / globally signed out / terminated). These are also the codes
 * auth-js normalizes away, so observing them here is the only lossless view. */
export const REVOKED_SESSION_ERROR_CODES = ['session_not_found'] as const;

/** True when the GoTrue error_code denotes a permanently dead session. */
export function isRevokedSessionErrorCode(code: unknown): boolean {
  return (
    typeof code === 'string' &&
    (REVOKED_SESSION_ERROR_CODES as readonly string[]).includes(code)
  );
}

export interface AuthServerVerdict {
  /** The auth server rejected the presented token with a permanent,
   * session-level error during this request. */
  revokedSession: boolean;
  /** Status+path observations for the recovery log line (no token material). */
  observations: string[];
}

export interface AuthServerObserver {
  /** The per-request, auth-server verdict. */
  verdict: AuthServerVerdict;
  /** Drop-in fetch wrapper for createServerClient; passes everything through. */
  fetch: typeof globalThis.fetch;
}

/**
 * Build the per-request observer. `authServerUrl` is the Supabase project's
 * base URL (NEXT_PUBLIC_SUPABASE_URL); only responses under `…/auth/v1/` are
 * inspected.
 */
export function createAuthServerObserver(authServerUrl: string): AuthServerObserver {
  let authBase: URL;
  try {
    authBase = new URL('/auth/v1/', authServerUrl);
  } catch {
    // Misconfigured URL — behave exactly like the unwrapped fetch.
    return { verdict: { revokedSession: false, observations: [] }, fetch: globalThis.fetch };
  }
  const authPrefix = authBase.href;

  const observations: string[] = [];
  let revokedSession = false;

  const observe = async (response: Response, endpoint: URL): Promise<void> => {
    if (response.ok) return;
    observations.push(
      `${response.status} ${endpoint.pathname}${endpoint.search ? `?${endpoint.search.slice(0, 40)}` : ''}`
    );
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('json')) return;
    try {
      // Clone BEFORE auth-js consumes the body; the original passes through
      // to auth-js completely untouched.
      const body = (await response.clone().json().catch(() => null)) as {
        error_code?: unknown;
        code?: unknown;
      } | null;
      if (!body || typeof body !== 'object') return;
      const code =
        typeof body.error_code === 'string'
          ? body.error_code
          : typeof body.code === 'string'
            ? body.code
            : undefined;
      if (isRevokedSessionErrorCode(code)) {
        revokedSession = true;
      }
    } catch {
      // Observation is best-effort by design.
    }
  };

  const fetchWrapper: typeof globalThis.fetch = (async (
    input: Parameters<typeof globalThis.fetch>[0],
    init?: Parameters<typeof globalThis.fetch>[1]
  ) => {
    const response = await globalThis.fetch(input as any, init);
    try {
      const endpoint =
        typeof input === 'string'
          ? new URL(input)
          : input instanceof URL
            ? new URL(input.toString())
            : new URL((input as any).url);
      if (endpoint.href.startsWith(authPrefix)) {
        await observe(response, endpoint);
      }
    } catch {
      // Never let observation interfere with the auth client's request.
    }
    return response;
  }) as typeof globalThis.fetch;

  const verdict: Readonly<AuthServerVerdict> = {
    get revokedSession() {
      return revokedSession;
    },
    get observations() {
      return observations.slice(-8);
    },
  };

  return { verdict, fetch: fetchWrapper };
}
