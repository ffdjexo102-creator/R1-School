import { SEED_DOMAINS } from './index.ts';
import type { R1SeedDomain } from './types.ts';

/**
 * Pure SQL builder: turns the TypeScript seed content into the committed
 * migrations (20260814000005 content + 20260814000007 review schema). Kept
 * dependency-free and side-effect-free so both the CLI and the seed
 * validation suite consume exactly the same output.
 */

/** Escape a SQL string literal (standard_conforming_strings on). */
const sqlStr = (value: string): string => `'${value.replace(/'/g, "''")}'`;

/**
 * JSONB literal. `JSON.stringify` emits only double-quoted JSON syntax, but
 * JSON string CONTENT may itself contain apostrophes (e.g. an option label
 * "force's direction"); those must be doubled like any other SQL string
 * literal content, or the literal terminates early. After PostgreSQL unescapes
 * `''` -> `'`, the JSON text is unchanged and still valid JSON.
 */
const jsonbLit = (value: unknown): string =>
  `'${JSON.stringify(value).replace(/'/g, "''")}'`;

const slugLookup = (slug: string): string => `(SELECT id FROM d WHERE slug = '${slug}')`;

function stageValues(domain: R1SeedDomain): string[] {
  return domain.stages.map(
    (stage) =>
      `${slugLookup(domain.slug)}, ${stage.stage_number}, ${sqlStr(stage.title)}, ${sqlStr(stage.description)}`
  );
}

function skillValues(domain: R1SeedDomain): string[] {
  return domain.skills.map(
    (skill) =>
      `${slugLookup(domain.slug)}, ${skill.stage_number}, ${skill.level_number}, ${sqlStr(skill.code)}, ${sqlStr(skill.name)}, ${sqlStr(skill.description)}`
  );
}

function questionValues(domain: R1SeedDomain): string[] {
  const skillByCode = new Map(domain.skills.map((skill) => [skill.code, skill]));
  return domain.questions.map((question) => {
    const skill = skillByCode.get(question.skill_code);
    if (!skill) {
      throw new Error(
        `[${domain.slug}] question references unknown skill '${question.skill_code}'`
      );
    }
    const metadata = {
      time_limit_seconds: question.time_limit_seconds,
      dimensions: question.dims,
    };
    const isFreeText = question.question_type === 'free_text';
    const questionType = isFreeText ? 'free_text' : 'multiple_choice';
    // IMPOSSIBLE (free_text) items carry their grading rubric in
    // correct_answer; it is stripped from every client payload server-side.
    const correct = isFreeText ? question.rubric : String(question.correct);
    return (
      `${slugLookup(domain.slug)}, ${skill.stage_number}, ${skill.level_number}, ` +
      `${sqlStr(question.skill_code)}, ${question.difficulty}, '${questionType}', ` +
      `${sqlStr(question.prompt)}, ${jsonbLit(question.options)}, ` +
      `${jsonbLit(correct)}, ${sqlStr(question.explanation)}, ` +
      `${jsonbLit(metadata)}`
    );
  });
}

