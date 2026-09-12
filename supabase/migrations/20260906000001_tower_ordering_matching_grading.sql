-- R1 — Tower ordering/matching grading
-- Extends tower_submit_answer to grade ordering (exact JSON array) and matching (set of pairs).
-- No table changes: prompt/answer_key remain JSONB.

CREATE OR REPLACE FUNCTION public.tower_submit_answer(
    p_exercise_id UUID,
    p_answer JSONB,
    p_time_ms INT DEFAULT 0,
    p_hints_used INT DEFAULT 0
)
RETURNS TABLE (result JSONB)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user UUID := auth.uid();
    v_ex RECORD;
    v_correct BOOLEAN := FALSE;
    v_key_type TEXT;
    v_expected NUMERIC;
    v_given NUMERIC;
    v_score INT := 0;
    v_hints INT;
    v_prog RECORD;
    v_highest INT;
    v_tower_xp BIGINT;
    v_xp INT := 0;
    v_mult NUMERIC;
    v_new_xp BIGINT;
    v_new_highest INT;
    v_new_current INT;
    v_stage_before SMALLINT; v_level_before SMALLINT;
    v_stage_after SMALLINT;  v_level_after SMALLINT;
    v_leveled BOOLEAN := FALSE;
    v_faculty UUID;
    v_record RECORD;
    v_beats BOOLEAN;
    v_locked BOOLEAN;
    v_cross BOOLEAN;
    v_lock_hours INT;
    v_record_result JSONB := NULL;
    v_archive_result JSONB := NULL;
    v_new_record RECORD;
    v_archive_row RECORD;
    v_lock_payload JSONB;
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
        v_given := NULLIF(p_answer->>'value','')::numeric;
        v_correct := v_expected IS NOT NULL AND v_given IS NOT NULL
                     AND abs(v_given - v_expected) <= GREATEST(1e-9, abs(v_expected) * 0.01);
    ELSIF v_key_type = 'ordering' THEN
        -- ordering: value is JSON array of ids in correct order; student answer is same shape
        BEGIN
            v_correct := (p_answer->>'value')::jsonb = (v_ex.answer_key->>'value')::jsonb;
        EXCEPTION WHEN others THEN
            v_correct := lower(trim(COALESCE(p_answer->>'value',''))) = lower(trim(COALESCE(v_ex.answer_key->>'value','')));
        END;
    ELSIF v_key_type = 'matching' THEN
        -- matching: value is JSON array of {leftId,rightId} sorted by leftId; compare as sets (sorted)
        BEGIN
            v_correct := (
              SELECT jsonb_agg(elem ORDER BY elem->>'leftId')
              FROM jsonb_array_elements(COALESCE((p_answer->>'value')::jsonb, '[]'::jsonb)) elem
            ) = (
              SELECT jsonb_agg(elem ORDER BY elem->>'leftId')
              FROM jsonb_array_elements(COALESCE((v_ex.answer_key->>'value')::jsonb, '[]'::jsonb)) elem
            );
            -- also ensure same cardinality
            IF v_correct IS NULL THEN v_correct := FALSE; END IF;
        EXCEPTION WHEN others THEN
            v_correct := lower(trim(COALESCE(p_answer->>'value',''))) = lower(trim(COALESCE(v_ex.answer_key->>'value','')));
        END;
    ELSE
        v_correct := lower(trim(COALESCE(p_answer->>'value','')))
                     = lower(trim(COALESCE(v_ex.answer_key->>'value','')));
    END IF;

    v_hints := LEAST(GREATEST(COALESCE(p_hints_used, 0), 0), 10);
    IF v_correct THEN
        v_score := GREATEST(0, 1000 - v_hints * 100
                                - LEAST(FLOOR(GREATEST(COALESCE(p_time_ms,0),0) / 60000.0) * 60, 500));
    END IF;

    -- ---- progression rules (anti-cheat) -------------------------------------
    SELECT * INTO v_prog
      FROM public.tower_progress
     WHERE student_id = v_user AND tower_id = v_ex.tower_id;
    v_highest := COALESCE(v_prog.highest_floor, 0);
    v_tower_xp := COALESCE(v_prog.tower_xp, 0);

    SELECT stage, level INTO v_stage_before, v_level_before
      FROM public.tower_stage_level(v_tower_xp);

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
        v_new_highest := CASE WHEN v_ex.floor = v_highest + 1 THEN v_ex.floor ELSE v_highest END;
        v_new_current := CASE
            WHEN v_ex.floor = v_highest + 1 THEN v_ex.floor + 1
            ELSE COALESCE(v_prog.current_floor, 1)
        END;
        v_new_xp := v_tower_xp + v_xp;

        INSERT INTO public.tower_progress (student_id, tower_id, tower_xp, current_floor, highest_floor, exercises_solved)
        VALUES (v_user, v_ex.tower_id, v_new_xp, v_new_current, v_new_highest, 1)
        ON CONFLICT (student_id, tower_id) DO UPDATE SET
            tower_xp = EXCLUDED.tower_xp,
            current_floor = EXCLUDED.current_floor,
            highest_floor = EXCLUDED.highest_floor,
            exercises_solved = public.tower_progress.exercises_solved + 1,
            updated_at = now();

        SELECT stage, level INTO v_stage_after, v_level_after
          FROM public.tower_stage_level(v_new_xp);
        v_leveled := v_stage_after > v_stage_before OR v_level_after > v_level_before;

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
                NULL;
            END;
        END IF;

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
            'correct', TRUE,
            'xp_awarded', v_xp,
            'tower_xp', v_new_xp,
            'stage', v_stage_after,
            'level', v_level_after,
            'leveled_up', v_leveled,
            'highest_floor', v_new_highest,
            'current_floor', v_new_current,
            'score', v_score,
            'record', v_record_result,
            'archive', v_archive_result
        );
    ELSE
        RETURN QUERY SELECT jsonb_build_object(
            'correct', FALSE,
            'xp_awarded', 0,
            'score', 0
        );
    END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.tower_submit_answer(UUID, JSONB, INT, INT) TO authenticated;
REVOKE ALL ON FUNCTION public.tower_submit_answer(UUID, JSONB, INT, INT) FROM PUBLIC;
