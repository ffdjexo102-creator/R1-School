import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { SEED_DOMAINS, SEED_PREREQUISITES } from './index.ts';
import { buildR1ContentMigration, buildR1ReviewMigration } from './generator.ts';
import { R1_DIMENSIONS } from '../dimensions.ts';
import { R1_DOMAIN_REGISTRY, getDomainSpec } from '../domains/registry.ts';
import { classifyCoverageFromRecords } from '../domains/coverage.ts';

const COMMITTED_MIGRATION = new URL(
  '../../../../supabase/migrations/20260814000005_r1_40_domain_diagnostic_content.sql',
  import.meta.url
);

describe('R1 seed content — structural contracts', () => {
  it('registers exactly the 40 canonical domains, in registry order, with unique slugs', () => {
    const registrySlugs = R1_DOMAIN_REGISTRY.map((d) => d.slug);
    const seedSlugs = SEED_DOMAINS.map((d) => d.slug);
    expect(seedSlugs).toEqual(registrySlugs);
    expect(new Set(seedSlugs).size).toBe(40);
  });

  it('every domain has a real competency graph: >= 6 skills, unique codes, valid stage/level placement', () => {
    for (const domain of SEED_DOMAINS) {
      const codes = domain.skills.map((s) => s.code);
      expect(new Set(codes).size, `${domain.slug} skill codes must be unique`).toBe(codes.length);
      expect(domain.skills.length, `${domain.slug} must have >= 6 skills`).toBeGreaterThanOrEqual(6);

      const stageNumbers = new Set(domain.stages.map((st) => st.stage_number));
      for (const skill of domain.skills) {
        expect(stageNumbers.has(skill.stage_number), `${domain.slug}: ${skill.code} references unknown stage`).toBe(true);
        expect(skill.level_number, `${domain.slug}: ${skill.code} level must be >= 1`).toBeGreaterThanOrEqual(1);
        expect(skill.name.length, `${domain.slug}: ${skill.code} needs a real name`).toBeGreaterThan(0);
        expect(skill.description.length, `${domain.slug}: ${skill.code} needs a real description`).toBeGreaterThan(0);
      }
    }
  });

  it('every domain carries the full difficulty ladder: exactly one question per (skill, band 1..5)', () => {
    for (const domain of SEED_DOMAINS) {
      const pairs = domain.questions.map((q) => `${q.skill_code}#${q.difficulty}`);
      expect(new Set(pairs).size, `${domain.slug} questions must be unique per (skill, difficulty)`).toBe(pairs.length);

      for (const skill of domain.skills) {
        const bands = domain.questions.filter((q) => q.skill_code === skill.code).map((q) => q.difficulty).sort((a, b) => a - b);
        expect(bands, `${domain.slug}: ${skill.code} must have the full 1..5 ladder`).toEqual([1, 2, 3, 4, 5]);
      }
    }
  });

  it('every question is well-formed: options, answer, explanation, time budget, dimension weights', () => {
    const validDims = new Set<string>(R1_DIMENSIONS);
    for (const domain of SEED_DOMAINS) {
      for (const q of domain.questions) {
        expect(q.prompt.length, `${domain.slug}: prompt must not be empty`).toBeGreaterThan(0);
        if (q.question_type === 'free_text') {
          expect(q.options.length, `${domain.slug}: free_text must carry no options`).toBe(0);
          expect(q.rubric.length, `${domain.slug}: free_text must carry a grading rubric`).toBeGreaterThan(0);
          expect(q.correct, `${domain.slug}: free_text carries the -1 sentinel, never an option index`).toBe(-1);
        } else {
          expect(q.options.length, `${domain.slug}: must have 4 options`).toBe(4);
          for (const opt of q.options) {
            expect(opt.length, `${domain.slug}: options must not be empty`).toBeGreaterThan(0);
          }
          expect(Number.isInteger(q.correct) && q.correct >= 0 && q.correct < 4, `${domain.slug}: correct index out of range`).toBe(true);
        }
        expect(q.explanation.length, `${domain.slug}: explanation must not be empty`).toBeGreaterThan(0);
        expect(q.time_limit_seconds, `${domain.slug}: time limit must be positive`).toBeGreaterThan(0);
        const dimKeys = Object.keys(q.dims);
        expect(dimKeys.length, `${domain.slug}: every item must measure >= 1 R1 dimension`).toBeGreaterThanOrEqual(1);
        for (const key of dimKeys) {
          expect(validDims.has(key), `${domain.slug}: '${key}' is not a valid R1 dimension`).toBe(true);
          expect(q.dims[key as keyof typeof q.dims]!, `${domain.slug}: dimension weights must be positive`).toBeGreaterThan(0);
        }
      }
    }
  });

  it('does not reuse question prompts within a domain', () => {
    for (const domain of SEED_DOMAINS) {
      const prompts = domain.questions.map((q) => q.prompt);
      expect(new Set(prompts).size, `${domain.slug} prompts must be unique`).toBe(prompts.length);
    }
  });

  it('every skill is covered by its question bank (no uncovered skills)', () => {
    for (const domain of SEED_DOMAINS) {
      const covered = new Set(domain.questions.map((q) => q.skill_code));
      const uncovered = domain.skills.map((s) => s.code).filter((c) => !covered.has(c));
      expect(uncovered, `${domain.slug} has uncovered skills`).toEqual([]);
    }
  });
});

