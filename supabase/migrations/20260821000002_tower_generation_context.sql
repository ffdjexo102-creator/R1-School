-- ============================================================================
-- 20260821000002_tower_generation_context.sql
-- Infinite Tower — generation intelligence context (additive).
--
-- WHY: exercise generation had NO memory. The LLM free-associated per call,
-- so a student could receive near-identical questions repeatedly and weak
-- areas were never reinforced. This extends tower_next_exercise (the single
-- authoritative plan read) to also return:
--
--   recent_questions JSONB — the student's last 6 exercises on this tower
--     [{q, t, k}] = question text, title, answer-key type (newest first),
--     used for proactive anti-repetition steering AND deterministic
--     duplicate fingerprinting before persisting.
--
--   recent_misses JSONB — up to 3 DISTINCT recently-incorrect questions
--     [{q, t}], used to regenerate a DIFFERENT question on the same learning
--     objective (weak-area reinforcement without repetition).
--
-- SAFETY: additive columns only; identical grants; SECURITY DEFINER unchanged;
-- qualified column references per 20260816000007. No base-table grant or RLS
-- change. Answer keys are NEVER included in either payload.
-- ============================================================================

BEGIN;

-- Postgres cannot change an overloaded-in-place return type via CREATE OR
-- REPLACE: the function must be dropped first. Safe — the only consumer is
-- the Tower generation route calling the RPC dynamically, and this migration
-- recreates it identically plus two additive JSONB columns.
DROP FUNCTION IF EXISTS public.tower_next_exercise(UUID);

CREATE OR REPLACE FUNCTION public.tower_next_exercise(p_tower_id UUID)
RETURNS TABLE (
  tower_id             UUID,
  tower_slug           TEXT,
  tower_name           TEXT,
  tower_description    TEXT,
  floor                INT,
  difficulty           TEXT,
  exercise_index       INT,
  solved_on_floor      INT,
  exercises_per_floor  INT,
  current_floor        INT,
  highest_floor        INT,
  tower_xp             BIGINT,
  stage                SMALLINT,
  level                SMALLINT,
  recent_questions     JSONB,
  recent_misses        JSONB)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user          UUID := auth.uid();
    v_tower         RECORD;
    v_prog          RECORD;
    v_per_floor     INT;
    v_floor         INT;
    v_exer_count    INT;
    v_solved        INT;
    v_stage         SMALLINT;
    v_level         SMALLINT;
    v_recent        JSONB;
    v_misses        JSONB;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.towers WHERE id = p_tower_id) THEN
        RAISE EXCEPTION 'Unknown tower' USING ERRCODE = '22023';
    END IF;
    SELECT id, slug, name, description INTO v_tower FROM public.towers WHERE id = p_tower_id;

    SELECT public.tower_progress.current_floor,
           public.tower_progress.highest_floor,
           public.tower_progress.tower_xp,
           public.tower_progress.exercises_solved
      INTO v_prog
      FROM public.tower_progress
     WHERE student_id = v_user AND public.tower_progress.tower_id = p_tower_id;
    IF NOT FOUND THEN
        v_prog.current_floor := 1;
        v_prog.highest_floor := 0;
        v_prog.tower_xp     := 0;
        v_prog.exercises_solved := 0;
    END IF;

    v_per_floor := COALESCE((tower_cfg('tower_progression_v2')->>'exercises_per_floor')::int, 5);
    v_floor     := COALESCE(v_prog.current_floor, 1);

    SELECT COUNT(*),
           COUNT(*) FILTER (WHERE status = 'solved')
      INTO v_exer_count, v_solved
      FROM public.tower_exercises
     WHERE student_id = v_user
       AND public.tower_exercises.tower_id = p_tower_id
       AND public.tower_exercises.floor = v_floor;

    SELECT s.stage, s.level INTO v_stage, v_level
      FROM public.tower_stage_level(COALESCE(v_prog.tower_xp, 0)) AS s;

    -- Anti-repetition memory: the last 6 papers on this tower (any floor).
    -- Question text is truncated to keep the payload compact.
    SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) INTO v_recent
      FROM (
        SELECT jsonb_build_object(
                 'q', LEFT(ex.prompt->>'question', 160),
                 't', LEFT(COALESCE(ex.prompt->>'title', ''), 80),
                 'k', ex.answer_key->>'type'
               ) AS x
        FROM public.tower_exercises ex
        WHERE ex.student_id = v_user
          AND ex.tower_id = p_tower_id
        ORDER BY ex.created_at DESC
        LIMIT 6
      ) recent_agg;

    -- Weak-area memory: up to 3 DISTINCT recently-missed questions on this
    -- tower — steer regeneration toward the SAME objective, DIFFERENT paper.
    SELECT COALESCE(jsonb_agg(DISTINCT x), '[]'::jsonb) INTO v_misses
      FROM (
        SELECT jsonb_build_object(
                 'q', LEFT(ex.prompt->>'question', 160),
                 't', LEFT(COALESCE(ex.prompt->>'title', ''), 80)
               ) AS x
        FROM public.tower_attempts a
        JOIN public.tower_exercises ex ON ex.id = a.exercise_id
        WHERE a.student_id = v_user
          AND a.tower_id = p_tower_id
          AND a.is_correct = FALSE
        ORDER BY a.created_at DESC
        LIMIT 3
      ) misses_agg;

    RETURN QUERY SELECT
        v_tower.id    AS tower_id,
        v_tower.slug  AS tower_slug,
        v_tower.name  AS tower_name,
        v_tower.description AS tower_description,
        v_floor       AS floor,
        public.floor_difficulty(v_floor) AS difficulty,
        (v_exer_count + 1)  AS exercise_index,
        v_solved      AS solved_on_floor,
        v_per_floor   AS exercises_per_floor,
        COALESCE(v_prog.current_floor, 1)  AS current_floor,
        COALESCE(v_prog.highest_floor, 0)  AS highest_floor,
        COALESCE(v_prog.tower_xp, 0)       AS tower_xp,
        v_stage       AS stage,
        v_level       AS level,
        v_recent      AS recent_questions,
        v_misses      AS recent_misses;
END;
$$;

GRANT EXECUTE ON FUNCTION public.tower_next_exercise(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.tower_next_exercise(UUID) FROM PUBLIC;

COMMIT;