export function buildR1ContentMigration(levelsPerStage = 4): string {
  return `-- ============================================================================
-- 20260814000005 — R1 diagnostic content: 40 domains, full difficulty ladders
--
-- Generated from src/lib/r1/seed (single source of truth). Do not edit by hand;
-- re-run: node scripts/generate-r1-domain-seed.ts
--
--  - Widens the question uniqueness constraint to (domain_id, skill_code,
--    difficulty) so every skill carries the full 1..5 ladder. The original
--    (domain_id, skill_code) uniqueness already proved the per-skill
--    difficulties were distinct, so widening never loses data.
--  - Seeds stages, levels, skills and question banks for all 40 canonical
--    domains. Every insert is idempotent (ON CONFLICT ... DO NOTHING), so the
--    migration is safely rerunnable and never disturbs existing rows —
--    including the 36 questions already live from migration 0001.
--  - Each domain IMPOSSIBLE tier (difficulty 5, capstone skill) is authored
--    as a FREE-TEXT item whose rubric lives in correct_answer and is never
--    exposed to the client; migration 0007 flips these to grading_mode
--    'human_review' and adds the review workflow columns.
-- ============================================================================

-- 1. Constraint widening (rerunnable: drop any prior form, re-add widened).
ALTER TABLE public.r1_assessment_questions DROP CONSTRAINT IF EXISTS r1_q_domain_skill_unique;
ALTER TABLE public.r1_assessment_questions
    ADD CONSTRAINT r1_q_domain_skill_unique UNIQUE (domain_id, skill_code, difficulty);

-- 2. Stages
WITH d AS (SELECT id, slug FROM public.r1_domains)
INSERT INTO public.r1_domain_stages (domain_id, stage_number, title, description) VALUES
${SEED_DOMAINS.flatMap(stageValues).map((row) => `(${row})`).join(',\n')}
ON CONFLICT (domain_id, stage_number) DO NOTHING;

-- 3. Levels (1..${levelsPerStage} per stage, matching the core-domain convention)
WITH d AS (SELECT id, slug FROM public.r1_domains)
INSERT INTO public.r1_domain_levels (domain_id, stage_number, level_number, title, description)
SELECT dd.id, s.stage_number, lv, lv || '.', 'Level ' || lv || ' within stage ' || s.stage_number
FROM d dd
JOIN public.r1_domain_stages s ON s.domain_id = dd.id
CROSS JOIN generate_series(1, ${levelsPerStage}) AS lv
ON CONFLICT DO NOTHING;

-- 4. Skills
WITH d AS (SELECT id, slug FROM public.r1_domains)
INSERT INTO public.r1_domain_skills (domain_id, stage_number, level_number, code, name, description) VALUES
${SEED_DOMAINS.flatMap(skillValues).map((row) => `(${row})`).join(',\n')}
ON CONFLICT (domain_id, code) DO NOTHING;

-- 5. Diagnostic question banks (multiple_choice: correct_answer stores the
-- option index as a JSON string, matching the 0001 convention; free_text:
-- correct_answer stores the grading rubric). scoring_metadata carries the
-- time budget and R1 dimension weights per item.
WITH d AS (SELECT id, slug FROM public.r1_domains)
INSERT INTO public.r1_assessment_questions
    (domain_id, stage_number, level_number, skill_code, difficulty, question_type, prompt, options, correct_answer, explanation, scoring_metadata)
VALUES
${SEED_DOMAINS.flatMap(questionValues).map((row) => `(${row})`).join(',\n')}
ON CONFLICT (domain_id, skill_code, difficulty) DO NOTHING;

-- 6. Registry coverage flag: with real banks in place, every domain is
-- operationally complete. The engine still computes coverage from live
-- records (coverage.ts); this keeps the registry config honest and matches
-- the pattern migration 0004 used for the three core domains.
UPDATE public.r1_domains
SET config = jsonb_set(config, '{assessment_coverage}', '"complete"')
WHERE slug IN (
${SEED_DOMAINS.map((domain) => `    '${domain.slug}'`).join(',\n')}
);
` + '\n';
}

/** Per-domain conversion statements for the IMPOSSIBLE (free_text) tier. */
function impossibleConversions(): string {
  return SEED_DOMAINS.map((domain) => {
    const freeText = domain.questions.filter((x) => x.question_type === 'free_text');
    if (freeText.length === 0) return '';
    return freeText
      .map((question) => {
        const cognitiveTarget = question.cognitive_target ?? 'impossible-tier reasoning';
        return `-- ${domain.slug}: IMPOSSIBLE tier (${question.skill_code})
UPDATE public.r1_assessment_questions q
SET question_type = 'free_text',
    options = '[]'::jsonb,
    correct_answer = ${jsonbLit(question.rubric)},
    grading_mode = 'human_review',
    cognitive_target = ${sqlStr(cognitiveTarget)},
    prompt = ${sqlStr(question.prompt)},
    explanation = 'Human-graded item — see rubric.',
    scoring_metadata = ${jsonbLit({
      time_limit_seconds: question.time_limit_seconds,
      dimensions: question.dims,
    })}
FROM public.r1_domains d
WHERE d.id = q.domain_id
  AND d.slug = '${domain.slug}'
  AND q.skill_code = '${question.skill_code}'
  AND q.difficulty = 5
  AND q.is_active = TRUE;
`;
      })
      .join('\n');
  }).join('\n');
}

