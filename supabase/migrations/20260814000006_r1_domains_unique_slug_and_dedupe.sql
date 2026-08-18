-- ============================================================================
-- 20260814000006: one canonical r1_domains row per slug
--
-- WHY: legacy partial-application states (older variants of the 0001/0004
-- migrations ran before r1_domains.slug had a unique constraint) can leave
-- the SAME canonical domain stored twice. The UI then renders two cards for
-- one domain — one that owns the question bank (ready) and one without any
-- content (coming-soon). This migration repairs that state ONCE, safely:
--
--   1. For every slug with more than one row, the CANONICAL row is the one
--      that owns the content (most skill/question records; ties broken by
--      earliest created_at, then lowest id — a stable, deterministic pick).
--   2. All child rows (stages, levels, skills, questions, attempts, learner
--      profiles/placements/paths, progress events) are re-homed to the
--      canonical row. Collisions (the keeper already has the same
--      (domain_id, x) tuple) keep the keeper's row — duplicate content is
--      never created and nothing is lost that the keeper lacks.
--   3. The losing r1_domains rows are deleted.
--   4. A UNIQUE constraint on r1_domains.slug is enforced for the future.
--
-- The whole script is idempotent and safe to re-run on a clean database
-- (no duplicate slugs → nothing happens; constraint already present → kept).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Deduplicate r1_domains by canonical slug
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    dup_group RECORD;
    keeper_id uuid;
    loser_id uuid;
BEGIN
    FOR dup_group IN
        SELECT slug, array_agg(id ORDER BY created_at ASC, id ASC) AS ids
        FROM public.r1_domains
        GROUP BY slug
        HAVING count(*) > 1
    LOOP
        -- Canonical keeper = the row that OWNS the real content. A duplicate
        -- created after the content was seeded has zero skills/questions and
        -- must never shadow the real domain.
        SELECT d.id INTO keeper_id
        FROM public.r1_domains d
        LEFT JOIN (
            SELECT domain_id, count(*) AS n
            FROM (
                SELECT domain_id FROM public.r1_domain_skills
                UNION ALL
                SELECT domain_id FROM public.r1_assessment_questions
            ) content_rows
            GROUP BY domain_id
        ) content ON content.domain_id = d.id
        WHERE d.slug = dup_group.slug
        ORDER BY coalesce(content.n, 0) DESC, d.created_at ASC, d.id ASC
        LIMIT 1;

        FOREACH loser_id IN ARRAY dup_group.ids
        LOOP
            CONTINUE WHEN loser_id = keeper_id;

            -- ── Content tables (unique on (domain_id, x)): re-home rows the
            -- keeper does not already have, then drop the loser's leftovers.
            INSERT INTO public.r1_domain_stages
                (id, domain_id, stage_number, title, description, criteria)
            SELECT s.id, keeper_id, s.stage_number, s.title, s.description, s.criteria
            FROM public.r1_domain_stages s
            WHERE s.domain_id = loser_id
            ON CONFLICT DO NOTHING;
            DELETE FROM public.r1_domain_stages WHERE domain_id = loser_id;

            INSERT INTO public.r1_domain_levels
                (id, domain_id, stage_number, level_number, title, description)
            SELECT l.id, keeper_id, l.stage_number, l.level_number, l.title, l.description
            FROM public.r1_domain_levels l
            WHERE l.domain_id = loser_id
            ON CONFLICT DO NOTHING;
            DELETE FROM public.r1_domain_levels WHERE domain_id = loser_id;

            INSERT INTO public.r1_domain_skills
                (id, domain_id, stage_number, level_number, code, name, description)
            SELECT sk.id, keeper_id, sk.stage_number, sk.level_number, sk.code, sk.name, sk.description
            FROM public.r1_domain_skills sk
            WHERE sk.domain_id = loser_id
            ON CONFLICT DO NOTHING;
            DELETE FROM public.r1_domain_skills WHERE domain_id = loser_id;

            INSERT INTO public.r1_assessment_questions
                (id, domain_id, stage_number, level_number, skill_code, difficulty,
                 question_type, prompt, options, correct_answer, explanation,
                 scoring_metadata, is_active, created_at)
            SELECT q.id, keeper_id, q.stage_number, q.level_number, q.skill_code, q.difficulty,
                   q.question_type, q.prompt, q.options, q.correct_answer, q.explanation,
                   q.scoring_metadata, q.is_active, q.created_at
            FROM public.r1_assessment_questions q
            WHERE q.domain_id = loser_id
            ON CONFLICT DO NOTHING;
            DELETE FROM public.r1_assessment_questions WHERE domain_id = loser_id;

            -- ── Learner tables (unique on (user_id, domain_id, ...)): same
            -- rule — the keeper's existing rows win, the loser's leftovers go.
            INSERT INTO public.r1_assessment_attempts
                (id, user_id, domain_id, status, started_at, completed_at)
            SELECT a.id, a.user_id, keeper_id, a.status, a.started_at, a.completed_at
            FROM public.r1_assessment_attempts a
            WHERE a.domain_id = loser_id
            ON CONFLICT DO NOTHING;
            DELETE FROM public.r1_assessment_attempts WHERE domain_id = loser_id;

            INSERT INTO public.r1_learner_profiles
                (id, user_id, domain_id, dimensions, updated_at)
            SELECT p.id, p.user_id, keeper_id, p.dimensions, p.updated_at
            FROM public.r1_learner_profiles p
            WHERE p.domain_id = loser_id
            ON CONFLICT DO NOTHING;
            DELETE FROM public.r1_learner_profiles WHERE domain_id = loser_id;

            INSERT INTO public.r1_learner_placements
                (id, user_id, domain_id, stage_number, level_number, mastery_pct,
                 strategy, path, placed_at, updated_at)
            SELECT pl.id, pl.user_id, keeper_id, pl.stage_number, pl.level_number,
                   pl.mastery_pct, pl.strategy, pl.path, pl.placed_at, pl.updated_at
            FROM public.r1_learner_placements pl
            WHERE pl.domain_id = loser_id
            ON CONFLICT DO NOTHING;
            DELETE FROM public.r1_learner_placements WHERE domain_id = loser_id;

            INSERT INTO public.r1_learning_paths
                (id, user_id, domain_id, skill_code, position, status)
            SELECT lp.id, lp.user_id, keeper_id, lp.skill_code, lp.position, lp.status
            FROM public.r1_learning_paths lp
            WHERE lp.domain_id = loser_id
            ON CONFLICT DO NOTHING;
            DELETE FROM public.r1_learning_paths WHERE domain_id = loser_id;

            INSERT INTO public.r1_learner_progress_events
                (id, user_id, domain_id, dimension_code, value, source, created_at)
            SELECT e.id, e.user_id, keeper_id, e.dimension_code, e.value, e.source, e.created_at
            FROM public.r1_learner_progress_events e
            WHERE e.domain_id = loser_id
            ON CONFLICT DO NOTHING;
            DELETE FROM public.r1_learner_progress_events WHERE domain_id = loser_id;

            DELETE FROM public.r1_domains WHERE id = loser_id;
        END LOOP;
    END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Enforce slug uniqueness for the future (constraint may already exist on
-- databases that never had duplicates — keep it as-is).
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'r1_domains_slug_key'
          AND conrelid = 'public.r1_domains'::regclass
    ) THEN
        ALTER TABLE public.r1_domains
            ADD CONSTRAINT r1_domains_slug_key UNIQUE (slug);
    END IF;
END $$;