-- ============================================================================
-- R1 UNIVERSITY — INFINITE TOWER: server-authoritative progression rewrite
-- ----------------------------------------------------------------------------
-- WHY: the original 20260816000002 let the browser choose `floor`/`difficulty`
-- and advanced the floor on EVERY correct answer (1 exercise per floor). Both
-- violate the product spec:
--   - floor & difficulty must be SERVER-DERIVED (no client trust),
--   - a Floor requires ~5 solved exercises before it unlocks the next one,
--   - generation must never 500 and must never let a Floor-1 user reach Floor 10.
--
-- This migration adds the source of truth, then rewrites the two write RPCs so
-- the backend is authoritative. It NEVER touches 0002 (historical). CREATE OR
-- REPLACE preserves the authenticated EXECUTE grants; we re-grant explicitly.
--
-- New/rewritten objects:
--   * config  tower_config('tower_progression_v2')  {exercises_per_floor, bands}
--   * fn      public.floor_difficulty(INT)           -> TEXT  (stable, secured)
--   * fn      public.tower_next_exercise(UUID)       -> row   (server-derived plan)
--   * fn*     public.tower_generated_exercise(...)   -> tightened anti-cheat
--   * fn*     public.tower_submit_answer(...)        -> 5-per-floor unlock
--   * view*   public.view_my_tower_progress          -> +solved/difficulty fields
--   * RESET   tower_progress.{current_floor,highest_floor} (old 1-solve-per-floor
--             data has no 5-solve floor; everyone restarts cleanly on floor 1)
-- * fn* = SECURITY DEFINER; all writes remain RPC-only; RLS unchanged.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Centralized progression config (read by floor_difficulty + progression).
--    exercises_per_floor: solved exercises required on a floor to unlock the next.
--    floor_difficulty_bands: floor -> difficulty ladder (monotonic, configurable).
-- ---------------------------------------------------------------------------
INSERT INTO public.tower_config (key, value) VALUES
    ('tower_progression_v2', '{
        "exercises_per_floor": 5,
        "floor_difficulty_bands": [
            {"min_floor": 1,    "difficulty": "GUIDED"},
            {"min_floor": 5,    "difficulty": "EASY"},
            {"min_floor": 10,   "difficulty": "MEDIUM"},
            {"min_floor": 20,   "difficulty": "HARD"},
            {"min_floor": 1000, "difficulty": "IMPOSSIBLE"}
        ]
    }'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

-- ---------------------------------------------------------------------------
-- 2. floor_difficulty(floor): the ONE ladder. Floors 1-4 stay GUIDED (matches the
--    offline starter pool + START rule), 5-9 EASY, 10-19 MEDIUM, 20-999 HARD,
--    1000+ IMPOSSIBLE (R1 IMPOSSIBLE archive).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.floor_difficulty(p_floor INT)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT COALESCE(
        (SELECT d->>'difficulty'
           FROM jsonb_array_elements((tower_cfg('tower_progression_v2')->'floor_difficulty_bands')) AS d
          WHERE (d->>'min_floor')::int <= p_floor
          ORDER BY (d->>'min_floor')::int DESC
          LIMIT 1),
        'GUIDED');
$$;
GRANT EXECUTE ON FUNCTION public.floor_difficulty(INT) TO authenticated;
REVOKE ALL ON FUNCTION public.floor_difficulty(INT) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 3. tower_next_exercise(tower_id): the ONLY authoritative way to start an
--    exercise. Derives floor/difficulty from tower_progress, counts solved on
--    the current floor, and returns the tower metadata the generator needs — so
--    the route never queries the `towers` base table as `authenticated` (that was
--    the original 500: 42501 permission denied for table tower).
--    The client never sends floor/difficulty (Parts F/I/N) — it is ignored.
-- ---------------------------------------------------------------------------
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

    SELECT current_floor, highest_floor, tower_xp, exercises_solved INTO v_prog
      FROM public.tower_progress
     WHERE student_id = v_user AND tower_id = p_tower_id;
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
     WHERE student_id = v_user AND tower_id = p_tower_id AND floor = v_floor;

    SELECT stage, level INTO v_stage, v_level
      FROM public.tower_stage_level(COALESCE(v_prog.tower_xp, 0));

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

