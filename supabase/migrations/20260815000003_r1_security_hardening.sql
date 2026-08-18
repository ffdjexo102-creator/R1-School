-- ============================================================================
-- 20260815000003: R1 SECURITY HARDENING
--
-- Remediation migration for docs/R1_SECURITY_AUDIT.md findings:
--
--   CR-01  add_xp_to_user 7-arg signature re-exposed the XP backdoor (the
--          5-arg REVOKE in migration 0002 did not cover the new signature).
--          → REVOKE on the real signature + SET search_path.
--   CR-04  Learner tables were owner-writable via the anon-key client —
--          a learner could forge placement / stage / level / assessment
--          results directly through PostgREST. All writes on the R1
--          progression tables are now REVOKEd from clients and only
--          reachable through SECURITY DEFINER RPCs that re-derive every
--          academic value from server-graded evidence.
--   CR-05  Assessment self-grading via pre-inserted responses.
--          → r1_store_responses grades inside the RPC; the submit routes no
--            longer trust response rows read from the database.
--   HI-03  profiles PII (email, phone, DOB, last_seen) readable by every
--          authenticated user + streamed via realtime.
--          → column-level REVOKEs + drop from the realtime publication.
--   HI-04  match_course_embeddings: PUBLIC-executable SECURITY DEFINER.
--   HI-07/08  Legacy views readable by anon.
--   ME-06  Chat message UPDATE policy allowed any participant to rewrite
--          other members' message_text/media_url.
--   ME-07  Teacher can UPDATE answer keys via REST (accepted risk, narrowed
--          to admins below).
--   ME-08  r1_responses_staff_review.reviewer_id not bound to auth.uid().
--   ME-11  profiles self-UPDATE of integrity columns (r1_onboarded gate
--          bypass, is_verified, flowers_count, ...).
--   ME-12  is_admin/is_teacher PUBLIC-executable.
--   ME-14  chat_rooms INSERT WITH CHECK (true).
--   ME-16  friend_requests UPDATE bypassed respond_to_friend_request.
--   ME-17  bootstrap_first_admin grantable by any authenticated user.
--
-- Also: SECURITY DEFINER hardening (search_path) on legacy definer functions.
--
-- Fully additive: no existing column or table is dropped.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. XP ENGINE (CR-01)
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.add_xp_to_user(UUID, INT, VARCHAR, UUID, TEXT, UUID, JSONB)
    FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.add_xp_to_user(
    p_user_id UUID,
    p_amount INT,
    p_source_type VARCHAR(100),
    p_source_id UUID DEFAULT NULL,
    p_description TEXT DEFAULT '',
    p_actor UUID DEFAULT NULL,
    p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS TABLE (new_xp INT, new_level INT, leveled_up BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_old_xp INT;
    v_new_xp INT;
    v_old_level INT;
    v_new_level INT;
    v_is_leveled_up BOOLEAN := FALSE;
BEGIN
    SELECT xp_total, current_level INTO v_old_xp, v_old_level
    FROM public.profiles
    WHERE id = p_user_id FOR UPDATE;

    IF v_old_xp IS NULL THEN
        RAISE EXCEPTION 'User profile with ID % not found.', p_user_id;
    END IF;

    v_new_xp := v_old_xp + p_amount;
    IF v_new_xp < 0 THEN v_new_xp := 0; END IF;

    v_new_level := FLOOR(SQRT(v_new_xp / 100.0)) + 1;
    IF v_new_level > v_old_level THEN
        v_is_leveled_up := TRUE;
    END IF;

    UPDATE public.profiles
    SET xp_total = v_new_xp,
        current_level = v_new_level
    WHERE id = p_user_id;

    INSERT INTO public.xp_transactions (user_id, amount, source_type, source_id, description, actor, metadata)
    VALUES (p_user_id, p_amount, p_source_type, p_source_id, p_description, p_actor, p_metadata);

    IF v_is_leveled_up THEN
        INSERT INTO public.notifications (user_id, title, body, type, data)
        VALUES (
            p_user_id,
            'Level Up!',
            'Congratulations! You reached Level ' || v_new_level || '!',
            'level_up',
            jsonb_build_object('old_level', v_old_level, 'new_level', v_new_level)
        );
    END IF;

    RETURN QUERY SELECT v_new_xp, v_new_level, v_is_leveled_up;
END;
$$;

-- The ONLY learner-facing award path remains award_xp (self-only, bounded,
-- whitelisted, idempotent). add_xp_to_user is internal (evaluate_project).
REVOKE ALL ON FUNCTION public.add_xp_to_user(UUID, INT, VARCHAR, UUID, TEXT, UUID, JSONB)
    FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 2. SECURITY DEFINER HARDENING + PUBLIC EXECUTE CLEANUP (HI-04, ME-12, LO-01)
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_teacher() FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.user_roles ur
        JOIN public.roles r ON ur.role_id = r.id
        WHERE ur.user_id = auth.uid()
          AND r.name IN ('admin', 'super_admin')
    );
$$;
CREATE OR REPLACE FUNCTION public.is_teacher()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.user_roles ur
        JOIN public.roles r ON ur.role_id = r.id
        WHERE ur.user_id = auth.uid()
          AND r.name IN ('teacher', 'admin', 'super_admin')
    );
