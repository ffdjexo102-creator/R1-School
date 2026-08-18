-- ============================================================================
-- Phase 25 — Red Team hardening (R-1, R-2, R-5, R-6, ORACLE, MEDIUM items)
--
--   R-1  award_xp: per-type authoritative XP caps + per-user DAILY budget.
--        Legit flows pass the exact config amount (diagnostic 30, weekly 50,
--        monthly 120, yearly 250, quiz 15); the RPC now REJECTS any amount
--        above the authoritative cap for the source type and any day over the
--        budget, so the gamification-engine / quiz farm can no longer mint
--        arbitrary XP. Idempotency (user, source_type, source_id) is kept.
--        NOTE: the previous global "amount <= 200" bound silently broke the
--        legit yearly award (250); per-type caps fix that too.
--
--   R-2  r1_record_progress_event: client-supplied observations no longer move
--        r1_learner_placements (mastery_pct / level_number). Placements now
--        ONLY move through graded assessments (r1_finalize_attempt /
--        r1_record_cycle_result). Profile EMA + learning-state telemetry
--        updates are preserved.
--
--   R-5  r1_set_onboarded: dead-code bypass revoked from authenticated.
--        (Legit onboarding is set inside r1_finalize_attempt after a graded
--        attempt.)
--
--   ORACLE  r1_grade_responses: answer-key probing by learners is blocked.
--        The RPC is now internal-only (r1_store_responses / r1_finalize_attempt
--        call it as SECURITY DEFINER owner). The submit routes no longer call
--        it directly.
--
--   MEDIUM  community_posts: authors can no longer forge the denormalized
--        counters (likes_count, comments_count) or is_pinned.
--
--   MEDIUM  courses INSERT: teacher_id must be self-owned (admins excepted).
--
--   MEDIUM  chat media (chat-audio / chat-images): only the uploader may
--        delete an object.
--
--   TYPE NOTE (42883 FIX): on THIS project the Supabase-managed
--        storage.objects.owner_id column is TEXT (older storage schema), so
--        "owner_id = auth.uid()" raised "operator does not exist: text = uuid".
--        The comparison is therefore done against auth.uid()::text. Every
--        other identifier comparison in this migration was verified against
--        the live schema (PostgREST type probes): xp_transactions.user_id /
--        source_id, r1_* .user_id / .domain_id, courses.teacher_id and
--        profiles.id are all UUID and are compared to UUID values as-is.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. R-1: award_xp — per-type authoritative caps + daily budget
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.award_xp(
    p_source_type VARCHAR(100),
    p_amount INT,
    p_source_id UUID,
    p_description TEXT DEFAULT '',
    p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS TABLE (new_xp INT, new_level INT, leveled_up BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user UUID := auth.uid();
    v_cap CONSTANT INT := (
        CASE p_source_type
            WHEN 'diagnostic_completion' THEN 30
            WHEN 'weekly_assessment' THEN 50
            WHEN 'monthly_assessment' THEN 120
            WHEN 'yearly_assessment' THEN 250
            WHEN 'quiz_completion' THEN 15
            ELSE 0
        END
    );
    v_today_xp INT;
    v_daily_budget CONSTANT INT := 1000;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;

    -- Authoritative per-type cap: a client may never exceed the product's own
    -- deterministic reward for an action (root-cause fix for XP farms).
    IF v_cap = 0 THEN
        RAISE EXCEPTION 'Unknown XP source type: %', p_source_type
            USING ERRCODE = '22023';
    END IF;
    IF p_amount < 1 OR p_amount > v_cap THEN
        RAISE EXCEPTION 'XP amount out of range for source type % (1..%)', p_source_type, v_cap
            USING ERRCODE = '22003';
    END IF;

    -- Idempotency: the ledger is the single source of truth.
    IF EXISTS (
        SELECT 1 FROM public.xp_transactions
        WHERE user_id = v_user
          AND source_type = p_source_type
          AND source_id = p_source_id
    ) THEN
        RAISE EXCEPTION 'XP already awarded for this source'
            USING ERRCODE = '23505';
    END IF;

    -- Per-user DAILY XP budget (UTC day). Caps farm throughput while leaving
    -- generous headroom for legitimate activity.
    SELECT COALESCE(SUM(amount), 0) INTO v_today_xp
    FROM public.xp_transactions
    WHERE user_id = v_user
      AND amount > 0
      AND created_at >= CURRENT_DATE;

    IF v_today_xp + p_amount > v_daily_budget THEN
        RAISE EXCEPTION 'Daily XP budget exceeded'
            USING ERRCODE = '23505';
    END IF;

    RETURN QUERY
    SELECT * FROM public.add_xp_to_user(
        v_user,
        p_amount,
        p_source_type,
        p_source_id,
        p_description,
        v_user,
        p_metadata
    );
END;
$$;

REVOKE ALL ON FUNCTION public.award_xp(VARCHAR, INT, UUID, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.award_xp(VARCHAR, INT, UUID, TEXT, JSONB) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. R-2: r1_record_progress_event — placements only move via graded
--    assessments. The client-supplied mastery observations no longer write
--    r1_learner_placements (level_number / mastery_pct). Profile + learning
--    state telemetry updates are preserved verbatim.
-- ---------------------------------------------------------------------------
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

    -- R-2: NO placement write here. Client-supplied observations must never
    -- move r1_learner_placements (mastery_pct / level_number); placement only
    -- changes via graded assessments (r1_finalize_attempt / r1_record_cycle_result).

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

REVOKE ALL ON FUNCTION public.r1_record_progress_event(UUID, TEXT, TEXT, NUMERIC, JSONB, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.r1_record_progress_event(UUID, TEXT, TEXT, NUMERIC, JSONB, JSONB) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. R-5: r1_set_onboarded is unused dead code — revoke authenticated EXECUTE
-- ---------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.r1_set_onboarded() FROM authenticated;

-- ---------------------------------------------------------------------------
-- 4. ORACLE: r1_grade_responses is now internal-only. Direct answer-key
--    probing by learners is blocked; store/finalize still call it as owner.
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.r1_grade_responses(UUID, JSONB) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. MEDIUM: community_posts denormalized counters + is_pinned are
--    server-only (driven by triggers / staff). Authors can no longer forge
--    likes_count / comments_count / is_pinned.
-- ---------------------------------------------------------------------------
REVOKE UPDATE (likes_count, comments_count, is_pinned)
    ON public.community_posts FROM anon, authenticated;
REVOKE INSERT (likes_count, comments_count, is_pinned)
    ON public.community_posts FROM anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. MEDIUM: courses INSERT must be self-owned (admins may assign a course
--    to any teacher). teacher_id is UUID (verified live) — compared to
--    auth.uid() (uuid = uuid).
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Teachers can insert courses" ON public.courses;
CREATE POLICY "Teachers can insert courses" ON public.courses
    FOR INSERT TO authenticated
    WITH CHECK ((public.is_teacher() AND teacher_id = auth.uid()) OR public.is_admin());

-- ---------------------------------------------------------------------------
-- 7. MEDIUM: chat media delete — only the uploader may delete an object.
--    storage.objects.owner_id is TEXT on this project (verified: the previous
--    "owner_id = auth.uid()" form failed live with 42883 text = uuid), so the
--    comparison is against auth.uid()::text. This is NOT a permission change:
--    the policy still requires the object's owner to be the caller.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "chat_audio_delete_participant" ON storage.objects;
CREATE POLICY "chat_audio_delete_participant" ON storage.objects
    FOR DELETE TO authenticated USING (
        bucket_id = 'chat-audio'
        AND owner_id = auth.uid()::text
    );

DROP POLICY IF EXISTS "chat_images_delete_participant" ON storage.objects;
CREATE POLICY "chat_images_delete_participant" ON storage.objects
    FOR DELETE TO authenticated USING (
        bucket_id = 'chat-images'
        AND owner_id = auth.uid()::text
    );

COMMIT;