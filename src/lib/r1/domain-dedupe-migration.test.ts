import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const MIGRATION_PATH = path.join(
  process.cwd(),
  'supabase',
  'migrations',
  '20260814000006_r1_domains_unique_slug_and_dedupe.sql'
);
const migration = readFileSync(MIGRATION_PATH, 'utf8');

const CHILD_TABLES = [
  'public.r1_domain_stages',
  'public.r1_domain_levels',
  'public.r1_domain_skills',
  'public.r1_assessment_questions',
  'public.r1_assessment_attempts',
  'public.r1_learner_profiles',
  'public.r1_learner_placements',
  'public.r1_learning_paths',
  'public.r1_learner_progress_events',
];

describe('r1 migration 20260814000006 — deduplicates domains by canonical slug', () => {
  it('groups duplicate rows by slug (HAVING count(*) > 1)', () => {
    expect(migration).toContain('GROUP BY slug');
    expect(migration).toContain('HAVING count(*) > 1');
  });

  it('picks the canonical keeper as the row that OWNS the content (skills + questions)', () => {
    expect(migration).toContain('FROM public.r1_domain_skills');
    expect(migration).toContain('UNION ALL');
    expect(migration).toContain('FROM public.r1_assessment_questions');
    expect(migration).toMatch(/ORDER BY coalesce\(content\.n, 0\) DESC, d\.created_at ASC, d\.id ASC/);
    expect(migration).toContain('LIMIT 1');
  });

  it('re-homes every child table that references r1_domains (never deletes valid learner data)', () => {
    for (const table of CHILD_TABLES) {
      expect(migration, `${table} must be re-homed`).toContain(table);
      expect(migration, `${table} must be drained from the losing row`).toContain(
        `DELETE FROM ${table} WHERE domain_id = loser_id`
      );
    }
  });

  it('never creates duplicate content: every re-home is ON CONFLICT DO NOTHING', () => {
    const inserts = (migration.match(/INSERT INTO public\.r1_\w+/g) || []).length;
    const conflicts = (migration.match(/ON CONFLICT DO NOTHING/g) || []).length;
    expect(inserts).toBeGreaterThanOrEqual(CHILD_TABLES.length);
    expect(conflicts).toBe(inserts);
  });

  it('deletes only the losing duplicate r1_domains rows, never the keeper', () => {
    expect(migration).toContain('DELETE FROM public.r1_domains WHERE id = loser_id');
    expect(migration).not.toContain('DELETE FROM public.r1_domains WHERE id = keeper_id');
    expect(migration).toContain('CONTINUE WHEN loser_id = keeper_id;');
  });

  it('enforces slug uniqueness for the future (adds the constraint if missing)', () => {
    expect(migration).toContain("conname = 'r1_domains_slug_key'");
    expect(migration).toContain("conrelid = 'public.r1_domains'::regclass");
    expect(migration).toContain('ADD CONSTRAINT r1_domains_slug_key UNIQUE (slug)');
  });

  it('is idempotent on a clean database (no duplicates → nothing happens)', () => {
    // The entire repair runs inside DO blocks guarded by HAVING / IF NOT
    // EXISTS, so re-running on a clean database is a no-op.
    expect(migration).toContain('DO $$');
    expect(migration).not.toMatch(/INSERT INTO public\.r1_domains/);
  });
});