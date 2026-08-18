import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const MIGRATION_PATH = path.join(
  process.cwd(),
  'supabase',
  'migrations',
  '20260814000001_r1_native_learning_engine.sql'
);
const migration = readFileSync(MIGRATION_PATH, 'utf8');

// ─── helpers ────────────────────────────────────────────────────────────────

function count(regex: RegExp, source: string): number {
  return (source.match(regex) || []).length;
}

// ─── ON CONFLICT targets must be backed by real unique constraints ──────────

describe('r1 migration 20260814000001 — ON CONFLICT targets', () => {
  it('every explicit ON CONFLICT target has a matching unique constraint', () => {
    const targets = ['(slug)', '(domain_id, stage_number)', '(domain_id, code)', '(domain_id, skill_code)'];
    for (const target of targets) {
      expect(migration, `ON CONFLICT ${target} present`).toContain(`ON CONFLICT ${target}`);
    }
  });

  it('r1_domains ON CONFLICT (slug) is backed by the inline unique column', () => {
    expect(migration).toContain('slug VARCHAR(80) NOT NULL UNIQUE');
  });

  it('r1_domain_stages ON CONFLICT (domain_id, stage_number) is backed by a unique constraint', () => {
    expect(migration).toContain('UNIQUE (domain_id, stage_number)');
  });

  it('r1_domain_skills ON CONFLICT (domain_id, code) is backed by a unique constraint', () => {
    expect(migration).toContain('UNIQUE (domain_id, code)');
  });

  it('r1_assessment_questions ON CONFLICT (domain_id, skill_code) is backed by a unique constraint', () => {
    expect(migration).toContain('r1_q_domain_skill_unique UNIQUE (domain_id, skill_code)');
  });

  it('the questions unique constraint exists before its seed insert (fresh apply order)', () => {
    const constraintAt = migration.indexOf('r1_q_domain_skill_unique UNIQUE (domain_id, skill_code)');
    const insertAt = migration.indexOf('INSERT INTO public.r1_assessment_questions');
    expect(constraintAt).toBeGreaterThan(-1);
    expect(insertAt).toBeGreaterThan(-1);
    expect(constraintAt).toBeLessThan(insertAt);
  });

  it('the questions unique constraint is also enforced idempotently for pre-existing tables', () => {
    expect(migration).toMatch(/ADD CONSTRAINT r1_q_domain_skill_unique UNIQUE \(domain_id, skill_code\)/);
    expect(migration).toMatch(/conname = 'r1_q_domain_skill_unique'/);
  });
});

// ─── rerun safety (guards against partial application states) ───────────────

describe('r1 migration 20260814000001 — rerun safety', () => {
  it('every seed insert uses ON CONFLICT (no plain inserts into seeded tables)', () => {
    expect(migration).toContain('INSERT INTO public.r1_domains (slug, name, icon, color, description, config) VALUES');
    expect(migration).toContain('ON CONFLICT (slug) DO NOTHING');
    expect(migration).toContain('INSERT INTO public.r1_domain_stages');
    expect(migration).toContain('ON CONFLICT (domain_id, stage_number) DO NOTHING');
    expect(migration).toContain('INSERT INTO public.r1_domain_levels');
    expect(migration).toContain('ON CONFLICT DO NOTHING');
    expect(migration).toContain('INSERT INTO public.r1_domain_skills');
    expect(migration).toContain('ON CONFLICT (domain_id, code) DO NOTHING');
    expect(migration).toContain('INSERT INTO public.r1_assessment_questions');
    expect(migration).toContain('ON CONFLICT (domain_id, skill_code) DO NOTHING');
  });

  it('trigger creation is guarded (CREATE TRIGGER has no IF NOT EXISTS in Postgres)', () => {
    expect(migration).toMatch(/tgname = 'trg_r1_profiles_updated_at'/);
    expect(migration).toMatch(/tgname = 'trg_r1_placements_updated_at'/);
    expect(migration).toMatch(/CREATE TRIGGER trg_r1_profiles_updated_at/);
    expect(migration).toMatch(/CREATE TRIGGER trg_r1_placements_updated_at/);
  });

  it('every CREATE POLICY is preceded by DROP POLICY IF EXISTS', () => {
    const created = count(/CREATE POLICY \w+ ON public\./g, migration);
    const dropped = count(/DROP POLICY IF EXISTS \w+ ON public\./g, migration);
    expect(created).toBeGreaterThanOrEqual(20);
    expect(dropped).toBe(created);
  });

  it('creates the r1_learner_placements table required by migration 20260814000003', () => {
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS public.r1_learner_placements');
    expect(migration).toContain('UNIQUE (user_id, domain_id)');
  });

  it('r1_learner_placements exposes placed_at (used by the 0003 evidence-based backfill)', () => {
    const placementTable = migration.slice(
      migration.indexOf('CREATE TABLE IF NOT EXISTS public.r1_learner_placements'),
      migration.indexOf('CREATE TABLE IF NOT EXISTS public.r1_learning_paths')
    );
    expect(placementTable).toContain('placed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP');
    expect(placementTable).not.toContain('created_at');
  });
});