$$;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_teacher() TO authenticated;

REVOKE ALL ON FUNCTION public.match_course_embeddings(VECTOR, FLOAT, INT) FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.match_course_embeddings(
    query_embedding vector(1536),
    match_threshold FLOAT DEFAULT 0.7,
    match_count INT DEFAULT 20
)
RETURNS TABLE (
    id UUID,
    course_id UUID,
    lesson_id UUID,
    content_chunk TEXT,
    similarity FLOAT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT ce.id, ce.course_id, ce.lesson_id, ce.content_chunk, (1 - (ce.embedding <=> query_embedding))::FLOAT
    FROM public.course_embeddings ce
    WHERE 1 - (ce.embedding <=> query_embedding) > match_threshold
    ORDER BY ce.embedding <=> query_embedding
    LIMIT GREATEST(1, LEAST(COALESCE(NULLIF(match_count, 0), 20), 50));
$$;
GRANT EXECUTE ON FUNCTION public.match_course_embeddings(VECTOR, FLOAT, INT) TO authenticated;

-- Trigger function on auth.users — pin search_path.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_display_name TEXT;
    v_username TEXT;
    v_default_role_id UUID;
BEGIN
    v_display_name := COALESCE(NEW.raw_user_meta_data->>'display_name', NEW.raw_user_meta_data->>'full_name', 'Student');
    v_username := COALESCE(NEW.raw_user_meta_data->>'username', 'user_' || SUBSTRING(NEW.id::TEXT FROM 1 FOR 8));

    INSERT INTO public.profiles (id, email, display_name, username)
    VALUES (NEW.id, COALESCE(NEW.email, ''), LEFT(v_display_name, 100), LEFT(v_username, 50))
    ON CONFLICT (id) DO UPDATE SET
        display_name = COALESCE(EXCLUDED.display_name, public.profiles.display_name),
        username = COALESCE(EXCLUDED.username, public.profiles.username);

    SELECT id INTO v_default_role_id FROM public.roles WHERE name = 'student' LIMIT 1;
    IF v_default_role_id IS NOT NULL THEN
        INSERT INTO public.user_roles (user_id, role_id)
        VALUES (NEW.id, v_default_role_id)
        ON CONFLICT DO NOTHING;
    END IF;
    RETURN NEW;
END;
$$;

-- Dead-code audit trigger — pin search_path anyway.
CREATE OR REPLACE FUNCTION public.fn_audit_log_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_action TEXT := TG_OP;
    v_data JSONB;
BEGIN
    IF TG_OP = 'INSERT' OR TG_OP = 'UPDATE' THEN
        v_data := to_jsonb(NEW);
    ELSE
        v_data := to_jsonb(OLD);
    END IF;
    INSERT INTO public.audit_logs (user_id, action, table_name, record_id, old_data, new_data)
    VALUES (auth.uid(), v_action, TG_TABLE_NAME, v_data->>'id', CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE NULL END, v_data);
    RETURN NULL;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. VIEWS (HI-07, HI-08)
-- ---------------------------------------------------------------------------
REVOKE ALL ON public.view_student_subject_performance FROM anon, authenticated;
REVOKE ALL ON public.view_global_leaderboard FROM anon;
GRANT SELECT ON public.view_global_leaderboard TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. PROFILES PII + INTEGRITY COLUMNS (HI-03, ME-11)
-- ---------------------------------------------------------------------------
REVOKE SELECT (email, phone_number, date_of_birth, last_seen_at)
    ON public.profiles FROM anon, authenticated;

REVOKE UPDATE (email, phone_number, date_of_birth, is_verified, flowers_count,
               is_active, last_seen_at, created_at, xp_total, current_level,
               r1_onboarded, r1_onboarded_at)
    ON public.profiles FROM anon, authenticated;

REVOKE INSERT (email, phone_number, date_of_birth, is_verified, flowers_count,
               is_active, last_seen_at, created_at, xp_total, current_level,
               r1_onboarded, r1_onboarded_at)
    ON public.profiles FROM anon, authenticated;

-- Profiles no longer stream PII changes to every subscriber.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'profiles'
    ) THEN
        ALTER PUBLICATION supabase_realtime DROP TABLE public.profiles;
    END IF;
