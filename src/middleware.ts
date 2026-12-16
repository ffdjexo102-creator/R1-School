import { NextResponse, type NextRequest } from 'next/server';
import { updateSession, recoverInvalidAuthSession, clearSupabaseAuthCookiesOnResponse } from '@/lib/supabase/middleware';
import {
  classifyInvalidAuthSession,
  isSupabaseAuthSessionCookieName,
} from '@/lib/supabase/session-recovery';
import {
  isWelcomeGatedPath,
  isWelcomeExperiencePath,
  resolveWelcomeCompleted,
  resolveAiConnected,
} from '@/lib/r1/guard';
import { isBetaPath, canAccessBetaForPath } from '@/lib/beta/beta-access';
import { isAnonymousPresentationPath } from '@/lib/presentations/public-route';

// Role-protected route prefixes — Phase 1 RBAC.
// /teacher/*  → requires teacher (admins implicitly pass)
// /admin/*    → requires admin
const PROTECTED_ROUTES: { prefix: string; allowed: string[] }[] = [
  { prefix: '/admin', allowed: ['admin', 'super_admin'] },
  { prefix: '/teacher', allowed: ['teacher', 'admin', 'super_admin'] },
];

function newRequestId(): string {
  try {
    return (globalThis as any).crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
}

export async function middleware(request: NextRequest) {
  const requestId = request.headers.get('x-request-id') || newRequestId();
  // Normalize bind host (0.0.0.0 / ::) to public origin (localhost) — never expose 0.0.0.0 to browser
  const rawHost = request.headers.get('host') || '';
  if (rawHost.startsWith('0.0.0.0') || rawHost.startsWith('[::') || rawHost === '::' || rawHost.startsWith('::')) {
    const url = request.nextUrl.clone();
    url.hostname = 'localhost';
    const redirect = NextResponse.redirect(url);
    redirect.headers.set('X-Request-Id', requestId);
    return redirect;
  }
  // API routes are not in the page-gating flow, but authenticated-but-unverified
  // users must not be able to invoke protected server operations. Anonymous
  // requests are left to the route handler's own authorization logic.
  if (request.nextUrl.pathname.startsWith('/api/')) {
    const { response: apiResponse, supabase: apiSupabase, authVerdict } = await updateSession(request);
    const bearerMatch = /^Bearer\s+(\S+)$/i.exec(
      (request.headers.get('authorization') || '').trim(),
    );
    const bearerToken = bearerMatch?.[1] || null;

    if (bearerToken) {
      try {
        const { data, error } = await apiSupabase.auth.getUser(bearerToken);
        if (!error && data?.user && !data.user.email_confirmed_at) {
          const unverified = NextResponse.json(
            { error: 'Email verification required' },
            { status: 403 }
          );
          unverified.headers.set('X-Request-Id', requestId);
          return unverified;
        }
      } catch {
        // Transient/auth error — let the downstream route handler's requireAuth() handle it cleanly.
      }
      apiResponse.headers.set('X-Request-Id', requestId);
      return apiResponse;
    }

    const hasSessionCookie = request.cookies
      .getAll()
      .some((c) => isSupabaseAuthSessionCookieName(c.name));
    if (hasSessionCookie) {
      let authError: unknown = null;
      try {
        const { data, error } = await apiSupabase.auth.getUser();
        if (error) {
          authError = error;
        } else if (data?.user && !data.user.email_confirmed_at) {
          const unverified = NextResponse.json(
            { error: 'Email verification required' },
            { status: 403 }
          );
          unverified.headers.set('X-Request-Id', requestId);
          return unverified;
        }
      } catch (e) {
        authError = e;
      }
      // Transient network failures stay fail-open (the handler re-checks).
      // ORPHANED/INVALID sessions are swept immediately so the stale cookie
      // stops being re-sent on every request; the API call keeps its normal
      // anonymous path — the handler's own getUser() then reports a clean
      // missing session and answers with its regular 401 contract.
      //
      // authVerdict.revokedSession covers the rejections auth-js normalizes
      // away (session_not_found → AuthSessionMissingError): the auth server
      // ITSELF refused the presented token, which is authoritative evidence
      // that the cookie can never verify again.
      if (
        authError &&
        (classifyInvalidAuthSession(authError) || authVerdict.revokedSession)
      ) {
        const { response: recovered } = recoverInvalidAuthSession(request, apiResponse);
        console.warn(
          `[middleware] invalid Supabase auth session rejected by the auth server (api=${request.nextUrl.pathname}) — stale auth cookies cleared, request now anonymous`
        );
        recovered.headers.set('X-Request-Id', requestId);
        return recovered;
      }
      // A session cookie was PRESENTED but produced no parseable session at
      // all (getUser() → AuthSessionMissingError happens ONLY when the local
      // storage had no session, measured in auth-js __loadSession: the
      // presented cookie is garbage/unparseable, never a real session). Same
      // policy as the authoritative rejections above: sweep it so it stops
      // being replayed on every request. The route handler still runs —
      // as truly anonymous, answering its own normal 401 contract.
      if (
        authError &&
        (authError as { name?: string })?.name === 'AuthSessionMissingError'
      ) {
        const { response: recovered } = recoverInvalidAuthSession(request, apiResponse);
        console.warn(
          `[middleware] session cookie present but unparseable (api=${request.nextUrl.pathname}) — stale auth cookies cleared, request now anonymous`
        );
        recovered.headers.set('X-Request-Id', requestId);
        return recovered;
      }
    }
    apiResponse.headers.set('X-Request-Id', requestId);
    return apiResponse;
  }

  const { response, supabase, authVerdict } = await updateSession(request);
  response.headers.set('X-Request-Id', requestId);
  const { pathname } = request.nextUrl;

  const gatedByWelcome = isWelcomeGatedPath(pathname);
  const onWelcomePage = isWelcomeExperiencePath(pathname);
  const protectedRoute = PROTECTED_ROUTES.find((r) => pathname.startsWith(r.prefix));
  // Beta features — registered centrally in src/lib/beta/beta-access.ts.
  const betaRoute = isBetaPath(pathname);

  // Nothing to enforce for this path — short-circuit before any auth call.
  const isLanding = pathname === '/';
  // A public presentation share link is a capability URL: it is served to
  // anonymous visitors and must never be auth-gated, welcome-gated or
  // beta-gated. Exempted explicitly so no future change to the gated
  // prefixes can lock a shared deck behind a sign-in page.
  if (isAnonymousPresentationPath(pathname)) {
    return response;
  }
  if (!gatedByWelcome && !onWelcomePage && !protectedRoute && !betaRoute && !isLanding) {
    return response;
  }

  // ── Auth decision ──────────────────────────────────────────────────────
  // getUser() verifies the access token with the auth server instead of
  // trusting the (spoofable) contents of the session cookie. Called at most
  // once per request; results are cached by supabase-js.
  // Transient network/DNS failures (AuthRetryableFetchError status 0) are
  // treated as "no verified user" without spamming the log — the request is
  // then handled as unauthenticated (safe default: protected routes redirect
  // to login, gated routes are decided as null). AuthSessionMissingError is
  // the expected anonymous state and is also silent.
  let user: import('@supabase/supabase-js').User | null = null;
  let authError: unknown = null;
  try {
    const result = await supabase.auth.getUser();
    if (result.error) {
      const err: any = result.error;
      authError = err;
      // Two distinct, both-authoritative rejection paths:
      //   1. classifyInvalidAuthSession(err) — the error object survived
      //      auth-js unchanged (orphaned user / forged JWT / bad_jwt …).
      //   2. authVerdict.revokedSession — the auth server answered
      //      session_not_found for the presented token (revoked / signed out
      //      globally / terminated); auth-js intentionally normalizes this
      //      into AuthSessionMissingError, so only the observed raw response
      //      proves it. Observation, not invention (see auth-server-verdict.ts).
      if (classifyInvalidAuthSession(err) || (hasSessionCookie(request) && authVerdict.revokedSession)) {
        // Authoritative rejection (deleted user / revoked session / forged
        // or garbage token): sweep the stale auth cookies and send the
        // visitor to sign in. Without this, the same orphaned cookie repeats
        // the identical auth failure on every navigation. Authorization is
        // preserved — the redirected user is anonymous, never elevated.
        const loginUrl = new URL('/auth/login', request.url);
        loginUrl.searchParams.set('next', pathname);
        const r = NextResponse.redirect(loginUrl);
        clearSupabaseAuthCookiesOnResponse(r, request.cookies.getAll().map((c) => c.name));
        r.headers.set('X-Request-Id', requestId);
        console.warn(
          `[middleware] invalid Supabase auth session (page=${pathname}) — stale auth cookies cleared, redirecting to sign-in`
        );
        return r;
      }
      const isRetryable = err?.status === 0 && err?.name === 'AuthRetryableFetchError';
      const isSessionMissing = err?.name === 'AuthSessionMissingError';
      if (!isRetryable && !isSessionMissing) {
        console.warn('[middleware] auth.getUser', err?.message || err);
      } else if (isRetryable) {
        console.warn('[middleware] Supabase Auth endpoint temporarily unreachable (DNS/network) — treating as unauthenticated');
      }
      user = null;
    } else {
      user = result.data.user;
    }
  } catch (e: any) {
    const isRetryable = e?.status === 0 && e?.name === 'AuthRetryableFetchError';
    if (!isRetryable) console.warn('[middleware] auth.getUser threw', e?.message || e);
    else console.warn('[middleware] Supabase Auth endpoint temporarily unreachable (threw) — treating as unauthenticated');
    authError = e;
    user = null;
  }

  // ── Unparseable-cookie sweep ───────────────────────────────────────────
  // A session cookie was PRESENTED yet produced NO parseable session:
  // getUser() answers AuthSessionMissingError only when its local storage
  // held no session (checked in auth-js __loadSession — no network in this
  // state), so the presented cookie can never verify and is being replayed
  // on every navigation. Same hygiene as the revoked-session sweep: stop
  // re-sending stale state. The page flow itself is untouched — requests
  // continue exactly as an anonymous visitor's would (welcome-gated pages
  // still hand the sign-in redirect to the client-side gate), and transient
  // network failures never hit this path (their errors have a different
  // name), so a valid session is never swept here.
  const unparseableCookie =
    user === null &&
    hasSessionCookie(request) &&
    (authError as { name?: string } | null)?.name === 'AuthSessionMissingError';
  const sweepUnparseable = (target: NextResponse) => {
    clearSupabaseAuthCookiesOnResponse(
      target,
      request.cookies.getAll().map((c) => c.name)
    );
    console.warn(
      `[middleware] session cookie present but unparseable (page=${pathname}) — stale auth cookies cleared`
    );
  };

  // ── Mandatory Connect-AI + R1 Welcome gates ────────────────────────────
  // Authoritative, server-side: every request to a normal application route
  // first checks the authenticated user's persistent AI connection state
  // (user_ai_keys via SECURITY DEFINER RPC), THEN the R1 Welcome completion
  // (profiles.r1_onboarded) BEFORE the page renders. A user who has not
  // connected their AI is sent to /connect-ai; an un-completed user is sent
  // straight to the Welcome Experience — typing URLs, refreshing, opening new
  // tabs or logging back in cannot bypass either. /connect-ai, /welcome and
  // /auth are not gated, so there is no redirect loop.
  //
  // The reverse gate: a COMPLETED user who somehow lands on /welcome (typed
  // URL, bookmark, stale card link) is sent back to the application — the
  // Welcome Experience cannot be re-entered once r1_onboarded is true.
function copySetCookies(from: NextResponse, to: NextResponse): void {
  try {
    for (const cookie of from.headers.getSetCookie()) {
      to.headers.append('set-cookie', cookie);
    }
  } catch {
    // getSetCookie unavailable in non-standard runtimes
  }
}

  const emailVerified = !!user && !!user.email_confirmed_at;
  if (user && !emailVerified) {
    if (isLanding || gatedByWelcome || onWelcomePage || protectedRoute || betaRoute) {
      const r = NextResponse.redirect(new URL('/auth/verify-email', request.url));
      copySetCookies(response, r);
      r.headers.set('X-Request-Id', requestId);
      return r;
    }
  }

  if (isLanding && user && emailVerified) {
    const r = NextResponse.redirect(new URL('/community', request.url));
    copySetCookies(response, r);
    r.headers.set('X-Request-Id', requestId);
    return r;
  }

  if (gatedByWelcome && user) {
    const aiConnected = await resolveAiConnected(user.id, supabase);
    if (aiConnected === false) {
      const r = NextResponse.redirect(new URL('/connect-ai', request.url));
      copySetCookies(response, r);
      r.headers.set('X-Request-Id', requestId);
      return r;
    }

    const completed = await resolveWelcomeCompleted(user.id, supabase);
    if (completed === false) {
      // Remember where the learner was headed so the Welcome Experience can
      // hand them back to it when they finish, instead of always dumping
      // them on the dashboard.
      const welcomeUrl = new URL('/welcome', request.url);
      if (pathname && pathname !== '/welcome' && !welcomeUrl.searchParams.has('next')) {
        welcomeUrl.searchParams.set('next', pathname + (request.nextUrl.search || ''));
      }
      const r = NextResponse.redirect(welcomeUrl);
      copySetCookies(response, r);
      r.headers.set('X-Request-Id', requestId);
      return r;
    }
  } else if (onWelcomePage && user) {
    const completed = await resolveWelcomeCompleted(user.id, supabase);
    if (completed === true) {
      const r = NextResponse.redirect(new URL('/community', request.url));
      copySetCookies(response, r);
      r.headers.set('X-Request-Id', requestId);
      return r;
    }
    // Welcome requires a validated Gemini key: no key → connect-ai first
    // so the assessment can be AI-generated after validation.
    const aiConnected = await resolveAiConnected(user.id, supabase);
    if (aiConnected === false) {
      const r = NextResponse.redirect(new URL('/connect-ai', request.url));
      copySetCookies(response, r);
      r.headers.set('X-Request-Id', requestId);
      return r;
    }
  }

  if (protectedRoute || betaRoute) {
    // No verified user → send to login (returning URL preserved)
    if (!user) {
      const loginUrl = new URL('/auth/login', request.url);
      loginUrl.searchParams.set('next', pathname);
      const r = NextResponse.redirect(loginUrl);
      copySetCookies(response, r);
      // Same hygiene as the bottom fall-through below: a presented-but-
      // unparseable cookie stops being replayed on every navigation.
      if (unparseableCookie) sweepUnparseable(r);
      r.headers.set('X-Request-Id', requestId);
      return r;
    }

    // Resolve TRUSTED roles from the database (user_roles via SECURITY
    // DEFINER RPC). Client state can never influence this decision.
    // Transient DNS/network failures are treated as "no roles" (safe deny)
    // without spamming the log — the forbidden rewrite will apply.
    let roles: unknown = null;
    try {
      const res = await supabase.rpc('get_my_roles');
      if (res.error) {
        const err: any = res.error;
        const isRetryable = err?.status === 0 || err?.code === 'fetch failed' || err?.message === 'fetch failed';
        if (!isRetryable) console.warn('[middleware] get_my_roles', err?.message || err);
        else console.warn('[middleware] get_my_roles temporarily unreachable — treating as no roles');
        roles = null;
      } else {
        roles = res.data;
      }
    } catch (e: any) {
      console.warn('[middleware] get_my_roles threw', e?.message || e);
      roles = null;
    }
    const userRoles: string[] = Array.isArray(roles) ? roles.map(String) : [];

    if (protectedRoute) {
      const allowed = protectedRoute.allowed.some((r) => userRoles.includes(r));
      if (!allowed) {
        // Server-side forbidden response (rewrite keeps the original URL).
        const r = NextResponse.rewrite(new URL('/forbidden', request.url));
        r.headers.set('X-Request-Id', requestId);
        return r;
      }
    } else if (!canAccessBetaForPath(pathname, userRoles)) {
      // Beta feature — per-feature allowed roles
      const r = NextResponse.rewrite(new URL('/forbidden', request.url));
      r.headers.set('X-Request-Id', requestId);
      return r;
    }
  }

  if (unparseableCookie) sweepUnparseable(response);

  return response;
}

function hasSessionCookie(request: NextRequest): boolean {
  return request.cookies.getAll().some((c) => isSupabaseAuthSessionCookieName(c.name));
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for:
     * - api routes (authorization is enforced inside each route handler)
     * - _next/static (static files)
     * - _next/image (image optimization)
     * - favicon.ico (favicon)
     * - public folder assets
     */
    '/api/:path*',
    '/((?!_next/static|_next/image|phet/sims/|hosted-presentations/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