describe('R1 seed content — operational coverage', () => {
  it('classifies every domain as operationally complete (real bank, >= 2 bands, all skills covered)', () => {
    for (const domain of SEED_DOMAINS) {
      const { status, detail } = classifyCoverageFromRecords(
        domain.skills.map((s) => s.code),
        domain.questions.map((q) => ({ skill_code: q.skill_code, difficulty: q.difficulty }))
      );
      expect(status, `${domain.slug}: ${detail}`).toBe('complete');
    }
  });
});

describe('R1 seed prerequisites', () => {
  it('prerequisite keys and values are real skill codes of the same domain', () => {
    for (const domain of SEED_DOMAINS) {
      const map = SEED_PREREQUISITES[domain.slug] ?? {};
      const codes = new Set(domain.skills.map((s) => s.code));
      for (const [skill, prereqs] of Object.entries(map)) {
        expect(codes.has(skill), `${domain.slug}: unknown prerequisite key '${skill}'`).toBe(true);
        for (const prereq of prereqs) {
          expect(codes.has(prereq), `${domain.slug}: '${skill}' references unknown skill '${prereq}'`).toBe(true);
          expect(prereq, `${domain.slug}: self-prerequisite on '${skill}'`).not.toBe(skill);
        }
      }
    }
  });

  it('prerequisite graphs are acyclic', () => {
    for (const domain of SEED_DOMAINS) {
      const map = SEED_PREREQUISITES[domain.slug] ?? {};
      const visiting = new Set<string>();
      const visited = new Set<string>();
      const visit = (code: string) => {
        if (visiting.has(code)) throw new Error(`${domain.slug}: cycle at '${code}'`);
        if (visited.has(code)) return;
        visiting.add(code);
        for (const prereq of map[code] ?? []) visit(prereq);
        visiting.delete(code);
        visited.add(code);
      };
      for (const code of domain.skills.map((s) => s.code)) visit(code);
    }
  });

  it('the registry exposes exactly the seed prerequisite graph for every domain', () => {
    for (const slug of SEED_DOMAINS.map((d) => d.slug)) {
      expect(getDomainSpec(slug)?.prerequisites ?? {}).toEqual(SEED_PREREQUISITES[slug] ?? {});
    }
  });
});

describe('R1 seed migration regression', () => {
  it('the committed migration 0005 is exactly what the generator produces (no drift)', () => {
    const committed = readFileSync(COMMITTED_MIGRATION, 'utf8').replace(/\r\n/g, '\n');
    expect(buildR1ContentMigration()).toBe(committed);
  });

  it('migration 0005 carries the full content: 40 domains, 332 skills, 1660 questions (1620 MC + 40 free_text)', () => {
    const sql = buildR1ContentMigration();
    const mcRows = (sql.match(/'multiple_choice'/g) ?? []).length;
    const ftRows = (sql.match(/'free_text'/g) ?? []).length;
    const skillRows = (sql.match(/ON CONFLICT \(domain_id, code\) DO NOTHING;/g) ?? []).length;
    expect(mcRows).toBe(1620);
    expect(ftRows).toBe(40);
    expect(mcRows + ftRows).toBe(1660);
    expect(skillRows).toBe(1);
    expect(sql).toContain('ALTER TABLE public.r1_assessment_questions DROP CONSTRAINT IF EXISTS r1_q_domain_skill_unique');
    expect(sql).toContain("ADD CONSTRAINT r1_q_domain_skill_unique UNIQUE (domain_id, skill_code, difficulty)");
    expect(sql).toContain('ON CONFLICT (domain_id, skill_code, difficulty) DO NOTHING');
  });

  it('seed question banks match the totals: 60 per core domain, 40 per new domain', () => {
    const core = new Set(['mathematics', 'physics', 'chemistry']);
    let total = 0;
    for (const domain of SEED_DOMAINS) {
      const expected = core.has(domain.slug) ? 60 : 40;
      expect(domain.questions.length, `${domain.slug} question count`).toBe(expected);
      total += domain.questions.length;
    }
    expect(total).toBe(1660);
  });
});

