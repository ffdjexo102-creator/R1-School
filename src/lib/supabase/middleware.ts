import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { collectSupabaseAuthCookieNames } from '@/lib/supabase/session-recovery';
import { createAuthServerObserver, type AuthServerVerdict } from '@/lib/supabase/auth-server-verdict';

// Mirror of the hardened flags in server.ts — cookies minted inside the
// middleware path get the same protection (httpOnly, sameSite=lax, secure).
const HARDENED_COOKIE_OPTIONS: CookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
};

// The Supabase auth session cookie (sb-<ref>-auth-token, incl. chunk suffixes)
// must stay readable by JavaScript: @supabase/ssr's createBrowserClient reads
// and writes the session exclusively through document.cookie, which cannot see
// httpOnly cookies. An httpOnly session cookie makes every browser-side
// Supabase call lose its Authorization header — PostgREST then treats the
// request as the anon role and answers 401.
// All other cookies keep the hardened flags.
function isSessionCookie(name: string): boolean {
  return /^sb-.+-auth-token(\.\d+)?$/.test(name);
}

function cookieOptions(name: string, options: CookieOptions): CookieOptions {
  return isSessionCookie(name)
    ? { ...options, ...HARDENED_COOKIE_OPTIONS, httpOnly: false }
    : { ...options, ...HARDENED_COOKIE_OPTIONS };
}

export async function updateSession(request: NextRequest): Promise<{
  response: NextResponse;
  supabase: SupabaseClient;
  /** Authoritative per-request auth-server observations (see
   * auth-server-verdict.ts): makes auth-js-normalized rejections (revoked
   * sessions, "session_not_found") visible to the middleware's recovery. */
  authVerdict: AuthServerVerdict;
}> {
  // Rejections of the KIND auth-js intentionally swallows (e.g. the GoTrue
  // "session_not_found" → AuthSessionMissingError translation) are still
  // observable on the raw auth-server response — see auth-server-verdict.ts.
  const authBaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://pdioqpxvgiotuhkvbchj.supabase.co';
  const { verdict: authVerdict, fetch: observedFetch } = createAuthServerObserver(authBaseUrl);

  const response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://pdioqpxvgiotuhkvbchj.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_Hx0b5j1N-F00qM9LdiLmIA_jWnSXuhj',
    {
      global: {
        fetch: observedFetch as any,
      },
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          // options (ssr defaults) spread FIRST so the hardened flags always win
          request.cookies.set({ name, value, ...cookieOptions(name, options) });
          response.cookies.set({ name, value, ...cookieOptions(name, options) });
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({ name, value: '', ...cookieOptions(name, options) });
          response.cookies.set({ name, value: '', ...cookieOptions(name, options) });
        },
      },
    }
  );

  // No unconditional getSession() here — auth decisions in middleware.ts
  // use getUser(), which verifies the JWT with the auth server instead of
  // trusting the (spoofable) contents of the session cookie.
  return { response, supabase, authVerdict };
}

/**
 * Recovery for an orphaned/invalid Supabase session (e.g. the user account
 * was deleted while the browser still presented a session cookie, or the
 * session was revoked: "User from sub claim in JWT does not exist").
 *
 * supabase-js / auth-js keeps the cookie state but the auth server has
 * already refused the token — for revoked sessions auth-js even normalizes
 * the rejection AWAY (session_not_found → AuthSessionMissingError + internal
 * removal, see auth-server-verdict.ts). This helper removes ALL of R1's
 * Supabase auth cookies for the CURRENT request:
 *   - request side: `request.cookies.delete` rewrites the Cookie header so
 *     the downstream handler resolves as truly anonymous (its own auth check
 *     stays authoritative — it just stops seeing a cookie that Supabase
 *     already refused).
 *   - response side: Max-Age=0 Set-Cookie entries tell the browser to delete
 *     every stale chunk and verifier leftover.
 *
 * The callers decide what anonymous means for the route (redirect to sign-in
 * on pages, fall through to the handler's own auth error on APIs).
 * Authorization is never bypassed: a cleared cookie can only DOWNGRADE the
 * caller to anonymous.
 *
 * Returns the response that downstream should use. When request headers were
 * mutated, the response is rebuilt so propagation matches `updateSession`'s
 * contract, and any Set-Cookie already minted by `updateSession` is carried
 * over.
 */
export function recoverInvalidAuthSession(
  request: NextRequest,
  response: NextResponse
): { response: NextResponse; clearedCookieNames: string[] } {
  const clearedCookieNames = collectSupabaseAuthCookieNames(
    request.cookies.getAll().map((c) => c.name)
  );
  if (clearedCookieNames.length === 0) {
    return { response, clearedCookieNames };
  }

  // Request side: remove the stale names from the live NextRequest. Next's
  // RequestCookies keeps the underlying `Cookie` header in sync, which is
  // what `NextResponse.next({ request: { headers } })` propagates downstream.
  for (const name of clearedCookieNames) {
    request.cookies.delete(name);
  }

  // Rebuild the downstream response from the now-cleaned request headers so
  // the handler cannot "resurrect" the stale session in this request, while
  // still preserving any response context that updateSession already attached.
  const rebuilt = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });
  for (const name of clearedCookieNames) {
    rebuilt.cookies.set({ name, value: '', path: '/', maxAge: 0 });
  }
  // Carry over anything updateSession already emitted (session refreshes and
  // similar) so the rebuilt response is a superset of the original.
  try {
    const prior = response.headers.getSetCookie();
    for (const cookie of prior) {
      rebuilt.headers.append('set-cookie', cookie);
    }
  } catch {
    // getSetCookie unavailable — acceptable: session writes cannot coexist
    // with an authoritatively-invalid session, so nothing critical is lost.
  }
  return { response: rebuilt, clearedCookieNames };
}

/** Tell the BROWSER to delete the given stale auth cookies on an existing
 * response (e.g. before returning a redirect). Non-auth cookie names are
 * filtered out — only Supabase session cookies are ever cleared. */
export function clearSupabaseAuthCookiesOnResponse(
  response: NextResponse,
  names: readonly string[]
): void {
  for (const name of collectSupabaseAuthCookieNames(names)) {
    response.cookies.set({ name, value: '', path: '/', maxAge: 0 });
  }
}
