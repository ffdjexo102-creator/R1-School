/**
 * Beta access system — single source of truth.
 *
 * A feature flagged "beta" is only available to TEACHERS and ADMINS
 * (super_admin is treated as admin, mirroring the RBAC hierarchy).
 * Students never see or reach beta features.
 *
 * This module is deliberately pure (no server-only imports, no I/O) so it
 * can be shared by the Edge middleware, API route handlers, server
 * components and client components alike. Every layer enforces the same
 * registry:
 *   - middleware   → beta PAGE paths are forbidden for non-beta roles
 *   - API routes   → beta API prefixes are forbidden for non-beta roles
 *   - nav/UI       → beta entries are hidden for non-beta roles
 */

/** Roles that may access beta features. Mirrors the teacher hierarchy. */
export const BETA_ACCESS_ROLES = ['teacher', 'admin', 'super_admin'] as const;

/** Roles that may access the Curriculum beta — Admin-only (under development). */
export const CURRICULUM_BETA_ROLES = ['admin', 'super_admin'] as const;

export interface BetaFeature {
  key: string;
  label: string;
  /** Page path prefixes this feature owns. */
  paths: string[];
  /** API path prefixes this feature owns (enforced inside the handlers). */
  apiPrefixes?: string[];
  /** Short copy shown in staff/UI surfaces. */
  description: string;
  /** Optional per-feature allowed roles — defaults to BETA_ACCESS_ROLES */
  allowedRoles?: readonly string[];
}

/** Register a beta feature here to gate it everywhere at once. */
export const BETA_FEATURES: BetaFeature[] = [
  {
    key: 'curriculum',
    label: 'Curriculum',
    paths: ['/tower'],
    apiPrefixes: ['/api/tower'],
    description: 'Curriculum is currently under development.',
    allowedRoles: CURRICULUM_BETA_ROLES,
  },
];

/** Is this PAGE path owned by a beta feature? */
export function isBetaPath(pathname: string): boolean {
  return BETA_FEATURES.some((f) =>
    f.paths.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  );
}

/** Is this API path owned by a beta feature? */
export function isBetaApiPath(pathname: string): boolean {
  return BETA_FEATURES.some((f) =>
    (f.apiPrefixes ?? []).some((p) => pathname === p || pathname.startsWith(`${p}/`))
  );
}

/** Find the beta feature that owns this page path, if any */
export function getBetaFeatureForPath(pathname: string): BetaFeature | undefined {
  return BETA_FEATURES.find((f) => f.paths.some((p) => pathname === p || pathname.startsWith(`${p}/`)));
}

/** Find the beta feature that owns this API path, if any */
export function getBetaFeatureForApiPath(pathname: string): BetaFeature | undefined {
  return BETA_FEATURES.find((f) => (f.apiPrefixes ?? []).some((p) => pathname === p || pathname.startsWith(`${p}/`)));
}

/** Can this role set access beta features? (student → no) — generic (teacher+admin) */
export function canAccessBeta(roles: readonly string[]): boolean {
  return roles.some((r) => (BETA_ACCESS_ROLES as readonly string[]).includes(r));
}

/** Can this role set access the specific beta feature that owns this path? */
export function canAccessBetaForPath(pathname: string, roles: readonly string[]): boolean {
  const feature = getBetaFeatureForPath(pathname) ?? getBetaFeatureForApiPath(pathname);
  if (!feature) return canAccessBeta(roles);
  const allowed = (feature.allowedRoles ?? BETA_ACCESS_ROLES) as readonly string[];
  return roles.some((r) => allowed.includes(r));
}

/** Convenience: is this the Curriculum beta path? (admin-only) */
export function isCurriculumPath(pathname: string): boolean {
  return pathname === '/tower' || pathname.startsWith('/tower/');
}

export function canAccessCurriculum(roles: readonly string[]): boolean {
  return roles.some((r) => (CURRICULUM_BETA_ROLES as readonly string[]).includes(r));
}