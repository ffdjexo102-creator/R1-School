// R1 Presentation Studio: public, token-scoped routes ������������������
//
// A presentation share link is a CAPABILITY URL: whoever holds it may view
// that one deck, without an R1 University account. These routes are
// therefore anonymous by design and must never be pulled into the
// authenticated workspace shell.
//
// Two paths resolve the same thing:
//   /presentation/share/<token>  - the canonical public route
//   /s/<token>                   - the legacy short link (redirects to the
//                                  canonical route)
//
// The predicate lives in one module so the application shell, the client-side
// Welcome gate and the middleware can never drift apart about which paths
// are public.

/** Path prefixes that serve a shared presentation to an anonymous visitor. */
export const PUBLIC_SHARE_PATH_PREFIXES = ['/presentation/share', '/s'] as const;

/** Local offline / universal browser `.r1pt` player routes — work offline without authentication (ADR-005). */
export const OFFLINE_PLAYER_PATH_PREFIX = '/presentation/offline' as const;
export const UNIVERSAL_PLAYER_PATH_PREFIX = '/play' as const;
export const OFFLINE_PLAYER_PATH_PREFIXES = [
  OFFLINE_PLAYER_PATH_PREFIX,
  UNIVERSAL_PLAYER_PATH_PREFIX,
] as const;

/** Strip the query string and hash before matching. */
function normalizePath(pathname: string): string {
  const q = pathname.indexOf('?');
  const h = pathname.indexOf('#');
  const cut = q < 0 ? h : h < 0 ? q : Math.min(q, h);
  return cut < 0 ? pathname : pathname.slice(0, cut);
}

/**
 * Is this path a public presentation share route?
 *
 * Matching is prefix-based on a path SEGMENT boundary, so `/s` matches
 * `/s` and `/s/<token>` but never `/settings` or `/studio`.
 */
export function isPublicSharePath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const p = normalizePath(pathname);
  return PUBLIC_SHARE_PATH_PREFIXES.some(
    (prefix) => p === prefix || p.startsWith(`${prefix}/`),
  );
}

export function isOfflinePlayerPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const p = normalizePath(pathname);
  return OFFLINE_PLAYER_PATH_PREFIXES.some(
    (prefix) => p === prefix || p.startsWith(`${prefix}/`),
  );
}

export function isAnonymousPresentationPath(pathname: string | null | undefined): boolean {
  return isPublicSharePath(pathname) || isOfflinePlayerPath(pathname);
}
