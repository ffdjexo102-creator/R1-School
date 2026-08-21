import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';
import {
  isWelcomeGatedPath,
  isWelcomeExperiencePath,
  resolveWelcomeCompleted,
  resolveAiConnected,
} from '@/lib/r1/guard';
import { isBetaPath, canAccessBeta } from '@/lib/beta/beta-access';

// Role-protected route prefixes — Phase 1 RBAC.
// /teacher/*  → requires teacher (admins implicitly pass)
// /admin/*    → requires admin
const PROTECTED_ROUTES: { prefix: string; allowed: string[] }[] = [
  { prefix: '/admin', allowed: ['admin', 'super_admin'] },
  { prefix: '/teacher', allowed: ['teacher', 'admin', 'super_admin'] },
];

export async function middleware(request: NextRequest) {
  const { response, supabase } = await updateSession(request);
  const { pathname } = request.nextUrl;

  const gatedByWelcome = isWelcomeGatedPath(pathname);
  const onWelcomePage = isWelcomeExperiencePath(pathname);
  const protectedRoute = PROTECTED_ROUTES.find((r) => pathname.startsWith(r.prefix));
  // Beta features are teachers+admins only — registered centrally in
  // src/lib/beta/beta-access.ts. (The Infinite Tower graduated; it is now a
  // core welcome-gated route for every authenticated learner.)
  const betaRoute = isBetaPath(pathname);

  // Nothing to enforce for this path — short-circuit before any auth call.
  if (!gatedByWelcome && !onWelcomePage && !protectedRoute && !betaRoute) {
    return response;
  }

  // ── Auth decision ──────────────────────────────────────────────────────
  // getUser() verifies the access token with the auth server instead of
  // trusting the (spoofable) contents of the session cookie. Called at most
  // once per request; results are cached by supabase-js.
  const {
    data: { user },
  } = await supabase.auth.getUser();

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
  if (gatedByWelcome && user) {
    const aiConnected = await resolveAiConnected(user.id, supabase);
    if (aiConnected === false) {
      return NextResponse.redirect(new URL('/connect-ai', request.url));
    }

    const completed = await resolveWelcomeCompleted(user.id, supabase);
    if (completed === false) {
      return NextResponse.redirect(new URL('/welcome', request.url));
    }
  } else if (onWelcomePage && user) {
    const completed = await resolveWelcomeCompleted(user.id, supabase);
    if (completed === true) {
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }
  }

  if (protectedRoute || betaRoute) {
    // No verified user → send to login (returning URL preserved)
    if (!user) {
      const loginUrl = new URL('/auth/login', request.url);
      loginUrl.searchParams.set('next', pathname);
      return NextResponse.redirect(loginUrl);
    }

    // Resolve TRUSTED roles from the database (user_roles via SECURITY
    // DEFINER RPC). Client state can never influence this decision.
    const { data: roles } = await supabase.rpc('get_my_roles');
    const userRoles: string[] = Array.isArray(roles) ? roles.map(String) : [];

    if (protectedRoute) {
      const allowed = protectedRoute.allowed.some((r) => userRoles.includes(r));
      if (!allowed) {
        // Server-side forbidden response (rewrite keeps the original URL).
        return NextResponse.rewrite(new URL('/forbidden', request.url));
      }
    } else if (!canAccessBeta(userRoles)) {
      // Beta feature (Infinite Tower): teachers and admins only.
      return NextResponse.rewrite(new URL('/forbidden', request.url));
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
    '/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
