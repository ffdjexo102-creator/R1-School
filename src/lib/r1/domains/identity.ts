import type { R1AssessmentCoverage, R1Domain } from '../types';

/**
 * Canonical domain identity — ONE canonical slug → ONE domain → ONE card.
 *
 * The canonical identity of a domain is its R1 registry slug (see
 * `domains/registry.ts`). This module enforces the invariant that a rendered
 * domain collection can never contain two entries for the same canonical
 * slug, and that the card state (ready / coming-soon) is derived from exactly
 * one source: the operational coverage computed from real question/skill
 * records (see `domains/coverage.ts`).
 *
 * Both the API (GET /api/r1/domains) and the welcome page use these helpers,
 * so the UI can never render the same domain twice under different states.
 */

/** Coverage ranking used to pick the canonical row when duplicates exist. */
export const COVERAGE_PRIORITY: Record<R1AssessmentCoverage, number> = {
  complete: 4,
  partial: 3,
  incomplete: 2,
  none: 1,
};

/**
 * Card state — the single source of truth for a domain card's action.
 * 'ready' ⟺ the backend assessment can actually start (computed coverage is
 * available); anything else is 'coming-soon'. A domain is ALWAYS exactly one
 * of the two — never both.
 */
export type DomainCardState = 'ready' | 'coming-soon';

export function deriveDomainCardState(coverage: R1AssessmentCoverage | undefined | null): DomainCardState {
  return coverage === 'complete' || coverage === 'partial' ? 'ready' : 'coming-soon';
}

/**
 * Collapse a collection of domain rows (which may contain duplicate slugs,
 * e.g. legacy duplicate r1_domains rows) to ONE entry per canonical slug.
 *
 * Selection rule per slug:
 *  - the row whose computed coverage is the highest (a ready domain must
 *    never be hidden behind a stale duplicate that computes as coming-soon);
 *  - ties break by first occurrence in the input (stable, deterministic).
 *
 * The result preserves input order of the winners.
 */
export function pickCanonicalDomains<T extends { slug: string }>(
  domains: readonly T[],
  coverageOf: (d: T) => R1AssessmentCoverage | undefined | null
): T[] {
  const winnerBySlug = new Map<string, T>();
  for (const d of domains) {
    const current = winnerBySlug.get(d.slug);
    if (!current) {
      winnerBySlug.set(d.slug, d);
      continue;
    }
    const currentPriority = COVERAGE_PRIORITY[coverageOf(current) ?? 'none'];
    const candidatePriority = COVERAGE_PRIORITY[coverageOf(d) ?? 'none'];
    if (candidatePriority > currentPriority) {
      winnerBySlug.set(d.slug, d);
    }
  }
  return domains.filter((d) => winnerBySlug.get(d.slug) === d);
}

/** Convenience wrapper for API rows that already carry a computed coverage. */
export function pickCanonicalDomainRows(
  domains: readonly (R1Domain & { assessment_coverage?: R1AssessmentCoverage })[]
): (R1Domain & { assessment_coverage?: R1AssessmentCoverage })[] {
  return pickCanonicalDomains(domains, (d) => d.assessment_coverage ?? null);
}