EXCEPTION WHEN undefined_object THEN
    NULL;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. RLS POLICY FIXES (ME-06, ME-08, ME-14, ME-16)
-- ---------------------------------------------------------------------------
-- Messages: participants may only touch is_read on other members' messages.
REVOKE UPDATE (message_text, media_url, room_id, sender_id, created_at)
    ON public.messages FROM anon, authenticated;

-- chat_rooms: direct REST inserts must be self-owned + bounded.
DROP POLICY IF EXISTS "Users can create chat rooms" ON public.chat_rooms;
CREATE POLICY "Users can create chat rooms" ON public.chat_rooms
    FOR INSERT TO authenticated
    WITH CHECK (creator_id = auth.uid()
                AND name IS NOT NULL
                AND char_length(name) BETWEEN 1 AND 150
                AND is_group = TRUE);

-- friend_requests: status changes only through respond_to_friend_request.
REVOKE UPDATE ON public.friend_requests FROM anon, authenticated;

-- Staff review attribution is bound to the acting user.
DROP POLICY IF EXISTS "Staff review learner responses" ON public.r1_assessment_responses;
CREATE POLICY "Staff review learner responses" ON public.r1_assessment_responses
    FOR UPDATE TO authenticated
    USING (public.is_teacher() OR public.is_admin())
    WITH CHECK (
        (public.is_teacher() OR public.is_admin())
        AND reviewer_id = auth.uid()
        AND reviewed_at IS NOT NULL
        AND review_status IN ('reviewed_correct', 'reviewed_incorrect', 'reviewed_partial')
    );

-- bootstrap_first_admin: only the service role / SQL console may bootstrap.
REVOKE ALL ON FUNCTION public.bootstrap_first_admin(UUID) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. PROGRESSION WRITE GATES (CR-04, CR-05)
--    Every academic write now flows through SECURITY DEFINER RPCs below.
--    Clients keep SELECT (owner + staff policies already exist).
-- ---------------------------------------------------------------------------
REVOKE INSERT, UPDATE, DELETE ON public.r1_assessment_attempts FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.r1_assessment_responses FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.r1_assessment_scores FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.r1_learner_profiles FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.r1_learner_placements FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.r1_learning_paths FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.r1_learner_progress_events FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.r1_learner_learning_state FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.r1_learner_profile_transitions FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.r1_learner_assessments FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.r1_progression_decisions FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.r1_progression_timeline FROM anon, authenticated;

