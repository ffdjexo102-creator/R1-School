import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  COVERAGE_PRIORITY,
  deriveDomainCardState,
  pickCanonicalDomainRows,
  pickCanonicalDomains,
} from '@/lib/r1/domains/identity';
import { R1_DOMAIN_REGISTRY, R1_DOMAIN_REGISTRY_COUNT } from '@/lib/r1/domains/registry';
import { coverageIsAvailable } from '@/lib/r1/domains/coverage';
import type { R1AssessmentCoverage } from '@/lib/r1/types';

// ─── ONE canonical domain = ONE card ─────────────────────────────────────────

describe('canonical domain identity', () => {
  const mk = (slug: string, coverage: R1AssessmentCoverage, id: string) => ({
    id,
    slug,
    name: slug,
    icon: 'Σ',
    color: '#3b82f6',
    description: '',
    config: { stage_mastery: 80, levels_per_stage: 5 },
    assessment_coverage: coverage,
  });

  it('collapses duplicate slugs to exactly one entry per canonical slug', () => {
    const dup = [
      mk('cybersecurity', 'incomplete', 'loser-id'),
      mk('cybersecurity', 'complete', 'content-owner-id'),
      mk('mathematics', 'complete', 'math-id'),
    ];
    const result = pickCanonicalDomainRows(dup);
    const slugs = result.map((d) => d.slug);
    expect(slugs).toEqual(['cybersecurity', 'mathematics']);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('never hides a ready domain behind a duplicate that computes as coming-soon', () => {
    // The exact failure the bug report describes: the same domain once
    // ready (owns the question bank) and once coming-soon (empty duplicate).
    const dup = [
      mk('cybersecurity', 'incomplete', 'empty-duplicate'),
      mk('cybersecurity', 'complete', 'content-owner'),
    ];
    const [winner] = pickCanonicalDomainRows(dup);
    expect(winner.id).toBe('content-owner');
    expect(deriveDomainCardState(winner.assessment_coverage)).toBe('ready');
  });

  it('keeps the highest computed coverage when both duplicates are partially seeded', () => {
    const dup = [
      mk('biology', 'partial', 'lesser'),
      mk('biology', 'complete', 'richer'),
    ];
    const [winner] = pickCanonicalDomainRows(dup);
    expect(winner.id).toBe('richer');
  });

  it('is deterministic: ties keep the first occurrence in input order', () => {
    const dup = [mk('biology', 'partial', 'first'), mk('biology', 'partial', 'second')];
    const result = pickCanonicalDomainRows(dup);
    expect(result.map((d) => d.id)).toEqual(['first']);
  });

  it('normalizes any number of aliases of the same slug down to one identity', () => {
    const dup = [
      mk('cybersecurity', 'none', 'a'),
      mk('cybersecurity', 'incomplete', 'b'),
      mk('cybersecurity', 'incomplete', 'c'),
    ];
    const result = pickCanonicalDomainRows(dup);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('b'); // incomplete (2) beats none (1)
    expect(COVERAGE_PRIORITY['complete']).toBeGreaterThan(COVERAGE_PRIORITY['partial']);
    expect(COVERAGE_PRIORITY['partial']).toBeGreaterThan(COVERAGE_PRIORITY['incomplete']);
    expect(COVERAGE_PRIORITY['incomplete']).toBeGreaterThan(COVERAGE_PRIORITY['none']);
  });

  it('registry + database results merge into a duplicate-free collection', () => {
    // Simulate the live DB returning every registry domain PLUS a stale
    // duplicate for one of them.
    const dbRows = R1_DOMAIN_REGISTRY.map((d) => mk(d.slug, d.assessment_coverage, `${d.slug}-id`));
    const merged = [...dbRows, mk('mathematics', 'incomplete', 'stale-dup')];
    const result = pickCanonicalDomainRows(merged);
    expect(result).toHaveLength(R1_DOMAIN_REGISTRY_COUNT);
    const slugs = result.map((d) => d.slug);
    expect(new Set(slugs).size).toBe(R1_DOMAIN_REGISTRY_COUNT);
    // The stale duplicate must not have replaced the real seeded domain.
    const math = result.find((d) => d.slug === 'mathematics')!;
    expect(math.id).toBe('mathematics-id');
  });

  it('every ready domain carries a canonical registry slug', () => {
    const registrySlugs = new Set(R1_DOMAIN_REGISTRY.map((d) => d.slug));
    const ready = R1_DOMAIN_REGISTRY.filter(
      (d) => deriveDomainCardState(d.assessment_coverage) === 'ready'
    );
    expect(ready.length).toBeGreaterThan(0);
    for (const d of ready) {
      expect(registrySlugs.has(d.slug), `${d.slug} must be a canonical registry slug`).toBe(true);
    }
  });

  it('returns the input unchanged when there are no duplicates', () => {
    const clean = [
      mk('mathematics', 'complete', 'a'),
      mk('physics', 'complete', 'b'),
      mk('chemistry', 'complete', 'c'),
    ];
    expect(pickCanonicalDomainRows(clean).map((d) => d.id)).toEqual(['a', 'b', 'c']);
  });
});

// ─── ONE card = ONE true state (never both) ──────────────────────────────────

describe('single card-state model', () => {
  it('a domain is ALWAYS exactly one state: ready or coming-soon, never both', () => {
    const coverages: R1AssessmentCoverage[] = ['complete', 'partial', 'incomplete', 'none'];
    for (const c of coverages) {
      const state = deriveDomainCardState(c);
      expect(['ready', 'coming-soon']).toContain(state);
      const ready = coverageIsAvailable(c);
      expect(state === 'ready').toBe(ready);
      expect(state === 'coming-soon').toBe(!ready);
    }
  });

  it('ready ⟺ the backend assessment can actually start (coverageIsAvailable)', () => {
    for (const c of ['complete', 'partial', 'incomplete', 'none'] as R1AssessmentCoverage[]) {
      expect(deriveDomainCardState(c) === 'ready').toBe(coverageIsAvailable(c));
    }
  });

  it('unknown/absent coverage is treated as coming-soon, never ready', () => {
    expect(deriveDomainCardState(undefined)).toBe('coming-soon');
    expect(deriveDomainCardState(null)).toBe('coming-soon');
  });

  it('coming-soon domains are exactly those the engine refuses to run', () => {
    const registryNotReady = R1_DOMAIN_REGISTRY.filter(
      (d) => deriveDomainCardState(d.assessment_coverage) === 'coming-soon'
    );
    // The engine refuses incomplete/none domains: only the 3 fully seeded
    // domains (mathematics, physics, chemistry) may be ready.
    const ready = R1_DOMAIN_REGISTRY.filter(
      (d) => deriveDomainCardState(d.assessment_coverage) === 'ready'
    );
    expect(ready.map((d) => d.slug).sort()).toEqual(['chemistry', 'mathematics', 'physics']);
    expect(registryNotReady.length).toBe(R1_DOMAIN_REGISTRY_COUNT - 3);
  });
});

// ─── Get Started wiring contract (real assessment flow) ──────────────────────

describe('Get Started → real assessment wiring', () => {
  const welcomeSource = readFileSync(
    path.join(process.cwd(), 'src', 'app', '(welcome)', 'welcome', 'page.tsx'),
    'utf8'
  );
  const domainsRouteSource = readFileSync(
    path.join(process.cwd(), 'src', 'app', 'api', 'r1', 'domains', 'route.ts'),
    'utf8'
  );

  it('the ready card click starts the EXISTING assessment API with the canonical domain id', () => {
    expect(welcomeSource).toMatch(/fetch\('\/api\/r1\/assessment'/);
    expect(welcomeSource).toMatch(/JSON\.stringify\(\{ domain_id: d\.id \}\)/);
    expect(welcomeSource).toContain('startAssessment');
  });

  it('the card state derives from the backend-computed coverage, not a static UI flag', () => {
    expect(welcomeSource).toContain('deriveDomainCardState');
    expect(welcomeSource).not.toMatch(/comingSoon/);
    expect(welcomeSource).not.toMatch(/isAvailable/);
    expect(welcomeSource).not.toMatch(/canStart/);
    expect(welcomeSource).not.toMatch(/assessmentReady/);
  });

  it('the domains API enforces one entry per canonical slug before responding', () => {
    expect(domainsRouteSource).toContain('pickCanonicalDomainRows');
  });

  it('the client dedupes defensively before rendering (never two cards per slug)', () => {
    expect(welcomeSource).toContain('pickCanonicalDomainRows');
    expect(welcomeSource).toMatch(/key=\{d\.slug\}/);
  });

  it('non-ready domains render no start action at all (cannot enter an empty assessment)', () => {
    // The card only wires onClick when the state is ready; otherwise it shows
    // the coming-soon badge and nothing is clickable.
    expect(welcomeSource).toMatch(/onClick=\{available \? \(\) => startAssessment\(d\) : undefined\}/);
    expect(welcomeSource).toContain('Coming soon');
  });
});

// ─── helper genericity ───────────────────────────────────────────────────────

describe('pickCanonicalDomains', () => {
  it('works with any row shape via the coverage accessor', () => {
    const rows = [
      { slug: 'physics', cov: 'complete' as const, tag: 'owner' },
      { slug: 'physics', cov: 'incomplete' as const, tag: 'stale' },
    ];
    const result = pickCanonicalDomains(rows, (r) => r.cov);
    expect(result.map((r) => r.tag)).toEqual(['owner']);
  });
});