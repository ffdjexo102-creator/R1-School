-- ============================================================================
-- 20260816000005: r1_finalize_attempt � two latent type bugs (0A000 + 42883)
-- ----------------------------------------------------------------------------
-- The finalize function was never exercised end-to-end until the
-- r1_store_responses fixes (20260816000003/0004), which exposed two latent
-- bugs in the SAME function body. Both are fixed here via CREATE OR REPLACE.
--
-- FIX 1 � SQLSTATE 0A000 "input of anonymous composite types is not
--   implemented" (raised on EVERY real finalization):
--   v_score was declared RECORD but used exclusively as a NUMERIC scalar
--   (v_score := 100; ...; v_score * v_w). In PL/pgSQL, assigning a scalar to
--   a RECORD variable materializes an ANONYMOUS composite value, and reading
--   an anonymous composite is not implemented ? 0A000 on the first executed
--   assignment (observed live: "line 133 at assignment"). FIX: declare it
--   v_score NUMERIC. (No v_score row/field access exists anywhere.)
--
-- FIX 2 � SQLSTATE 42883 "operator does not exist: record ->> unknown":
--   the final loop FOR v_item IN SELECT * FROM jsonb_array_elements(v_scores)
--   binds v_item to a single-column ROW, but the INSERT then used the JSONB
--   operator v_item.elem->> on that RECORD. FIX: alias the jsonb element
--   (SELECT elem FROM jsonb_array_elements(v_scores) AS t(elem)) and access
--   it as v_item.elem->>... � identical semantics, type-correct.
--
-- FIX 3 � SAME 42883 pattern in the path_rows loop (only executes when the
--   real payload carries path_rows � why the empty-payload probe passed but
--   the live route failed): FOR v_item IN SELECT * FROM jsonb_array_elements(
--   v_path_rows) then v_item->>'skill_code' etc. FIX: alias the jsonb element
--   (SELECT elem FROM jsonb_array_elements(v_path_rows) AS t(elem)) and use
--   v_item.elem->>... � identical semantics, type-correct.
--
-- Authentication, RLS, grants, server-side grading, attempt ownership and
-- scoring semantics are untouched. CREATE OR REPLACE preserves the existing
-- EXECUTE grant to authenticated.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.r1_finalize_attempt(
    p_attempt_id UUID,
    p_payload JSONB
)
RETURNS TABLE (ok BOOLEAN, stage_number SMALLINT, level_number SMALLINT, mastery_pct NUMERIC)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user UUID := auth.uid();
    v_attempt RECORD;
    v_domain_config JSONB;
    v_threshold NUMERIC;
    v_levels_per_stage INT;
    v_stage_max INT;
    v_scores JSONB;
    v_profile_dims JSONB;
    v_diagnostics JSONB;
    v_strategy JSONB;
    v_path JSONB;
    v_path_rows JSONB;
    v_merged JSONB;
    v_placement JSONB;
    v_prev JSONB;
    v_stage NUMERIC;
    v_level NUMERIC;
    v_mastery NUMERIC;
    v_stage_mastery NUMERIC;
    v_new_mastery NUMERIC;
    v_score NUMERIC;
    v_obs RECORD;
    v_dims CONSTANT TEXT[] := ARRAY[
        'knowledge','reasoning','accuracy','learning_speed','focus','persistence',
        'confidence','memory','adaptability','independence','curiosity','transfer'
    ];
    v_dim TEXT;
    v_w NUMERIC;
    v_dim_totals JSONB := '{}'::jsonb;
    v_item RECORD;
    v_answers INT;
    v_qids INT;
    v_last_stage NUMERIC;
    v_last_mastery NUMERIC;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;

    SELECT a.user_id, a.domain_id, a.status, a.question_ids
    INTO v_attempt
    FROM public.r1_assessment_attempts a
    WHERE a.id = p_attempt_id FOR UPDATE;

    IF v_attempt.user_id IS NULL OR v_attempt.user_id <> v_user THEN
        RAISE EXCEPTION 'Attempt not found' USING ERRCODE = '42501';
    END IF;
    IF v_attempt.status <> 'in_progress' THEN
        RAISE EXCEPTION 'Attempt is not in progress' USING ERRCODE = '55000';
    END IF;

    -- The learner must have answered the attempt (server-graded responses).
    SELECT COUNT(*) INTO v_answers
    FROM public.r1_assessment_responses WHERE attempt_id = p_attempt_id;
    v_qids := CASE WHEN jsonb_typeof(v_attempt.question_ids) = 'array'
                   THEN jsonb_array_length(v_attempt.question_ids) ELSE 0 END;
    IF v_answers = 0 OR (v_qids > 0 AND v_answers < v_qids) THEN
        RAISE EXCEPTION 'Attempt is not complete' USING ERRCODE = '55000';
    END IF;

    IF jsonb_typeof(p_payload) <> 'object' THEN
        RAISE EXCEPTION 'Invalid payload' USING ERRCODE = '22023';
    END IF;
    IF pg_column_size(p_payload) > 524288 THEN
        RAISE EXCEPTION 'Payload too large' USING ERRCODE = '22023';
    END IF;

    v_domain_config := (SELECT config FROM public.r1_domains WHERE id = v_attempt.domain_id);
    IF v_domain_config IS NULL THEN
        RAISE EXCEPTION 'Domain not found' USING ERRCODE = '23503';
    END IF;
    v_threshold := COALESCE((v_domain_config->>'stage_mastery')::NUMERIC, 70);
    v_levels_per_stage := GREATEST(1, COALESCE((v_domain_config->>'levels_per_stage')::INT, 4));
    v_stage_max := GREATEST(1, COALESCE((v_domain_config->>'stage_max')::INT, 12));

    -- ── Recompute dimension scores (mirror of src/lib/r1/scoring.ts) ────────
    FOR v_item IN
        SELECT q.id, q.stage_number, q.difficulty,
               q.scoring_metadata->>'time_limit_seconds' AS time_limit_s,
               q.scoring_metadata->'dimensions' AS weights,
               r.is_correct, r.attempts_count, r.response_time_ms, r.confidence
        FROM public.r1_assessment_responses r
        JOIN public.r1_assessment_questions q ON q.id = r.question_id
        WHERE r.attempt_id = p_attempt_id
    LOOP
        FOR v_obs IN SELECT * FROM jsonb_each(COALESCE(v_item.weights, '{}'::jsonb))
        LOOP
            v_dim := v_obs.key;
            v_w := (v_obs.value)::NUMERIC;
            IF v_w IS NULL OR v_w <= 0 OR NOT (v_dim = ANY (v_dims)) THEN
                CONTINUE;
            END IF;
            IF v_item.is_correct IS NULL THEN
                CONTINUE;  -- human-review items carry no evidence until graded
            END IF;
            v_score := NULL;
            CASE v_dim
                WHEN 'knowledge', 'reasoning', 'accuracy' THEN
                    IF v_item.is_correct THEN
                        IF COALESCE(v_item.attempts_count, 1) <= 1 THEN v_score := 100;
                        ELSE v_score := GREATEST(50, 100 - 20 * (v_item.attempts_count - 1)); END IF;
                    ELSE
                        IF COALESCE(v_item.attempts_count, 1) > 1 THEN v_score := 30; ELSE v_score := 0; END IF;
                    END IF;
                WHEN 'learning_speed' THEN
                    IF COALESCE(v_item.response_time_ms, 0) = 0 THEN v_score := 50;
                    ELSIF (v_item.response_time_ms / 1000.0) <= 0.5 * COALESCE(v_item.time_limit_s::NUMERIC, 45) THEN v_score := 100;
                    ELSIF (v_item.response_time_ms / 1000.0) <= 0.75 * COALESCE(v_item.time_limit_s::NUMERIC, 45) THEN v_score := 80;
                    ELSIF (v_item.response_time_ms / 1000.0) <= COALESCE(v_item.time_limit_s::NUMERIC, 45) THEN v_score := 60;
                    ELSE v_score := 30; END IF;
                WHEN 'focus' THEN
                    IF COALESCE(v_item.response_time_ms, 0) = 0 THEN v_score := 60;
                    ELSIF v_item.response_time_ms <= COALESCE(v_item.time_limit_s::NUMERIC, 45) * 1000 THEN v_score := 100;
                    ELSE v_score := 50; END IF;
                WHEN 'persistence' THEN
                    IF v_item.is_correct AND COALESCE(v_item.attempts_count, 1) > 1 THEN v_score := 100;
                    ELSIF v_item.is_correct THEN v_score := 70;
                    ELSIF COALESCE(v_item.attempts_count, 1) > 1 THEN v_score := 50;
                    ELSE v_score := 30; END IF;
                WHEN 'confidence' THEN
                    IF COALESCE(v_item.confidence, 0) BETWEEN 1 AND 5 THEN
                        IF v_item.is_correct AND v_item.confidence >= 4 THEN v_score := 100;
                        ELSIF v_item.is_correct AND v_item.confidence >= 3 THEN v_score := 85;
                        ELSIF v_item.is_correct THEN v_score := 65;
                        ELSIF v_item.confidence >= 4 THEN v_score := 30;
                        ELSIF v_item.confidence >= 3 THEN v_score := 50;
                        ELSE v_score := 75; END IF;
                    ELSE v_score := 0; END IF;
                WHEN 'memory' THEN
                    IF v_item.is_correct THEN
                        v_score := CASE WHEN COALESCE(v_item.attempts_count, 1) <= 1 THEN 100 ELSE 55 END;
                    ELSE v_score := 0; END IF;
                WHEN 'adaptability' THEN
                    IF v_item.is_correct THEN
                        v_score := CASE WHEN COALESCE(v_item.attempts_count, 1) > 1
                                        THEN LEAST(100, GREATEST(0, 70 + v_item.difficulty * 7))
                                        ELSE 55 END;
                    ELSE v_score := 35; END IF;
                WHEN 'independence' THEN
                    IF v_item.is_correct AND COALESCE(v_item.attempts_count, 1) <= 1 THEN
                        v_score := LEAST(100, GREATEST(0, 55 + v_item.difficulty * 9));
                    ELSIF v_item.is_correct THEN v_score := 50;
                    ELSE v_score := 30; END IF;
                WHEN 'curiosity' THEN
                    IF COALESCE(v_item.confidence, 0) >= 4 AND v_item.difficulty >= 3 THEN v_score := 90;
                    ELSIF COALESCE(v_item.confidence, 0) >= 4 THEN v_score := 75;
                    ELSIF v_item.is_correct AND v_item.difficulty >= 3 THEN v_score := 65;
                    ELSE v_score := 50; END IF;
                WHEN 'transfer' THEN
                    IF v_item.is_correct AND COALESCE(v_item.attempts_count, 1) <= 1 THEN
                        v_score := LEAST(100, GREATEST(0, 50 + v_item.difficulty * 10));
                    ELSIF v_item.is_correct THEN v_score := 45;
                    ELSE v_score := 25; END IF;
            END CASE;
            IF v_score IS NULL THEN CONTINUE; END IF;
            v_dim_totals := jsonb_set(
                v_dim_totals,
                ARRAY[v_dim],
                COALESCE(
                    jsonb_build_object('sum', (COALESCE((v_dim_totals->v_dim->>'sum')::NUMERIC, 0) + v_score * v_w),
                                       'weight', (COALESCE((v_dim_totals->v_dim->>'weight')::NUMERIC, 0) + v_w)),
                    '{}'::jsonb
                ),
                TRUE
            );
        END LOOP;
    END LOOP;

    v_scores := '[]'::jsonb;
    FOR v_obs IN SELECT * FROM jsonb_each(v_dim_totals)
    LOOP
        IF (v_obs.value->>'weight')::NUMERIC <= 0 THEN CONTINUE; END IF;
        v_scores := v_scores || jsonb_build_object(
            'dimension_code', v_obs.key,
            'score', GREATEST(0, LEAST(100, ROUND((v_obs.value->>'sum')::NUMERIC / (v_obs.value->>'weight')::NUMERIC)))
        );
    END LOOP;

    -- ── Recompute placement (mirror of computePlacement) ────────────────────
    -- Placement stage = first stage (ascending) whose graded accuracy <
    -- threshold; mastery = that stage's accuracy; level from mastery.
    v_mastery := 0;
    v_stage := 0;
    v_last_stage := NULL;
    v_last_mastery := NULL;
    FOR v_item IN
        SELECT DISTINCT q.stage_number AS st
        FROM public.r1_assessment_questions q
        WHERE q.id IN (
            SELECT (j.value #>> '{}')::UUID
            FROM jsonb_array_elements(v_attempt.question_ids) j
        )
        ORDER BY q.stage_number
    LOOP
        SELECT ROUND(100.0 * COUNT(*) FILTER (WHERE r.is_correct) / NULLIF(COUNT(*), 0))
        INTO v_stage_mastery
        FROM public.r1_assessment_responses r
        JOIN public.r1_assessment_questions q2 ON q2.id = r.question_id
        WHERE r.attempt_id = p_attempt_id
          AND q2.stage_number = v_item.st
          AND r.is_correct IS NOT NULL;
        v_stage_mastery := COALESCE(v_stage_mastery, 0);
        IF v_stage = 0 AND v_stage_mastery < v_threshold THEN
            v_stage := v_item.st;
            v_mastery := v_stage_mastery;
        END IF;
        v_last_stage := v_item.st;
        v_last_mastery := v_stage_mastery;
    END LOOP;

    -- All stages meet the threshold → capstone (last) stage (mirror: maxStage).
    IF v_stage = 0 AND v_last_stage IS NOT NULL THEN
        v_stage := v_last_stage;
        v_mastery := v_last_mastery;
    END IF;
    IF v_stage IS NULL OR v_stage = 0 THEN v_stage := 1; v_mastery := 0; END IF;

    v_level := LEAST(v_levels_per_stage,
                     GREATEST(1, 1 + FLOOR(v_mastery / (100.0 / v_levels_per_stage))));

    -- ── Accept only display-level payload (bounds-checked) ───────────────────
    v_profile_dims := COALESCE(p_payload->'profile_dimensions', '{}'::jsonb);
    v_diagnostics := COALESCE(p_payload->'diagnostics', '{}'::jsonb);
    v_strategy := COALESCE(p_payload->'strategy', '{}'::jsonb);
    v_path := COALESCE(p_payload->'path', '{}'::jsonb);
    v_path_rows := COALESCE(p_payload->'path_rows', '[]'::jsonb);

    IF jsonb_typeof(v_path_rows) <> 'array' OR jsonb_array_length(v_path_rows) > 200 THEN
        RAISE EXCEPTION 'Invalid path_rows' USING ERRCODE = '22023';
    END IF;

    -- Merge into existing profile (EMA alpha 0.3).
    SELECT dimensions INTO v_prev FROM public.r1_learner_profiles
    WHERE user_id = v_user AND domain_id = v_attempt.domain_id;
    v_merged := COALESCE(v_prev, '{}'::jsonb);
    FOR v_obs IN SELECT * FROM jsonb_each(v_profile_dims)
    LOOP
        IF NOT (v_obs.key = ANY (v_dims)) THEN CONTINUE; END IF;
        IF NOT (jsonb_typeof(v_obs.value) = 'number') THEN CONTINUE; END IF;
        v_new_mastery := GREATEST(0, LEAST(100, (v_obs.value)::NUMERIC));
        IF v_merged->v_obs.key IS NULL THEN
            v_merged := jsonb_set(v_merged, ARRAY[v_obs.key], to_jsonb(ROUND(v_new_mastery)));
        ELSE
            v_merged := jsonb_set(v_merged, ARRAY[v_obs.key],
                to_jsonb(ROUND((v_merged->v_obs.key)::NUMERIC + 0.3 * (v_new_mastery - (v_merged->v_obs.key)::NUMERIC))));
        END IF;
    END LOOP;

    -- ── Writes ───────────────────────────────────────────────────────────────
    FOR v_item IN SELECT elem FROM jsonb_array_elements(v_scores) AS t(elem)
    LOOP
        INSERT INTO public.r1_assessment_scores (attempt_id, dimension_code, score)
        VALUES (p_attempt_id, v_item.elem->>'dimension_code', (v_item.elem->>'score')::NUMERIC)
        ON CONFLICT (attempt_id, dimension_code) DO NOTHING;
    END LOOP;

    INSERT INTO public.r1_learner_profiles (user_id, domain_id, dimensions, diagnostics)
    VALUES (v_user, v_attempt.domain_id, v_merged, v_diagnostics)
    ON CONFLICT (user_id, domain_id) DO UPDATE SET
        dimensions = EXCLUDED.dimensions,
        diagnostics = EXCLUDED.diagnostics;

    INSERT INTO public.r1_learner_placements (
        user_id, domain_id, stage_number, level_number, mastery_pct, strategy, path
    )
    VALUES (v_user, v_attempt.domain_id, v_stage, v_level, v_mastery, v_strategy, v_path)
    ON CONFLICT (user_id, domain_id) DO UPDATE SET
        stage_number = EXCLUDED.stage_number,
        level_number = EXCLUDED.level_number,
        mastery_pct = EXCLUDED.mastery_pct,
        strategy = EXCLUDED.strategy,
        path = EXCLUDED.path;

    FOR v_item IN SELECT elem FROM jsonb_array_elements(v_path_rows) AS t(elem)
    LOOP
        IF (v_item.elem->>'skill_code') IS NULL OR char_length(v_item.elem->>'skill_code') > 60 THEN
            CONTINUE;
        END IF;
        IF NOT EXISTS (
            SELECT 1 FROM public.r1_domain_skills s
            WHERE s.domain_id = v_attempt.domain_id AND s.code = v_item.elem->>'skill_code'
        ) THEN
            CONTINUE;
        END IF;
        INSERT INTO public.r1_learning_paths (user_id, domain_id, skill_code, position, status)
        VALUES (
            v_user, v_attempt.domain_id, v_item.elem->>'skill_code',
            COALESCE((v_item.elem->>'position')::INT, 1),
            CASE WHEN v_item.elem->>'status' IN ('recommended','in_progress','mastered','skipped')
                 THEN v_item.elem->>'status' ELSE 'recommended' END
        )
        ON CONFLICT (user_id, domain_id, skill_code) DO UPDATE SET
            position = EXCLUDED.position,
            status = EXCLUDED.status;
    END LOOP;

    UPDATE public.r1_assessment_attempts
    SET status = 'completed', completed_at = CURRENT_TIMESTAMP
    WHERE id = p_attempt_id;

    UPDATE public.profiles
    SET r1_onboarded = TRUE, r1_onboarded_at = CURRENT_TIMESTAMP
    WHERE id = v_user;

    RETURN QUERY SELECT TRUE::BOOLEAN, v_stage::SMALLINT, v_level::SMALLINT, v_mastery::NUMERIC;
END;
$$;
