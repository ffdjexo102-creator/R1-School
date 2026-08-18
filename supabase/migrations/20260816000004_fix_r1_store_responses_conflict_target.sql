-- ============================================================================
-- 20260816000004: r1_store_responses — fix the ambiguous ON CONFLICT target
-- ----------------------------------------------------------------------------
-- ROOT CAUSE of the persistent 500 (HTTP) / 42702 (SQLSTATE):
--
-- The function declares  RETURNS TABLE(question_id uuid, is_correct boolean) —
-- its OUT parameters are PL/pgSQL VARIABLES in scope for the whole body. The
-- INSERT's conflict target was written as a bare column name:
--
--     ON CONFLICT (attempt_id, question_id) DO NOTHING
--
-- plpgsql parses the ON CONFLICT target as an expression list with variable
-- substitution, so `question_id` resolves to BOTH the OUT parameter variable
-- AND the `question_id` column of public.r1_assessment_responses →
-- PostgreSQL 42702 "column reference question_id is ambiguous" on the first
-- INSERT that follows a real grading verdict. (The earlier 42703 — JSONB
-- result consumed as a table — masked this latent failure; the JSONB fix
-- exposed it.)
--
-- FIX (minimal, single clause): bind the conflict target to the table's
-- unique constraint BY NAME instead of by bare column identifier. A
-- constraint name is an identifier, not an expression — PL/pgSQL variable
-- substitution cannot confuse it. Conflict handling semantics are unchanged:
-- UNIQUE (attempt_id, question_id) still absorbs duplicate submissions with
-- DO NOTHING (first answer stays authoritative, spec §12.6).
--
-- Scope of this change: ONLY the ON CONFLICT clause of r1_store_responses.
-- No RLS, grants, authentication, grading, or answer-key behavior changes.
-- CREATE OR REPLACE preserves the existing EXECUTE grant to authenticated.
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
        ON CONFLICT ON CONSTRAINT r1_assessment_responses_attempt_id_question_id_key DO NOTHING;
    END LOOP;

    RETURN QUERY
    SELECT r.question_id, r.is_correct
    FROM public.r1_assessment_responses r
    WHERE r.attempt_id = p_attempt_id;
END;
$$;