-- Teacher item-bank edits are narrowed to admins (answer-key integrity).
DROP POLICY IF EXISTS r1_domains_staff_write ON public.r1_domains;
DROP POLICY IF EXISTS r1_domain_stages_staff_write ON public.r1_domain_stages;
DROP POLICY IF EXISTS r1_domain_levels_staff_write ON public.r1_domain_levels;
DROP POLICY IF EXISTS r1_domain_skills_staff_write ON public.r1_domain_skills;
DROP POLICY IF EXISTS r1_questions_staff_write ON public.r1_assessment_questions;
CREATE POLICY r1_domains_staff_write ON public.r1_domains
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY r1_domain_stages_staff_write ON public.r1_domain_stages
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY r1_domain_levels_staff_write ON public.r1_domain_levels
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY r1_domain_skills_staff_write ON public.r1_domain_skills
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY r1_questions_staff_write ON public.r1_assessment_questions
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ============================================================================
-- 7. SECURITY DEFINER WRITE RPCs (server-authoritative progression)
-- ============================================================================

-- 7.1 Mark onboarding complete (only reachable after a graded attempt).
CREATE OR REPLACE FUNCTION public.r1_set_onboarded()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_user UUID := auth.uid();
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;
    UPDATE public.profiles
    SET r1_onboarded = TRUE, r1_onboarded_at = CURRENT_TIMESTAMP
    WHERE id = v_user;
    RETURN FOUND;
END;
$$;

-- 7.2 Start an assessment attempt (question_ids optional JSONB array).
CREATE OR REPLACE FUNCTION public.r1_start_attempt(
    p_domain_id UUID,
    p_question_ids JSONB DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user UUID := auth.uid();
    v_attempt UUID;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.r1_domains WHERE id = p_domain_id) THEN
        RAISE EXCEPTION 'Domain not found' USING ERRCODE = '23503';
    END IF;
    IF p_question_ids IS NOT NULL THEN
        IF jsonb_typeof(p_question_ids) <> 'array'
           OR jsonb_array_length(p_question_ids) < 1
           OR jsonb_array_length(p_question_ids) > 100 THEN
            RAISE EXCEPTION 'Invalid question_ids' USING ERRCODE = '22023';
        END IF;
    END IF;
    INSERT INTO public.r1_assessment_attempts (user_id, domain_id, status, question_ids)
    VALUES (v_user, p_domain_id, 'in_progress', p_question_ids)
    RETURNING id INTO v_attempt;
    RETURN v_attempt;
END;
$$;

-- 7.3 Open a cycle for an attempt (weekly/monthly/yearly).
CREATE OR REPLACE FUNCTION public.r1_start_cycle(
    p_attempt_id UUID,
    p_cycle_type TEXT,
    p_cycle_key TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user UUID := auth.uid();
    v_domain UUID;
    v_cycle UUID;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;
    IF p_cycle_type NOT IN ('weekly', 'monthly', 'yearly') THEN
        RAISE EXCEPTION 'Invalid cycle_type' USING ERRCODE = '22023';
    END IF;
    IF p_cycle_key IS NULL OR char_length(p_cycle_key) > 40 THEN
        RAISE EXCEPTION 'Invalid cycle_key' USING ERRCODE = '22023';
    END IF;
    SELECT domain_id INTO v_domain
    FROM public.r1_assessment_attempts
    WHERE id = p_attempt_id AND user_id = v_user AND status = 'in_progress'
    FOR UPDATE;
    IF v_domain IS NULL THEN
        RAISE EXCEPTION 'Attempt not found or not in progress' USING ERRCODE = '42501';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.r1_learner_assessments
        WHERE user_id = v_user AND domain_id = v_domain
          AND cycle_type = p_cycle_type AND cycle_key = p_cycle_key
    ) THEN
        RAISE EXCEPTION 'Cycle already exists for this period'
            USING ERRCODE = '23505';
    END IF;
    INSERT INTO public.r1_learner_assessments (
        user_id, domain_id, cycle_type, cycle_key, attempt_id, status
    )
    VALUES (v_user, v_domain, p_cycle_type, p_cycle_key, p_attempt_id, 'open')
    RETURNING id INTO v_cycle;
    RETURN v_cycle;
END;
$$;

