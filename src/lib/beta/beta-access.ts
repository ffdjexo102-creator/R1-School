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

export interface BetaFeature {
  key: string;
  label: string;
  /** Page path prefixes this feature owns. */
  paths: string[];
  /** API path prefixes this feature owns (enforced inside the handlers). */
  apiPrefixes?: string[];
  /** Short copy shown in staff/UI surfaces. */
  description: string;
}

/** Register a beta feature here to gate it everywhere at once. */
export const BETA_FEATURES: BetaFeature[] = [
  // NOTE: The Infinite Tower graduated from beta — it is now a core,
  // student-facing feature and is deliberately NOT registered here.
  // Registering a feature in this list re-enables staff-only gating across
  // middleware, API routes and navigation in one place.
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

/** Can this role set access beta features? (student → no) */
export function canAccessBeta(roles: readonly string[]): boolean {
  return roles.some((r) => (BETA_ACCESS_ROLES as readonly string[]).includes(r));
}