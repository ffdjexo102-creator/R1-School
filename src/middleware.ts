import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';
import {
  isWelcomeGatedPath,
  isWelcomeExperiencePath,
  resolveWelcomeCompleted,
  resolveAiConnected,
} from '@/lib/r1/guard';
import { isBetaPath, canAccessBetaForPath } from '@/lib/beta/beta-access';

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
    const { response: apiResponse, supabase: apiSupabase } = await updateSession(request);
    const hasSessionCookie = request.cookies.getAll().some((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name));
    if (hasSessionCookie) {
      try {
        const { data } = await apiSupabase.auth.getUser();
        if (data?.user && !data.user.email_confirmed_at) {
          return NextResponse.json({ error: 'Email verification required' }, { status: 403 });
        }
      } catch {
        // Fail open to the route handler on transient errors (safe: handler re-checks).
      }
    }
    apiResponse.headers.set('X-Request-Id', requestId);
    return apiResponse;
  }

  const { response, supabase } = await updateSession(request);
  response.headers.set('X-Request-Id', requestId);
  const { pathname } = request.nextUrl;

  const gatedByWelcome = isWelcomeGatedPath(pathname);
  const onWelcomePage = isWelcomeExperiencePath(pathname);
  const protectedRoute = PROTECTED_ROUTES.find((r) => pathname.startsWith(r.prefix));
  // Beta features — registered centrally in src/lib/beta/beta-access.ts.
  const betaRoute = isBetaPath(pathname);

  // Nothing to enforce for this path — short-circuit before any auth call.
  const isLanding = pathname === '/';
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
  try {
    const result = await supabase.auth.getUser();
    if (result.error) {
      const err: any = result.error;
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
    user = null;
  }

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
  const emailVerified = !!user && !!user.email_confirmed_at;
  if (user && !emailVerified) {
    if (isLanding || gatedByWelcome || onWelcomePage || protectedRoute || betaRoute) {
      const r = NextResponse.redirect(new URL('/auth/verify-email', request.url));
      r.headers.set('X-Request-Id', requestId);
      return r;
    }
  }

  if (isLanding && user && emailVerified) {
    const r = NextResponse.redirect(new URL('/community', request.url));
    r.headers.set('X-Request-Id', requestId);
    return r;
  }

  if (gatedByWelcome && user) {
    const aiConnected = await resolveAiConnected(user.id, supabase);
    if (aiConnected === false) {
      const r = NextResponse.redirect(new URL('/connect-ai', request.url));
      r.headers.set('X-Request-Id', requestId);
      return r;
    }

    const completed = await resolveWelcomeCompleted(user.id, supabase);
    if (completed === false) {
      const r = NextResponse.redirect(new URL('/welcome', request.url));
      r.headers.set('X-Request-Id', requestId);
      return r;
    }
  } else if (onWelcomePage && user) {
    const completed = await resolveWelcomeCompleted(user.id, supabase);
    if (completed === true) {
      const r = NextResponse.redirect(new URL('/community', request.url));
      r.headers.set('X-Request-Id', requestId);
      return r;
    }
    // Welcome requires a validated Gemini key: no key → connect-ai first
    // so the assessment can be AI-generated after validation.
    const aiConnected = await resolveAiConnected(user.id, supabase);
    if (aiConnected === false) {
      const r = NextResponse.redirect(new URL('/connect-ai', request.url));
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

  return response;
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
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
