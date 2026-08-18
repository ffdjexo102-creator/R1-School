-- ============================================================================
-- 20260816000007_fix_tower_next_exercise_ambiguity.sql
-- Fix: tower_next_exercise failed with 42702 "column reference "current_floor"
-- is ambiguous" — the unqualified SELECT columns collided with the RETURNS
-- TABLE output column names (current_floor / highest_floor / tower_xp).
-- The columns are now qualified with the source table. Function behavior is
-- otherwise identical to 20260816000006.
-- ============================================================================

BEGIN;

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
  level                SMALLINT)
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
        v_level       AS level;
END;
$$;

GRANT EXECUTE ON FUNCTION public.tower_next_exercise(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.tower_next_exercise(UUID) FROM PUBLIC;

COMMIT;
