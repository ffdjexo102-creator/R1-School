/**
 * Route policy — where a user may go, decided by pure functions.
 *
 * The navigators enforce access at render time via `Stack.Protected`, but the
 * *rules themselves* live here so they can be reasoned about and unit-tested
 * without mounting a router. This mirrors the web middleware's gates
 * (`src/middleware.ts`): an authenticated area, plus role-prefixed areas
 * (`/admin`, `/teacher`) that the phone will grow into as Agent 2 adds them.
 *
 * Nothing here is a security boundary. Every protected operation is re-checked
 * server-side (RLS + route handlers); this only decides which screen a user
 * sees.
 */

export const AUTH_ROUTES = ['/sign-in', '/sign-up', '/reset-password'] as const;

/** The route an authenticated user lands on after sign-in. */
export const HOME_ROUTE = '/community';
/** The route an unauthenticated user is sent to. */
export const SIGN_IN_ROUTE = '/sign-in';

interface RouteRule {
  /** Path prefix that the rule applies to. */
  prefix: string;
  requiresAuth: boolean;
  /** Roles allowed through; absent means any authenticated user. */
  roles?: readonly string[];
}

/**
 * Ordered most-specific-first. A path matches the first rule whose prefix it
 * equals or begins with (`/lab/circuits` matches `/lab`).
 */
const RULES: RouteRule[] = [
  { prefix: '/update-password', requiresAuth: true },
  { prefix: '/reset-password', requiresAuth: false },
  { prefix: '/sign-in', requiresAuth: false },
  { prefix: '/sign-up', requiresAuth: false },
  { prefix: '/offline-presentation', requiresAuth: false },
  { prefix: '/admin', requiresAuth: true, roles: ['admin', 'super_admin'] },
  { prefix: '/teacher', requiresAuth: true, roles: ['teacher', 'admin', 'super_admin'] },
  { prefix: '/staff', requiresAuth: true, roles: ['teacher', 'admin', 'super_admin'] },
  // Everything else inside the app shell requires authentication.
  { prefix: '/dashboard', requiresAuth: true },
  { prefix: '/lessons', requiresAuth: true },
  { prefix: '/assessments', requiresAuth: true },
  { prefix: '/courses', requiresAuth: true },
  { prefix: '/assistant', requiresAuth: true },
  { prefix: '/chat', requiresAuth: true },
  { prefix: '/community', requiresAuth: true },
  { prefix: '/presentations', requiresAuth: true },
  { prefix: '/presentation', requiresAuth: true },
  { prefix: '/r1tube', requiresAuth: true },
  { prefix: '/lab', requiresAuth: true },
  { prefix: '/notifications', requiresAuth: true },
  { prefix: '/plans', requiresAuth: true },
  { prefix: '/progress', requiresAuth: true },
  { prefix: '/profile', requiresAuth: true },
  { prefix: '/settings', requiresAuth: true },
];

/** Pure: resolve the rule for a path, or a fail-closed default. */
export function ruleFor(path: string): RouteRule {
  const clean = path.split('?')[0] || '/';
  const match = RULES.find(
    (rule) => clean === rule.prefix || clean.startsWith(`${rule.prefix}/`),
  );
  // Unknown paths under the app shell are protected; only the explicit auth
  // routes above are public.
  return match ?? { prefix: clean, requiresAuth: true };
}

export function isProtectedRoute(path: string): boolean {
  return ruleFor(path).requiresAuth;
}

export function isAuthRoute(path: string): boolean {
  const clean = path.split('?')[0] || '/';
  return (AUTH_ROUTES as readonly string[]).includes(clean);
}

/**
 * Pure: may `roles` open `path`?
 * An unauthenticated caller (roles === null) may only open public routes.
 */
export function canAccessRoute(path: string, roles: readonly string[] | null): boolean {
  const rule = ruleFor(path);
  if (!rule.requiresAuth) return true;
  if (!roles) return false;
  if (!rule.roles) return true;
  return rule.roles.some((role) => roles.includes(role));
}

/**
 * Pure: where should a signed-out user be sent when they try to reach `path`?
 * The intended path is preserved so sign-in can return them to it.
 */
export function signInRedirectFor(path: string): string {
  return `${SIGN_IN_ROUTE}?next=${encodeURIComponent(path)}`;
}

/**
 * Pure: after signing in, where should the user actually land?
 * `next` wins when it is a path this user can open; otherwise the home route.
 * A `next` that points back at an auth route (or an outer URL) is discarded so
 * a crafted link cannot bounce the user to a public page after login.
 */
export function resolvePostAuthDestination(
  next: string | null | undefined,
  roles: readonly string[] | null,
): string {
  if (!next) return HOME_ROUTE;
  // Only accept same-app absolute paths.
  if (!next.startsWith('/') || next.startsWith('//')) return HOME_ROUTE;
  if (isAuthRoute(next)) return HOME_ROUTE;
  return canAccessRoute(next, roles) ? next : HOME_ROUTE;
}