-- ---------------------------------------------------------------------------
-- 4. tower_generated_exercise — RECREATE: the floor reach rule now enforces the
--    SERVER-DERIVED current_floor. A client/bot may only persist an exercise on
--    floor == current_floor (no skipping, no preview-ahead). Difficulty is still
--    validated (START rule + IMPOSSIBLE rule) but the caller cannot choose it:
--    the route passes the difficulty returned by tower_next_exercise.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tower_generated_exercise(
    p_tower_id     UUID,
    p_floor        INT,
    p_difficulty   TEXT,
    p_prompt       JSONB,
    p_answer_key   JSONB,
    p_hints        JSONB DEFAULT '[]'::jsonb
)
RETURNS TABLE (exercise_id UUID, attempt_serial INT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user    UUID := auth.uid();
    v_tower   RECORD;
    v_prog    RECORD;
    v_current INT;
    v_serial  INT;
    v_id      UUID;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO v_tower FROM public.towers WHERE id = p_tower_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown tower' USING ERRCODE = '22023';
    END IF;
    IF p_floor IS NULL OR p_floor < 1 OR p_floor > 100000 THEN
        RAISE EXCEPTION 'Invalid floor' USING ERRCODE = '22023';
    END IF;
    IF p_difficulty NOT IN ('GUIDED','EASY','MEDIUM','HARD','IMPOSSIBLE') THEN
        RAISE EXCEPTION 'Invalid difficulty' USING ERRCODE = '22023';
    END IF;
    IF p_floor <= 4 AND p_difficulty <> 'GUIDED' THEN
        RAISE EXCEPTION 'START floors (1-4) are GUIDED only' USING ERRCODE = '22023';
    END IF;
    IF p_floor >= 1000 AND p_difficulty <> 'IMPOSSIBLE' THEN
        RAISE EXCEPTION 'Floors 1000+ are IMPOSSIBLE only' USING ERRCODE = '22023';
    END IF;
    IF p_prompt IS NULL OR p_answer_key IS NULL THEN
        RAISE EXCEPTION 'Missing exercise content' USING ERRCODE = '22023';
    END IF;

    -- First climb ever in this tower also joins that Faculty (convenience).
    UPDATE public.profiles
       SET faculty_id = p_tower_id
     WHERE id = v_user AND faculty_id IS NULL;

    -- AUTHORITY CHECK — floor must be the student's current (unlocked) floor.
    SELECT current_floor INTO v_current
      FROM public.tower_progress
     WHERE student_id = v_user AND tower_id = p_tower_id;
    IF p_floor <> COALESCE(v_current, 1) THEN
        RAISE EXCEPTION 'Floor out of reach — climb in order first'
            USING ERRCODE = '22023';
    END IF;

    SELECT COUNT(*) + 1 INTO v_serial
      FROM public.tower_exercises
     WHERE student_id = v_user
       AND tower_id = p_tower_id
       AND floor = p_floor
       AND difficulty = p_difficulty;

    INSERT INTO public.tower_exercises
        (student_id, tower_id, floor, difficulty, prompt, answer_key, hints, attempt_serial)
    VALUES
        (v_user, p_tower_id, p_floor, p_difficulty, p_prompt, p_answer_key,
         COALESCE(p_hints, '[]'::jsonb), v_serial)
    RETURNING id INTO v_id;

    -- R1 IMPOSSIBLE ARCHIVE: every floor >= 1000 becomes a historical entry.
    IF p_floor >= 1000 THEN
        INSERT INTO public.impossible_archive (tower_id, exercise_id, floor, title, prompt)
        VALUES (p_tower_id, v_id, p_floor,
                COALESCE(p_prompt->>'title', 'Untitled impossible challenge'), p_prompt);
    END IF;

    RETURN QUERY SELECT v_id, v_serial;
END;
$$;
GRANT EXECUTE ON FUNCTION public.tower_generated_exercise(UUID, INT, TEXT, JSONB, JSONB, JSONB) TO authenticated;
REVOKE ALL ON FUNCTION public.tower_generated_exercise(UUID, INT, TEXT, JSONB, JSONB, JSONB) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 5. tower_submit_answer — RECREATE: a Floor is complete only after
--    `exercises_per_floor` (5) SOLVED exercises on the genuine climb floor
--    (floor = highest_floor + 1). Only then does current_floor / highest_floor
--    advance, unlocking the next floor. Review (floor <= highest) gives 0.25x
--    XP and never advances; preview (floor > highest+1) is impossible because
--    tower_generated_exercise now rejects it at generation time.
--    The result now reports the per-floor completion snapshot so the UI can
--    render the climb.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tower_submit_answer(
    p_exercise_id UUID,
    p_answer      JSONB,
    p_time_ms     INT DEFAULT 0,
    p_hints_used  INT DEFAULT 0
)
RETURNS TABLE (result JSONB)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user              UUID := auth.uid();
    v_ex                RECORD;
    v_correct           BOOLEAN := FALSE;
    v_key_type          TEXT;
    v_expected          NUMERIC;
    v_given             NUMERIC;
    v_score             INT := 0;
    v_hints             INT;
    v_prog              RECORD;
    v_highest           INT;
    v_tower_xp          BIGINT;
    v_xp                INT := 0;
    v_mult              NUMERIC;
    v_new_xp            BIGINT;
    v_new_highest       INT;
    v_new_current       INT;
    v_stage_before      SMALLINT; v_level_before SMALLINT;
    v_stage_after       SMALLINT;  v_level_after SMALLINT;
    v_leveled           BOOLEAN := FALSE;
    v_faculty           UUID;
    v_record            RECORD;
    v_beats             BOOLEAN;
    v_locked            BOOLEAN;
    v_cross             BOOLEAN;
    v_lock_hours        INT;
    v_lock_payload      JSONB;
    v_record_result     JSONB := NULL;
    v_archive_result    JSONB := NULL;
    v_new_record        RECORD;
    v_archive_row       RECORD;
    v_solved_on_floor   INT;
    v_per_floor         INT;
    v_unlocked_next     BOOLEAN := FALSE;
    v_floor_complete    BOOLEAN := FALSE;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_ex
      FROM public.tower_exercises
     WHERE id = p_exercise_id AND student_id = v_user;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Exercise not found' USING ERRCODE = '22023';
    END IF;
    IF v_ex.status <> 'open' THEN
        RAISE EXCEPTION 'Exercise already completed' USING ERRCODE = '22023';
    END IF;

    -- ---- grading (server-side, against the stored key) ---------------------
    v_key_type := COALESCE(v_ex.answer_key->>'type', 'text');
    IF v_key_type = 'choice' THEN
        v_correct := (p_answer->>'value') = (v_ex.answer_key->>'value');
    ELSIF v_key_type = 'numeric' THEN
        v_expected := NULLIF(v_ex.answer_key->>'value','')::numeric;
        v_given    := NULLIF(p_answer->>'value','')::numeric;
        v_correct := v_expected IS NOT NULL AND v_given IS NOT NULL
                     AND abs(v_given - v_expected) <= GREATEST(1e-9, abs(v_expected) * 0.01);
    ELSE
        v_correct := lower(trim(COALESCE(p_answer->>'value','')))
                     = lower(trim(COALESCE(v_ex.answer_key->>'value','')));
    END IF;

    v_hints := LEAST(GREATEST(COALESCE(p_hints_used, 0), 0), 10);
    IF v_correct THEN
        v_score := GREATEST(0, 1000 - v_hints * 100
                                - LEAST(FLOOR(GREATEST(COALESCE(p_time_ms,0),0) / 60000.0) * 60, 500));
    END IF;

    -- ---- progression state + per-floor solved count ------------------------
    SELECT * INTO v_prog
      FROM public.tower_progress
     WHERE student_id = v_user AND tower_id = v_ex.tower_id;
    v_highest    := COALESCE(v_prog.highest_floor, 0);
    v_tower_xp   := COALESCE(v_prog.tower_xp, 0);

    SELECT stage, level INTO v_stage_before, v_level_before
      FROM public.tower_stage_level(v_tower_xp);

    -- how many exercises on THIS floor has the student already SOLVED?
    SELECT COUNT(*) INTO v_solved_on_floor
      FROM public.tower_exercises
     WHERE student_id = v_user AND tower_id = v_ex.tower_id
       AND floor = v_ex.floor AND status = 'solved';

    v_per_floor := COALESCE((tower_cfg('tower_progression_v2')->>'exercises_per_floor')::int, 5);

    -- XP multiplier (unchanged semantics: full on genuine climb, 0.25 review, 0 preview).
    IF v_ex.floor = v_highest + 1 THEN
        v_mult := 1;
    ELSIF v_ex.floor <= v_highest THEN
        v_mult := 0.25;
    ELSE
        v_mult := 0;
    END IF;

    IF v_correct THEN
        v_xp := ROUND(public.floor_xp(v_ex.floor, v_ex.difficulty) * v_mult)::INT;
    END IF;

    INSERT INTO public.tower_attempts
        (exercise_id, student_id, tower_id, floor, difficulty,
         is_correct, score, time_ms, hints_used, xp_awarded)
    VALUES
        (v_ex.id, v_user, v_ex.tower_id, v_ex.floor, v_ex.difficulty,
         v_correct, v_score, GREATEST(COALESCE(p_time_ms,0),0), v_hints, v_xp);

    UPDATE public.tower_exercises
       SET status = CASE WHEN v_correct THEN 'solved' ELSE 'failed' END
     WHERE id = v_ex.id;

    IF v_correct THEN
        -- ---- climb state: advance only after completing the per-floor set
        -- on the genuine climb floor (floor = highest + 1). --------------
        IF v_ex.floor = v_highest + 1 AND (v_solved_on_floor + 1) >= v_per_floor THEN
            v_new_highest := v_ex.floor;
            v_new_current := v_ex.floor + 1;
            v_unlocked_next := TRUE;
        ELSE
            v_new_highest := v_highest;
            v_new_current := COALESCE(v_prog.current_floor, 1);
        END IF;
        v_floor_complete := (v_solved_on_floor + 1) >= v_per_floor
                            AND v_ex.floor = v_highest + 1;
        v_new_xp := v_tower_xp + v_xp;

        INSERT INTO public.tower_progress
            (student_id, tower_id, tower_xp, current_floor, highest_floor, exercises_solved)
        VALUES
            (v_user, v_ex.tower_id, v_new_xp, v_new_current, v_new_highest, 1)
        ON CONFLICT (student_id, tower_id) DO UPDATE SET
            tower_xp = EXCLUDED.tower_xp,
            current_floor = EXCLUDED.current_floor,
            highest_floor = EXCLUDED.highest_floor,
            exercises_solved = public.tower_progress.exercises_solved + 1,
            updated_at = now();

        SELECT stage, level INTO v_stage_after, v_level_after
          FROM public.tower_stage_level(v_new_xp);
        v_leveled := v_stage_after > v_stage_before OR v_level_after > v_level_before;

        -- ---- global XP (capped, budgeted, idempotent by exercise id) --------
        IF v_xp > 0 THEN
            BEGIN
                PERFORM public.award_xp(
                    'tower_floor_completion',
                    LEAST(v_xp, 500),
                    v_ex.id,
                    'Tower floor ' || v_ex.floor || ' completed (' || v_ex.difficulty || ')',
                    jsonb_build_object('tower', v_ex.tower_id, 'floor', v_ex.floor,
                                       'difficulty', v_ex.difficulty, 'tower_xp', v_xp)
                );
            EXCEPTION WHEN unique_violation THEN
                NULL; -- idempotent replay — already awarded
            END;
        END IF;

        -- ---- records + 24 h cross-faculty lock ------------------------------
        SELECT faculty_id INTO v_faculty FROM public.profiles WHERE id = v_user;

        SELECT * INTO v_record
          FROM public.tower_records
         WHERE tower_id = v_ex.tower_id AND is_current;

        v_beats := (v_record IS NULL)
                   OR (v_ex.floor > v_record.floor)
                   OR (v_ex.floor = v_record.floor AND v_score > v_record.score);

        IF v_beats AND v_ex.floor = v_highest + 1 THEN
            v_locked := v_record IS NOT NULL
                        AND now() < v_record.locked_until
                        AND v_record.lock_blocks_faculty_id = v_faculty
                        AND v_record.student_id <> v_user;

            IF NOT v_locked THEN
                v_cross := v_record IS NOT NULL
                           AND v_faculty IS DISTINCT FROM v_record.student_faculty_id;

                UPDATE public.tower_records
                   SET is_current = FALSE
                 WHERE tower_id = v_ex.tower_id AND is_current;

                v_lock_hours := COALESCE((tower_cfg('progression')->>'lock_hours')::int, 24);
                INSERT INTO public.tower_records
                    (tower_id, student_id, student_faculty_id, floor, score, difficulty,
                     previous_record_id, is_current, locked_until, lock_blocks_faculty_id)
                VALUES
                    (v_ex.tower_id, v_user, v_faculty, v_ex.floor, v_score, v_ex.difficulty,
                     v_record.id, TRUE,
                     CASE WHEN v_cross THEN now() + (v_lock_hours || ' hours')::interval ELSE NULL END,
                     CASE WHEN v_cross THEN v_record.student_faculty_id ELSE NULL END)
                RETURNING id, floor, score, locked_until, lock_blocks_faculty_id INTO v_new_record;

                v_record_result := jsonb_build_object(
                    'record_id', v_new_record.id,
                    'floor', v_new_record.floor,
                    'score', v_new_record.score,
                    'is_new', v_record IS NULL,
                    'is_cross_faculty', v_cross,
                    'locked_until', v_new_record.locked_until,
                    'lock_blocks_faculty_id', v_new_record.lock_blocks_faculty_id
                );
            ELSE
                v_lock_payload := jsonb_build_object(
                    'locked', TRUE,
                    'holder_name', (SELECT p.display_name FROM public.profiles p WHERE p.id = v_record.student_id),
                    'holder_faculty', (SELECT t.name FROM public.towers t WHERE t.id = v_record.student_faculty_id),
                    'floor', v_record.floor,
                    'score', v_record.score,
                    'locked_until', v_record.locked_until,
                    'lock_blocks_faculty_id', v_record.lock_blocks_faculty_id
                );
                v_record_result := jsonb_build_object('locked', TRUE, 'lock', v_lock_payload);
            END IF;
        END IF;

        -- ---- R1 IMPOSSIBLE archive solve ------------------------------------
        IF v_ex.floor >= 1000 THEN
            UPDATE public.impossible_archive
               SET solved = TRUE,
                   first_solver_id = COALESCE(first_solver_id, v_user),
                   solver_faculty_id = COALESCE(solver_faculty_id, v_faculty),
                   solved_at = COALESCE(solved_at, now())
             WHERE exercise_id = v_ex.id
            RETURNING id, first_solver_id INTO v_archive_row;
            v_archive_result := jsonb_build_object(
                'id', v_archive_row.id,
                'solved', TRUE,
                'first', v_archive_row.first_solver_id = v_user
            );
        END IF;

        RETURN QUERY SELECT jsonb_build_object(
            'correct',            TRUE,
            'xp_awarded',         v_xp,
            'tower_xp',           v_new_xp,
            'stage',              v_stage_after,
            'level',              v_level_after,
            'leveled_up',         v_leveled,
            'highest_floor',      v_new_highest,
            'current_floor',      v_new_current,
            'solved_on_floor',    v_solved_on_floor + 1,
            'exercises_per_floor', v_per_floor,
            'floor_complete',     v_floor_complete,
            'unlocked_next',      v_unlocked_next,
            'score',              v_score,
            'record',             v_record_result,
            'archive',            v_archive_result
        );
    ELSE
        RETURN QUERY SELECT jsonb_build_object(
            'correct',            FALSE,
            'xp_awarded',         0,
            'score',              0,
            'highest_floor',      v_highest,
            'current_floor',      COALESCE(v_prog.current_floor, 1),
            'solved_on_floor',    v_solved_on_floor,
            'exercises_per_floor', v_per_floor,
            'floor_complete',     FALSE,
            'unlocked_next',      FALSE
        );
    END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.tower_submit_answer(UUID, JSONB, INT, INT) TO authenticated;
REVOKE ALL ON FUNCTION public.tower_submit_answer(UUID, JSONB, INT, INT) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 6. Progress view — extend so the client can render the climb without any
--    write privileges. (Re-creating the view preserves the SELECT grant.)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.view_my_tower_progress AS
    SELECT
        t.id   AS tower_id,
        t.slug AS tower_slug,
        t.name AS tower_name,
        t.color,
        t.icon,
        t.position,
        COALESCE(tp.tower_xp, 0)        AS tower_xp,
        COALESCE(tp.current_floor, 1)   AS current_floor,
        COALESCE(tp.highest_floor, 0)   AS highest_floor,
        COALESCE(tp.exercises_solved, 0) AS exercises_solved,
        sl.stage,
        sl.level,
        pf.faculty_id,
        ft.slug  AS faculty_slug,
        ft.name  AS faculty_name,
        (SELECT COUNT(*)
           FROM public.tower_exercises te
          WHERE te.student_id = auth.uid()
            AND te.tower_id = t.id
            AND te.floor = COALESCE(tp.current_floor, 1)
            AND te.status = 'solved')                       AS solved_on_current_floor,
        COALESCE((tower_cfg('tower_progression_v2')->>'exercises_per_floor')::int, 5)
                                                            AS exercises_per_floor,
        public.floor_difficulty(COALESCE(tp.current_floor, 1)) AS floor_difficulty
    FROM public.towers t
    LEFT JOIN public.tower_progress tp
           ON tp.student_id = auth.uid() AND tp.tower_id = t.id
    LEFT JOIN LATERAL public.tower_stage_level(COALESCE(tp.tower_xp, 0)) sl ON TRUE
    LEFT JOIN public.profiles pf ON pf.id = auth.uid()
    LEFT JOIN public.towers ft ON ft.id = pf.faculty_id;

-- ---------------------------------------------------------------------------
-- 7. Recalibrate existing progress. The pre-rewrite rule advanced the floor on
--    every correct answer (1 exercise per floor), so no historical floor ever
--    accumulated 5 solved exercises. Reset everyone to a clean floor 1 start.
--    tower_xp and exercises_solved are preserved (they remain valid history).
-- ---------------------------------------------------------------------------
UPDATE public.tower_progress
   SET current_floor  = 1,
       highest_floor = 0,
       updated_at     = now();

NOTIFY pgrst, 'reload schema';

COMMIT;