describe('R1 migration 0007 regression (review workflow)', () => {
  const COMMITTED_REVIEW = new URL(
    '../../../../supabase/migrations/20260814000007_r1_diagnostic_review.sql',
    import.meta.url
  );

  it('the committed migration 0007 is exactly what the generator produces (no drift)', () => {
    const committed = readFileSync(COMMITTED_REVIEW, 'utf8').replace(/\r\n/g, '\n');
    expect(buildR1ReviewMigration()).toBe(committed);
  });

  it('converts exactly 40 IMPOSSIBLE items to human_review — one per domain', () => {
    const sql = buildR1ReviewMigration();
    const conversions = (sql.match(/grading_mode = 'human_review'/g) ?? []).length;
    expect(conversions).toBe(40);
    const uniqueSkills = new Set(
      [...sql.matchAll(/AND q\.skill_code = '([^']+)'/g)].map((m) => m[1])
    );
    expect(uniqueSkills.size).toBe(40);
    expect((sql.match(/AND q\.difficulty = 5/g) ?? []).length).toBe(40);
    expect((sql.match(/AND q\.is_active = TRUE/g) ?? []).length).toBe(40);
  });

  it('adds the review schema: nullable is_correct, review trail, form ids, index, RLS', () => {
    const sql = buildR1ReviewMigration();
    expect(sql).toContain('ALTER COLUMN is_correct DROP NOT NULL');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS review_status VARCHAR(20) NOT NULL DEFAULT \'pending\'');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS review_note TEXT');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS reviewer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS question_ids JSONB');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS grading_mode VARCHAR(20) NOT NULL DEFAULT \'auto\'');
    expect(sql).toContain('CREATE INDEX IF NOT EXISTS idx_r1_responses_review_status');
    expect(sql).toContain('CREATE POLICY r1_responses_staff_review');
    expect(sql).toContain('public.is_admin() OR public.is_teacher()');
  });

  it('every free_text seed question is covered by a conversion in 0007', () => {
    const sql = buildR1ReviewMigration();
    const covered = new Set([...sql.matchAll(/AND q\.skill_code = '([^']+)'/g)].map((m) => m[1]));
    for (const domain of SEED_DOMAINS) {
      for (const q of domain.questions.filter((x) => x.question_type === 'free_text')) {
        expect(covered.has(q.skill_code), `${domain.slug}/${q.skill_code} missing conversion`).toBe(true);
        expect(sql).toContain(q.rubric.slice(0, 40));
      }
    }
  });
});

describe('R1 migration 0005 SQL escaping regression', () => {
  const committed = readFileSync(COMMITTED_MIGRATION, 'utf8').replace(/\r\n/g, '\n');

  it('every line has an even number of single quotes (no literal terminates early)', () => {
    const oddLines = committed
      .split('\n')
      .map((line, i) => ({ line, i, count: (line.match(/'/g) ?? []).length }))
      .filter(({ count }) => count % 2 === 1);
    expect(oddLines.map(({ i }) => i + 1), 'lines with an unescaped apostrophe').toEqual([]);
  });

  it('SQL string literals are never broken by a lone apostrophe (lexical scan)', () => {
    // Literal-aware scan: inside a '...' literal every quote must be doubled
    // (''); a lone quote either closes the literal or (if more text follows
    // that was meant to be inside it) indicates an unescaped apostrophe.
    const lines = committed.split('\n');
    let state: 'code' | 'comment' | 'literal' = 'code';
    let literalStartLine = -1;
    const violations: string[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let j = 0;
      while (j < line.length) {
        const c = line[j];
        const next = line[j + 1];
        if (state === 'code') {
          if (c === '-' && next === '-') { state = 'comment'; j += 2; continue; }
          if (c === "'") { state = 'literal'; literalStartLine = i; j += 1; continue; }
          j += 1; continue;
        }
        if (state === 'comment') {
          j = line.length; continue;
        }
        if (c === "'") {
          if (next === "'") { j += 2; continue; }
          state = 'code'; j += 1; continue;
        }
        j += 1;
      }
      if (state === 'comment') state = 'code';
    }
    if (state === 'literal') violations.push(`unterminated literal starting at line ${literalStartLine + 1}`);
    expect(violations).toEqual([]);
  });

  it('every seeded question survives the SQL escape round-trip (content preserved verbatim)', () => {
    const esc = (s: string) => s.replace(/'/g, "''");
    for (const domain of SEED_DOMAINS) {
      for (const q of domain.questions) {
        const rowChecks = [
          esc(q.prompt),
          JSON.stringify(q.options).replace(/'/g, "''"),
          esc(q.explanation),
        ];
        for (const literal of rowChecks) {
          expect(committed.includes(`'${literal}'`), `${domain.slug}/${q.skill_code}#${q.difficulty}: escaped literal missing from migration`).toBe(true);
        }
      }
    }
  });

  it('escaped JSON stays valid JSON after PostgreSQL unescaping', () => {
    // Unescape '' -> ' inside the options JSONB literal and parse it; the
    // parsed value must equal the authored options array exactly.
    for (const domain of SEED_DOMAINS) {
      for (const q of domain.questions) {
        const escaped = JSON.stringify(q.options).replace(/'/g, "''");
        expect(JSON.parse(escaped.replace(/''/g, "'")), `${domain.slug}/${q.skill_code}#${q.difficulty}: JSON corrupted by escaping`).toEqual(q.options);
      }
    }
  });
});