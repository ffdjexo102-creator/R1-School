-- ============================================================================
-- 20260814000008: answer-key read safety
--
-- WHY: the client API already strips correct_answer/explanation/rubric from
-- every payload, but RLS on r1_assessment_questions allowed ANY authenticated
-- user to read those columns directly via PostgREST (proven live). This
-- migration closes the database exposure while keeping server-side grading
-- and the staff review workflow fully functional:
--
--   1. COLUMN-LEVEL GRANTS — learners can read only the safe question
--      fields (id, prompt, options, difficulty, scoring_metadata, ...);
--      correct_answer and explanation are removed from the SELECT
--      privileges of anon/authenticated entirely. Direct REST reads of the
--      answer key are impossible for every app session.
--
--   2. SECURITY DEFINER r1_grade_responses — the assessment pipeline grades
--      against the canonical answer INSIDE the database. The function:
--        - verifies the caller owns the attempt (auth.uid()),
--        - verifies the attempt is still in_progress,
--        - verifies every graded question belongs to the attempt's own
--          question_ids (legacy attempts are backfilled by the app on
--          resume, so this is always set by the time a form is submitted),
--        - returns ONLY the boolean verdict per question — the canonical
--          answer never leaves the database.
--
--   3. SECURITY DEFINER r1_question_rubrics — staff-only (is_admin() or
--      is_teacher(), enforced INSIDE the function body, so even a direct
--      RPC call from a learner session is rejected) — used by the review
--      queue to show the grading rubric to authorized reviewers.
--
-- No grading logic is weakened: the comparison performed by
-- r1_grade_responses is exactly the canonical `String(answer) ===
-- String(correct_answer)` rule the engine already used.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Column-level security: learners lose SELECT on the answer key columns
-- ---------------------------------------------------------------------------
REVOKE SELECT ON TABLE public.r1_assessment_questions FROM anon;
REVOKE SELECT ON TABLE public.r1_assessment_questions FROM authenticated;

GRANT SELECT (
    id,
    domain_id,
    stage_number,
    level_number,
    skill_code,
    difficulty,
    question_type,
    grading_mode,
    cognitive_target,
    prompt,
    options,
    scoring_metadata,
    is_active,
    created_at
) ON TABLE public.r1_assessment_questions TO authenticated;

COMMENT ON TABLE public.r1_assessment_questions IS
'Deterministic diagnostic items. correct_answer stores the canonical answer
(multiple_choice: option index; true_false: boolean; free_text: rubric).
SECURITY: correct_answer/explanation are NOT selectable by anon/authenticated
(column-level grants, migration 0008) — grading happens through SECURITY
DEFINER r1_grade_responses and staff reads through r1_question_rubrics.';

-- ---------------------------------------------------------------------------
-- 2. Server-side grading gateway (SECURITY DEFINER, verdicts only)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.r1_grade_responses(p_attempt_id UUID, p_answers JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_attempt RECORD;
    v_question_ids UUID[];
    v_item JSONB;
    v_qid UUID;
    v_correct BOOLEAN;
    v_result JSONB := '[]'::jsonb;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
    END IF;

    SELECT user_id, status, question_ids INTO v_attempt
    FROM public.r1_assessment_attempts
    WHERE id = p_attempt_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Assessment attempt not found';
    END IF;
    IF v_attempt.user_id <> v_uid THEN
        RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
    END IF;
    IF v_attempt.status <> 'in_progress' THEN
        RAISE EXCEPTION 'Assessment attempt is not in progress';
    END IF;
    IF v_attempt.question_ids IS NULL OR jsonb_array_length(v_attempt.question_ids) = 0 THEN
        RETURN '[]'::jsonb;
    END IF;
    v_question_ids := ARRAY(
        SELECT x::uuid FROM jsonb_array_elements_text(v_attempt.question_ids) AS t(x)
    );

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_answers) LOOP
        BEGIN
            v_qid := (v_item ->> 'question_id')::uuid;
        EXCEPTION WHEN OTHERS THEN
            CONTINUE;
        END;
        IF NOT (v_qid = ANY (v_question_ids)) THEN
            CONTINUE;
        END IF;

        SELECT (
            COALESCE(v_item ->> 'answer', '') = COALESCE(q.correct_answer #>> '{}', '')
        ) INTO v_correct
        FROM public.r1_assessment_questions q
        WHERE q.id = v_qid AND q.is_active;
        IF NOT FOUND THEN
            CONTINUE;
        END IF;

        v_result := v_result || jsonb_build_object('question_id', v_qid, 'is_correct', v_correct);
    END LOOP;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.r1_grade_responses(UUID, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.r1_grade_responses(UUID, JSONB) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Staff-only rubric gateway for the review workflow
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.r1_question_rubrics(p_ids UUID[])
RETURNS TABLE (id UUID, rubric JSONB)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT (public.is_admin() OR public.is_teacher()) THEN
        RAISE EXCEPTION 'Insufficient permissions: staff required'
            USING ERRCODE = '42501';
    END IF;
    RETURN QUERY
        SELECT q.id, q.correct_answer
        FROM public.r1_assessment_questions q
        WHERE q.id = ANY (p_ids);
END;
$$;

REVOKE ALL ON FUNCTION public.r1_question_rubrics(UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.r1_question_rubrics(UUID[]) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Reload the PostgREST schema cache so the new grants apply immediately
-- ---------------------------------------------------------------------------
NOTIFY pgrst, 'reload schema';