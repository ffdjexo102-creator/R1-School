-- ============================================================================
-- 20260816000003: r1_store_responses — consume the JSONB verdicts shape
-- ----------------------------------------------------------------------------
-- ROOT CAUSE of "Failed to store responses" (500 on every diagnostic submit):
--
-- Migration 20260814000008 redesigned `r1_grade_responses` to return JSONB
-- (the answer-key-oracle hardening: verdicts only, no per-question oracle
-- probing). It now RETURNS a JSONB array:
--
--     [{"question_id": "...", "is_correct": true|false}, ...]
--
-- but `r1_store_responses` (created in 20260815000003) still consumes it as a
-- TABLE (RETURNS TABLE) with `g.question_id` — which does not exist on a
-- JSONB value. Every store call therefore fails with:
--
--     ERROR 42703: column g.question_id does not exist
--
-- and the submit route surfaces the generic 500 "Failed to store responses".
--
-- This migration rewrites `r1_store_responses` to iterate the JSONB verdict
-- array from `r1_grade_responses` and join the question's grading_mode from
-- the canonical bank. Grading stays 100% inside the SECURITY DEFINER RPCs:
-- the answer key never leaves the database, first answer stays authoritative
-- (UNIQUE attempt_id+question_id, ON CONFLICT DO NOTHING), and human-review
-- items stay ungraded ('pending'). No grants change — CREATE OR REPLACE
-- preserves the existing EXECUTE grant to authenticated.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.r1_store_responses(
    p_attempt_id UUID,
    p_answers JSONB
)
RETURNS TABLE (question_id UUID, is_correct BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user UUID := auth.uid();
    v_grade RECORD;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.r1_assessment_attempts
        WHERE id = p_attempt_id AND user_id = v_user AND status = 'in_progress'
    ) THEN
        RAISE EXCEPTION 'Attempt not found or not in progress' USING ERRCODE = '42501';
    END IF;

    -- r1_grade_responses returns a JSONB array of verdicts
    -- ({"question_id": ..., "is_correct": ...}) — never a result table.
    FOR v_grade IN
        SELECT (verdict.value->>'question_id')::UUID AS question_id,
               (verdict.value->>'is_correct')::BOOLEAN AS is_correct,
               q.grading_mode
        FROM jsonb_array_elements(public.r1_grade_responses(p_attempt_id, p_answers)) AS verdict(value)
        JOIN public.r1_assessment_questions q ON q.id = (verdict.value->>'question_id')::UUID
    LOOP
        INSERT INTO public.r1_assessment_responses (
            attempt_id, question_id, user_answer, is_correct,
            response_time_ms, attempts_count, confidence, timed_out, review_status
        )
        SELECT
            p_attempt_id,
            v_grade.question_id,
            COALESCE(
                (SELECT a.value->'answer'
                 FROM jsonb_array_elements(p_answers) a
                 WHERE a.value->>'question_id' = v_grade.question_id::TEXT),
                '{}'::jsonb
            ),
            CASE WHEN v_grade.grading_mode = 'human_review' THEN NULL ELSE v_grade.is_correct END,
            ((SELECT (a.value->>'response_time_ms')::INT
              FROM jsonb_array_elements(p_answers) a
              WHERE a.value->>'question_id' = v_grade.question_id::TEXT))::INT,
            COALESCE(((SELECT (a.value->>'attempts_count')::INT
              FROM jsonb_array_elements(p_answers) a
              WHERE a.value->>'question_id' = v_grade.question_id::TEXT))::INT, 1),
            ((SELECT (a.value->>'confidence')::INT
              FROM jsonb_array_elements(p_answers) a
              WHERE a.value->>'question_id' = v_grade.question_id::TEXT))::INT,
            COALESCE(((SELECT (a.value->>'timed_out')::BOOLEAN
              FROM jsonb_array_elements(p_answers) a
              WHERE a.value->>'question_id' = v_grade.question_id::TEXT))::BOOLEAN, FALSE),
            CASE WHEN v_grade.grading_mode = 'human_review' THEN 'pending'
                 WHEN v_grade.is_correct THEN 'reviewed_correct'
                 ELSE 'reviewed_incorrect' END
        ON CONFLICT (attempt_id, question_id) DO NOTHING;
    END LOOP;

    RETURN QUERY
    SELECT r.question_id, r.is_correct
    FROM public.r1_assessment_responses r
    WHERE r.attempt_id = p_attempt_id;
END;
$$;