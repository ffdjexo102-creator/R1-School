-- ============================================================================
-- 20261018000003: r1_record_cycle_result - SQLSTATE 42883 "operator does not
--                 exist: record ->> unknown" in the timeline loop
--                 (R1 University D-04, P1 - second half, unmasked by
--                 migration 20261018000001)
-- ----------------------------------------------------------------------------
-- SYMPTOM: after migration 20261018000001 (the #variable_conflict fix) every
-- REAL application submit of an assessment cycle still failed. Reproduced
-- app-level on the live system (monthly cycle cb5568a6-ed6c-4fcc-8206-6efe4299a90c,
-- qa-student): POST /api/r1/assessments/submit -> HTTP 500 "Failed to record
-- cycle result", cycle stayed 'open'. Reproduced at the RPC level (PostgREST,
-- user JWT) and directly in psql with the app-shaped payload:
--     ERROR 42883: operator does not exist: record ->> unknown
--     QUERY: (v_tl->>'event_type') IS NULL OR
--            char_length(v_tl->>'event_type') > 60
--     CONTEXT: PL/pgSQL function r1_record_cycle_result(uuid,jsonb) line 182
--              at IF
--
-- ROOT CAUSE: the timeline FOR-loop variable was declared `v_tl RECORD` but
-- used with JSONB operators (v_tl->>'event_type', v_tl->>'source_id',
-- v_tl->'payload'). `->>`/`->` have no RECORD -> unknown overload, so the
-- loop raises 42883 the first time it runs - i.e. for EVERY non-empty
-- timeline. The defect has existed since the function's creation (the original
-- 20260815000003 migration declared v_tl RECORD too) and was hidden behind the
-- earlier 42702: execution died at the mastery_pct projection long before
-- reaching the loop. The verification of migration 20261018000001 passed
-- because its probe payload carried an EMPTY timeline, so the loop body never
-- ran; the application always sends at least the 'assessment_completed' event.
--
-- FIX: declare the loop variable as what it actually iterates -
--     v_tl JSONB
-- (jsonb_array_elements yields SETOF jsonb; `FOR v_tl IN SELECT * FROM
-- jsonb_array_elements(...)` is a valid scalar-target FOR loop). One line; the
-- body is otherwise byte-identical to the live deployment after migration
-- 20261018000001 (md5 of prosrc 778171d2926cecdbf5241288d956c3a0).
-- Signature, RETURNS TABLE, SECURITY DEFINER, search_path and grants
-- unchanged.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.r1_record_cycle_result(
    p_cycle_id UUID,
    p_payload JSONB
)
RETURNS TABLE (ok BOOLEAN, pct NUMERIC, passed BOOLEAN, mastery_pct NUMERIC)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
    v_user UUID := auth.uid();
    v_cycle RECORD;
    v_domain_config JSONB;
    v_levels_per_stage INT;
    v_correct INT;
    v_total INT;
    v_pct NUMERIC;
    v_pass_mark NUMERIC;
    v_passed BOOLEAN;
    v_prev RECORD;
    v_mastery NUMERIC;
    v_level INT;
    v_decision TEXT;
    v_new_stage INT;
    v_new_level INT;
    v_weekly INT;
    v_monthly INT;
    v_year_ok BOOLEAN;
    v_project_ok BOOLEAN;
    v_evidence JSONB;
    v_reasons JSONB;
    v_timeline JSONB;
    v_tl JSONB;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;

    SELECT c.user_id, c.domain_id, c.cycle_type, c.cycle_key, c.attempt_id, c.status
    INTO v_cycle
    FROM public.r1_learner_assessments c
    WHERE c.id = p_cycle_id FOR UPDATE;

    IF v_cycle.user_id IS NULL OR v_cycle.user_id <> v_user THEN
        RAISE EXCEPTION 'Cycle not found' USING ERRCODE = '42501';
    END IF;
    IF v_cycle.status <> 'open' THEN
        RAISE EXCEPTION 'Cycle is not open' USING ERRCODE = '55000';
    END IF;

    IF jsonb_typeof(p_payload) <> 'object' THEN
        RAISE EXCEPTION 'Invalid payload' USING ERRCODE = '22023';
    END IF;
    IF pg_column_size(p_payload) > 262144 THEN
        RAISE EXCEPTION 'Payload too large' USING ERRCODE = '22023';
    END IF;

    -- Derive the verdict from server-graded responses only (mirror of
    -- scoreAssessment: human-review items carry no evidence until graded).
    IF v_cycle.attempt_id IS NULL THEN
        RAISE EXCEPTION 'Cycle has no attempt' USING ERRCODE = '55000';
    END IF;
    SELECT COUNT(*) FILTER (WHERE r.is_correct), COUNT(*) FILTER (WHERE r.is_correct IS NOT NULL)
    INTO v_correct, v_total
    FROM public.r1_assessment_responses r
    WHERE r.attempt_id = v_cycle.attempt_id;

    IF v_total = 0 THEN
        RAISE EXCEPTION 'Attempt has no graded responses' USING ERRCODE = '55000';
    END IF;
    v_pct := ROUND(100.0 * v_correct / v_total);

    v_pass_mark := CASE v_cycle.cycle_type
        WHEN 'yearly' THEN 75 ELSE 70 END;
    v_passed := v_pct >= v_pass_mark;

    -- ── Current placement + mastery EMA (alpha 0.15) ────────────────────────
    SELECT stage_number, level_number, mastery_pct INTO v_prev
    FROM public.r1_learner_placements
    WHERE user_id = v_user AND domain_id = v_cycle.domain_id;
    IF v_prev.stage_number IS NULL THEN
        RAISE EXCEPTION 'No placement for this learner' USING ERRCODE = '55000';
    END IF;

    v_domain_config := (SELECT config FROM public.r1_domains WHERE id = v_cycle.domain_id);
    v_levels_per_stage := GREATEST(1, COALESCE((v_domain_config->>'levels_per_stage')::INT, 4));

    v_mastery := ROUND((COALESCE(v_prev.mastery_pct, 0)::NUMERIC
                        + 0.15 * (v_pct - COALESCE(v_prev.mastery_pct, 0)::NUMERIC))::NUMERIC, 2);
    v_level := LEAST(v_levels_per_stage,
                     GREATEST(1, 1 + FLOOR(v_mastery / (100.0 / v_levels_per_stage))));

    -- ── Decision validation (mirror of buildProgressionDecision invariants) ─
    -- The engine compares PRE-observation mastery/level evidence; the EMA
    -- mastery above (v_mastery) is only used for the resulting placement.
    v_decision := COALESCE(p_payload->>'decision', 'none');
    IF v_decision NOT IN ('level_up', 'stage_up', 'none') THEN
        RAISE EXCEPTION 'Invalid decision' USING ERRCODE = '22023';
    END IF;

    v_new_stage := v_prev.stage_number;
    v_new_level := v_prev.level_number;

    -- Prior completed-pass evidence (the current cycle is still 'open', so
    -- it is excluded — mirror of fetchCyclePassCounts before finalize).
    SELECT COUNT(*) INTO v_weekly
    FROM public.r1_learner_assessments
    WHERE user_id = v_user AND domain_id = v_cycle.domain_id
      AND cycle_type = 'weekly' AND status = 'completed' AND passed
      AND completed_at >= CURRENT_TIMESTAMP - INTERVAL '30 days';
    SELECT COUNT(*) INTO v_monthly
    FROM public.r1_learner_assessments
    WHERE user_id = v_user AND domain_id = v_cycle.domain_id
      AND cycle_type = 'monthly' AND status = 'completed' AND passed
      AND completed_at >= CURRENT_TIMESTAMP - INTERVAL '30 days';

    IF v_decision = 'level_up' THEN
        -- level_advance: mastery >= 70, pct >= 70, >= 1 prior weekly pass.
        IF NOT (v_pct >= 70 AND v_prev.mastery_pct >= 70 AND v_weekly >= 1
                AND v_prev.level_number < v_levels_per_stage) THEN
            RAISE EXCEPTION 'Level advancement requirements not met'
                USING ERRCODE = '22023';
        END IF;
        v_new_level := v_prev.level_number + 1;
    ELSIF v_decision = 'stage_up' THEN
        -- stage_advance: stricter bar + evidence, only at the stage cap.
        IF NOT (v_pct >= 75 AND v_prev.mastery_pct >= 75
                AND v_prev.level_number >= v_levels_per_stage) THEN
            RAISE EXCEPTION 'Stage advancement requirements not met'
                USING ERRCODE = '22023';
        END IF;
        SELECT EXISTS (
            SELECT 1 FROM public.r1_learner_assessments
            WHERE user_id = v_user AND domain_id = v_cycle.domain_id
              AND cycle_type = 'yearly' AND status = 'completed' AND passed
        ) INTO v_year_ok;
        SELECT EXISTS (
            SELECT 1 FROM public.projects
            WHERE student_id = v_user AND evaluation_score IS NOT NULL
              AND evaluation_score >= 50 AND evaluated_at IS NOT NULL
        ) INTO v_project_ok;
        IF NOT (v_weekly >= 4 AND v_monthly >= 2 AND v_year_ok AND v_project_ok) THEN
            RAISE EXCEPTION 'Stage advancement evidence requirements not met'
                USING ERRCODE = '22023';
        END IF;
        v_new_stage := v_prev.stage_number + 1;
        v_new_level := 1;
    END IF;

    -- ── Payload (display/audit only, bounded) ────────────────────────────────
    v_evidence := COALESCE(p_payload->'evidence', '{}'::jsonb);
    v_reasons := COALESCE(p_payload->'reasons', '[]'::jsonb);
    IF jsonb_typeof(v_reasons) <> 'array' OR jsonb_array_length(v_reasons) > 20 THEN
        RAISE EXCEPTION 'Invalid reasons' USING ERRCODE = '22023';
    END IF;
    v_timeline := COALESCE(p_payload->'timeline', '[]'::jsonb);
    IF jsonb_typeof(v_timeline) <> 'array' OR jsonb_array_length(v_timeline) > 5 THEN
        RAISE EXCEPTION 'Invalid timeline' USING ERRCODE = '22023';
    END IF;

    -- ── Writes ───────────────────────────────────────────────────────────────
    UPDATE public.r1_learner_assessments
    SET status = 'completed',
        score = v_pct,
        passed = v_passed,
        results = jsonb_build_object('score', v_pct, 'correct', v_correct, 'total', v_total, 'passed', v_passed),
        progression = COALESCE(p_payload->'progression', '{}'::jsonb),
        completed_at = CURRENT_TIMESTAMP
    WHERE id = p_cycle_id;

    UPDATE public.r1_learner_placements
    SET stage_number = v_new_stage,
        level_number = v_new_level,
        mastery_pct = v_mastery
    WHERE user_id = v_user AND domain_id = v_cycle.domain_id;

    INSERT INTO public.r1_progression_decisions (
        user_id, domain_id, decision_type, from_stage, from_level, to_stage, to_level,
        evidence, reasons
    )
    VALUES (
        v_user, v_cycle.domain_id, v_decision,
        v_prev.stage_number, v_prev.level_number, v_new_stage, v_new_level,
        v_evidence, v_reasons
    );

    FOR v_tl IN SELECT * FROM jsonb_array_elements(v_timeline)
    LOOP
        IF (v_tl->>'event_type') IS NULL OR char_length(v_tl->>'event_type') > 60 THEN
            CONTINUE;
        END IF;
        INSERT INTO public.r1_progression_timeline (
            user_id, domain_id, event_type, source_id, payload
        )
        VALUES (
            v_user, v_cycle.domain_id, v_tl->>'event_type',
            CASE WHEN (v_tl->>'source_id') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
                 THEN (v_tl->>'source_id')::UUID ELSE NULL END,
            COALESCE(v_tl->'payload', '{}'::jsonb)
        );
    END LOOP;

    IF v_cycle.attempt_id IS NOT NULL THEN
        UPDATE public.r1_assessment_attempts
        SET status = 'completed', completed_at = CURRENT_TIMESTAMP
        WHERE id = v_cycle.attempt_id;
    END IF;

    RETURN QUERY SELECT TRUE::BOOLEAN, v_pct, v_passed, v_mastery::NUMERIC;
END;

$$;