export function buildR1ReviewMigration(): string {
  return `-- ============================================================================
-- 20260814000007 — R1 diagnostic review workflow + IMPOSSIBLE-tier grading
--
-- Generated from src/lib/r1/seed (single source of truth). Do not edit by hand;
-- re-run: node scripts/generate-r1-domain-seed.ts
--
-- 1. Questions: adds grading_mode + cognitive_target. Every domain
--    IMPOSSIBLE (free_text, difficulty 5) item is flipped to grading_mode
--    'human_review' — the engine NEVER auto-grades it (spec Parts 5, 7, 24).
-- 2. Attempts: persists the canonical five-question diagnostic form
--    (question_ids) so refresh/resume/submit always use the same form.
-- 3. Responses: is_correct becomes nullable (pending review); adds the
--    auditable review trail (review_status, review_note, reviewer_id,
--    reviewed_at). Auto-graded items carry their verdict immediately;
--    free-text items enter the queue as 'pending'.
-- 4. RLS: teachers/admins may UPDATE responses ONLY through the review
--    fields (verdict + note + reviewer + timestamp).
--
-- Rerunnable: every statement is guarded/idempotent.
-- ============================================================================

-- 1. Question schema -----------------------------------------------------------
ALTER TABLE public.r1_assessment_questions
    ADD COLUMN IF NOT EXISTS grading_mode VARCHAR(20) NOT NULL DEFAULT 'auto'
        CHECK (grading_mode IN ('auto', 'human_review'));
ALTER TABLE public.r1_assessment_questions
    ADD COLUMN IF NOT EXISTS cognitive_target VARCHAR(120);

COMMENT ON COLUMN public.r1_assessment_questions.grading_mode IS
'auto = deterministic server grading; human_review = free-text item graded by a teacher/admin (never auto-graded).';
COMMENT ON COLUMN public.r1_assessment_questions.cognitive_target IS
'What the item observes: knowledge recall, multi-step reasoning, transfer, design, proof…';

-- 2. Attempts: the canonical five-question diagnostic form ---------------------
ALTER TABLE public.r1_assessment_attempts
    ADD COLUMN IF NOT EXISTS question_ids JSONB;

COMMENT ON COLUMN public.r1_assessment_attempts.question_ids IS
'Question ids of the attempt''s five-item diagnostic form (one per tier 1..5).';

-- 3. Response review trail -----------------------------------------------------
ALTER TABLE public.r1_assessment_responses
    ALTER COLUMN is_correct DROP NOT NULL;

ALTER TABLE public.r1_assessment_responses
    ADD COLUMN IF NOT EXISTS review_status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (review_status IN ('pending', 'reviewed_correct', 'reviewed_incorrect', 'reviewed_partial'));
ALTER TABLE public.r1_assessment_responses
    ADD COLUMN IF NOT EXISTS review_note TEXT;
ALTER TABLE public.r1_assessment_responses
    ADD COLUMN IF NOT EXISTS reviewer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.r1_assessment_responses
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

COMMENT ON COLUMN public.r1_assessment_responses.is_correct IS
'NULL while a human-review (free-text) answer awaits a teacher/admin verdict.';
COMMENT ON COLUMN public.r1_assessment_responses.review_status IS
'pending | reviewed_correct | reviewed_incorrect | reviewed_partial — auditable diagnostic evidence.';

CREATE INDEX IF NOT EXISTS idx_r1_responses_review_status
    ON public.r1_assessment_responses (review_status) WHERE review_status = 'pending';

-- 4. IMPOSSIBLE-tier conversion (40 domains, one item each) ---------------------
-- Converts the canonical difficulty-5 item of each domain's capstone skill to
-- a free-text, human-review challenge. Idempotent: repeated runs converge.
-- (Fresh databases already carry the free_text rows from migration 0005;
-- applied databases have their existing multiple_choice row converted.)
${impossibleConversions()}
-- 5. RLS: staff review updates (verdict + note + reviewer + timestamp only) ---
DROP POLICY IF EXISTS r1_responses_staff_review ON public.r1_assessment_responses;
CREATE POLICY r1_responses_staff_review ON public.r1_assessment_responses
    FOR UPDATE TO authenticated
    USING (public.is_admin() OR public.is_teacher())
    WITH CHECK (
        (public.is_admin() OR public.is_teacher())
        AND review_status IN ('reviewed_correct', 'reviewed_incorrect', 'reviewed_partial')
        AND reviewer_id IS NOT NULL
        AND reviewed_at IS NOT NULL
    );
` + '\n';
}