import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';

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

  const protectedRoute = PROTECTED_ROUTES.find((r) => pathname.startsWith(r.prefix));

  if (protectedRoute) {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    // No session → send to login (returning URL preserved)
    if (!session?.user) {
      const loginUrl = new URL('/auth/login', request.url);
      loginUrl.searchParams.set('next', pathname);
      return NextResponse.redirect(loginUrl);
    }

    // Resolve TRUSTED roles from the database (user_roles via SECURITY
    // DEFINER RPC). Client state can never influence this decision.
    const { data: roles } = await supabase.rpc('get_my_roles');
    const userRoles: string[] = Array.isArray(roles) ? roles : [];

    const allowed = protectedRoute.allowed.some((r) => userRoles.includes(r));
    if (!allowed) {
      // Server-side forbidden response (rewrite keeps the original URL).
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