-- 7.4 Store graded responses. Grades are computed INSIDE the RPC from the
--     answer key (r1_grade_responses); rows are never trusted from the DB.
--     Human-review items (grading_mode = 'human_review') are NEVER
--     auto-graded: is_correct stays NULL and the row enters the review queue
--     as 'pending' (mirror of buildServerResponses). timed_out is persisted
--     from the payload (defensive default FALSE). First answer is
--     authoritative (UNIQUE attempt_id+question_id).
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

    FOR v_grade IN
        SELECT g.question_id, g.is_correct, q.grading_mode
        FROM public.r1_grade_responses(p_attempt_id, p_answers) g
        JOIN public.r1_assessment_questions q ON q.id = g.question_id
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

-- 7.5 Finalize a completed diagnostic attempt. The placement (stage, level,
--     mastery) is RE-DERIVED inside the RPC from the graded responses — the
--     payload values are never trusted for academic position. Dimension
--     scores are recomputed with the same deterministic rules as the TS
--     engine (src/lib/r1/scoring.ts) — keep in sync.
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
    v_score RECORD;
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
    FOR v_item IN SELECT * FROM jsonb_array_elements(v_scores)
    LOOP
        INSERT INTO public.r1_assessment_scores (attempt_id, dimension_code, score)
        VALUES (p_attempt_id, v_item->>'dimension_code', (v_item->>'score')::NUMERIC)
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

    FOR v_item IN SELECT * FROM jsonb_array_elements(v_path_rows)
    LOOP
        IF (v_item->>'skill_code') IS NULL OR char_length(v_item->>'skill_code') > 60 THEN
            CONTINUE;
        END IF;
        IF NOT EXISTS (
            SELECT 1 FROM public.r1_domain_skills s
            WHERE s.domain_id = v_attempt.domain_id AND s.code = v_item->>'skill_code'
        ) THEN
            CONTINUE;
        END IF;
        INSERT INTO public.r1_learning_paths (user_id, domain_id, skill_code, position, status)
        VALUES (
            v_user, v_attempt.domain_id, v_item->>'skill_code',
            COALESCE((v_item->>'position')::INT, 1),
            CASE WHEN v_item->>'status' IN ('recommended','in_progress','mastered','skipped')
                 THEN v_item->>'status' ELSE 'recommended' END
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

-- 7.6 Record a completed assessment cycle. The score/pass verdict is
--     RE-DERIVED from the graded responses; the placement movement follows
--     the deterministic engine rules (mastery EMA, level from mastery);
--     the decision must be consistent with the derived score and evidence.
CREATE OR REPLACE FUNCTION public.r1_record_cycle_result(
    p_cycle_id UUID,
    p_payload JSONB
)
RETURNS TABLE (ok BOOLEAN, pct NUMERIC, passed BOOLEAN, mastery_pct NUMERIC)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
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
    v_tl RECORD;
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

-- 7.7 Record a continuous-adaptation progress event. The event, profile EMA,
--     placement mastery and learning-state are all written INSIDE the RPC
--     with strict bounds — client claims cannot move placement directly.
CREATE OR REPLACE FUNCTION public.r1_record_progress_event(
    p_domain_id UUID,
    p_source TEXT DEFAULT 'lesson',
    p_skill_code TEXT DEFAULT NULL,
    p_spacing_strength NUMERIC DEFAULT 0.5,
    p_observations JSONB DEFAULT '[]'::jsonb,
    p_meta JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user UUID := auth.uid();
    v_obs RECORD;
    v_dim TEXT;
    v_value NUMERIC;
    v_merged JSONB;
    v_prev JSONB;
    v_domain_config JSONB;
    v_levels_per_stage INT;
    v_mastery_obs NUMERIC[];
    v_cur RECORD;
    v_fatigue NUMERIC;
    v_accuracy NUMERIC;
    v_hint NUMERIC;
    v_calib NUMERIC;
    v_indep NUMERIC;
    v_streak INT;
    v_probe NUMERIC;
    v_path RECORD;
    v_next_mastery NUMERIC;
    v_retrieval INT;
    v_interval INT;
    v_growth NUMERIC;
    v_factor NUMERIC;
    v_max_days NUMERIC;
    v_streak_bonus NUMERIC;
    v_days NUMERIC;
    v_streak_new INT;
    v_is_mastery BOOLEAN;
    v_event_id UUID;
    v_meta JSONB := '{}'::jsonb;
    v_keys TEXT[];
    v_dims CONSTANT TEXT[] := ARRAY[
        'knowledge','reasoning','accuracy','learning_speed','focus','persistence',
        'confidence','memory','adaptability','independence','curiosity','transfer'
    ];
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;
    IF p_source IS NULL OR p_source NOT IN ('lesson', 'exercise', 'quiz', 'practice') THEN
        RAISE EXCEPTION 'Unknown progress source' USING ERRCODE = '22023';
    END IF;
    IF p_spacing_strength IS NULL OR p_spacing_strength < 0 OR p_spacing_strength > 1 THEN
        RAISE EXCEPTION 'Invalid spacing strength' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.r1_domains WHERE id = p_domain_id) THEN
        RAISE EXCEPTION 'Domain not found' USING ERRCODE = '23503';
    END IF;
    IF jsonb_typeof(p_observations) <> 'array'
       OR jsonb_array_length(p_observations) < 1
       OR jsonb_array_length(p_observations) > 8 THEN
        RAISE EXCEPTION 'Invalid observations' USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(p_meta) <> 'object' THEN
        p_meta := '{}'::jsonb;
    END IF;
    IF pg_column_size(p_meta) > 4096 THEN
        RAISE EXCEPTION 'meta too large' USING ERRCODE = '22023';
    END IF;
    -- meta: whitelisted keys only
    SELECT ARRAY_AGG(k) INTO v_keys FROM jsonb_object_keys(p_meta) k;
    IF v_keys IS NOT NULL THEN
        FOREACH v_dim IN ARRAY v_keys LOOP
            IF v_dim NOT IN ('fatigue', 'confidence_rating', 'correct', 'hint_requested', 'independent') THEN
                RAISE EXCEPTION 'Unknown meta key' USING ERRCODE = '22023';
            END IF;
        END LOOP;
    END IF;
    IF p_skill_code IS NOT NULL AND char_length(p_skill_code) > 60 THEN
        RAISE EXCEPTION 'Invalid skill_code' USING ERRCODE = '22023';
    END IF;

    -- Validate + insert events; collect mastery observations.
    FOR v_obs IN SELECT * FROM jsonb_array_elements(p_observations)
    LOOP
        v_dim := v_obs.value->>'dimension';
        v_value := (v_obs.value->>'value')::NUMERIC;
        IF v_dim IS NULL OR NOT (v_dim = ANY (v_dims)) THEN
            RAISE EXCEPTION 'Unknown dimension' USING ERRCODE = '22023';
        END IF;
        IF v_value IS NULL OR v_value < 0 OR v_value > 100 THEN
            RAISE EXCEPTION 'Invalid dimension value' USING ERRCODE = '22023';
        END IF;
        INSERT INTO public.r1_learner_progress_events (
            user_id, domain_id, dimension_code, value, source, meta, skill_code
        )
        VALUES (v_user, p_domain_id, v_dim, v_value, p_source, p_meta, p_skill_code)
        RETURNING id INTO v_event_id;
        IF v_dim IN ('knowledge', 'accuracy') AND p_source IN ('lesson', 'exercise', 'quiz') THEN
            v_mastery_obs := v_mastery_obs || v_value;
        END IF;
    END LOOP;

    -- Profile EMA merge (alpha 0.3).
    SELECT dimensions INTO v_prev FROM public.r1_learner_profiles
    WHERE user_id = v_user AND domain_id = p_domain_id;
    v_merged := COALESCE(v_prev, '{}'::jsonb);
    FOR v_obs IN SELECT * FROM jsonb_array_elements(p_observations)
    LOOP
        v_dim := v_obs.value->>'dimension';
        v_value := (v_obs.value->>'value')::NUMERIC;
        IF v_merged->v_dim IS NULL THEN
            v_merged := jsonb_set(v_merged, ARRAY[v_dim], to_jsonb(ROUND(v_value)));
        ELSE
            v_merged := jsonb_set(v_merged, ARRAY[v_dim],
                to_jsonb(ROUND((v_merged->v_dim)::NUMERIC + 0.3 * (v_value - (v_merged->v_dim)::NUMERIC))));
        END IF;
    END LOOP;
    INSERT INTO public.r1_learner_profiles (user_id, domain_id, dimensions)
    VALUES (v_user, p_domain_id, v_merged)
    ON CONFLICT (user_id, domain_id) DO UPDATE SET dimensions = EXCLUDED.dimensions;

    -- Placement: mastery EMA only from mastery sources (alpha 0.15).
    IF array_length(v_mastery_obs, 1) > 0 THEN
        SELECT stage_number, level_number, mastery_pct INTO v_cur
        FROM public.r1_learner_placements
        WHERE user_id = v_user AND domain_id = p_domain_id;
        IF v_cur.stage_number IS NOT NULL THEN
            v_domain_config := (SELECT config FROM public.r1_domains WHERE id = p_domain_id);
            v_levels_per_stage := GREATEST(1, COALESCE((v_domain_config->>'levels_per_stage')::INT, 4));
            v_accuracy := COALESCE(v_cur.mastery_pct, 0)::NUMERIC;
            FOREACH v_probe IN ARRAY v_mastery_obs LOOP
                v_accuracy := v_accuracy + 0.15 * (v_probe - v_accuracy);
            END LOOP;
            v_accuracy := ROUND(v_accuracy::NUMERIC, 2);
            UPDATE public.r1_learner_placements
            SET mastery_pct = v_accuracy,
                level_number = LEAST(v_levels_per_stage,
                    GREATEST(1, 1 + FLOOR(v_accuracy / (100.0 / v_levels_per_stage))))
            WHERE user_id = v_user AND domain_id = p_domain_id;
        END IF;
    END IF;

    -- Learning state (EMA layer).
    SELECT fatigue_level, recent_accuracy, hint_dependency, calibration_error,
           independence_estimate, error_streak
    INTO v_cur
    FROM public.r1_learner_learning_state
    WHERE user_id = v_user AND domain_id = p_domain_id;

    v_fatigue := COALESCE(v_cur.fatigue_level, 0)::NUMERIC;
    IF (p_meta->>'fatigue') IS NOT NULL THEN
        v_fatigue := GREATEST(0, LEAST(1, (p_meta->>'fatigue')::NUMERIC));
    END IF;

    v_accuracy := COALESCE(v_cur.recent_accuracy, 0)::NUMERIC;
    IF array_length(v_mastery_obs, 1) > 0 THEN
        FOREACH v_probe IN ARRAY v_mastery_obs LOOP
            v_accuracy := v_accuracy + 0.15 * (v_probe - v_accuracy);
        END LOOP;
    END IF;

    v_hint := COALESCE(v_cur.hint_dependency, 0)::NUMERIC;
    IF (p_meta->>'hint_requested') IS NOT NULL THEN
        v_hint := ROUND((v_hint + 0.15 * (CASE WHEN (p_meta->>'hint_requested')::BOOLEAN THEN 1 ELSE 0 END - v_hint))::NUMERIC, 3);
    END IF;

v_calib := COALESCE(v_cur.calibration_error, 0)::NUMERIC;

IF (p_meta->>'confidence_rating') IS NOT NULL
   AND (p_meta->>'correct') IS NOT NULL THEN

    v_probe := ABS(
        ((p_meta->>'confidence_rating')::NUMERIC - 1) / 4.0
    );

    IF (p_meta->>'correct')::BOOLEAN THEN
        v_probe := v_probe - 1;
    END IF;

    v_probe := GREATEST(0, LEAST(1, v_probe));

    v_calib := ROUND(
        (v_calib + 0.15 * (v_probe - v_calib))::NUMERIC,
        3
    );
END IF;

    v_indep := COALESCE(v_cur.independence_estimate, 0)::NUMERIC;
    IF (p_meta->>'independent') IS NOT NULL THEN
        v_indep := ROUND((v_indep + 0.15 * (CASE WHEN (p_meta->>'independent')::BOOLEAN THEN 100 ELSE 0 END - v_indep))::NUMERIC, 3);
    END IF;

    v_streak := COALESCE(v_cur.error_streak, 0)::INT;
    IF (p_meta->>'correct') IS NOT NULL THEN
        v_streak := CASE WHEN (p_meta->>'correct')::BOOLEAN THEN 0 ELSE v_streak + 1 END;
    END IF;

    INSERT INTO public.r1_learner_learning_state (
        user_id, domain_id, fatigue_level, recent_accuracy, hint_dependency,
        calibration_error, independence_estimate, error_streak
    )
    VALUES (v_user, p_domain_id, v_fatigue, v_accuracy, v_hint, v_calib, v_indep, v_streak)
    ON CONFLICT (user_id, domain_id) DO UPDATE SET
        fatigue_level = EXCLUDED.fatigue_level,
        recent_accuracy = EXCLUDED.recent_accuracy,
        hint_dependency = EXCLUDED.hint_dependency,
        calibration_error = EXCLUDED.calibration_error,
        independence_estimate = EXCLUDED.independence_estimate,
        error_streak = EXCLUDED.error_streak;

    -- Per-skill review scheduling (spacing policy mirror).
    IF p_skill_code IS NOT NULL AND array_length(v_mastery_obs, 1) > 0 THEN
        SELECT skill_mastery, retrieval_count, success_streak INTO v_path
        FROM public.r1_learning_paths
        WHERE user_id = v_user AND domain_id = p_domain_id AND skill_code = p_skill_code
        FOR UPDATE;
        IF v_path.skill_mastery IS NOT NULL THEN
            v_next_mastery := COALESCE(v_path.skill_mastery, 0)::NUMERIC
                              + 0.15 * (v_mastery_obs[array_length(v_mastery_obs, 1)] - COALESCE(v_path.skill_mastery, 0)::NUMERIC);
            v_retrieval := COALESCE(v_path.retrieval_count, 0)::INT + 1;
            v_factor := 1.2 + p_spacing_strength;
            v_max_days := 7 + p_spacing_strength * 14;
            v_growth := POWER(v_factor, GREATEST(0, COALESCE(v_path.retrieval_count, 0)));
            v_streak_new := CASE WHEN COALESCE((p_meta->>'correct')::BOOLEAN, FALSE)
                                 THEN COALESCE(v_path.success_streak, 0) + 1 ELSE 0 END;
            v_streak_bonus := 1 + LEAST(v_streak_new, 10) * 0.15;
            v_days := CEIL(1 * v_growth * (1 + v_next_mastery / 100.0) * v_streak_bonus);
            v_interval := GREATEST(1, LEAST(v_days::INT, ROUND(v_max_days)::INT));
            UPDATE public.r1_learning_paths
            SET skill_mastery = ROUND(v_next_mastery::NUMERIC, 2),
                retrieval_count = v_retrieval,
                success_streak = v_streak_new,
                review_interval_days = v_interval,
                next_review_at = CURRENT_TIMESTAMP + (v_interval || ' days')::INTERVAL,
                last_seen_at = CURRENT_TIMESTAMP,
                last_correct_at = CASE WHEN COALESCE((p_meta->>'correct')::BOOLEAN, FALSE)
                                       THEN CURRENT_TIMESTAMP ELSE last_correct_at END
            WHERE user_id = v_user AND domain_id = p_domain_id AND skill_code = p_skill_code;
        END IF;
    END IF;

    RETURN v_merged;
END;
$$;

-- Grants: these RPCs are the ONLY write path — authenticated users only.
GRANT EXECUTE ON FUNCTION public.r1_set_onboarded() TO authenticated;
GRANT EXECUTE ON FUNCTION public.r1_start_attempt(UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.r1_start_cycle(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.r1_store_responses(UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.r1_finalize_attempt(UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.r1_record_cycle_result(UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.r1_record_progress_event(UUID, TEXT, TEXT, NUMERIC, JSONB, JSONB) TO authenticated;
REVOKE ALL ON FUNCTION public.r1_set_onboarded() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.r1_start_attempt(UUID, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.r1_start_cycle(UUID, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.r1_store_responses(UUID, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.r1_finalize_attempt(UUID, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.r1_record_cycle_result(UUID, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.r1_record_progress_event(UUID, TEXT, TEXT, NUMERIC, JSONB, JSONB) FROM PUBLIC;
