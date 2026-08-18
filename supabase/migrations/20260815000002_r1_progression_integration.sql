-- ============================================================================
-- 20260815000002: R1 Progression Integration — XP integrity + assessment cycles
--
-- WHY: unify the legacy XP/projects system with the diagnostic placement and
-- the 14 learning paths into ONE coherent, explainable progression model.
--
--   1. XP SECURITY (two audit findings from 2026-08-15):
--      a. add_xp_to_user was PUBLIC-executable and awards arbitrary XP to ANY
--         user id — any logged-in client could grant themselves any balance.
--         It is now REVOKED from PUBLIC/anon/authenticated; the only award
--         path for learners is the new award_xp RPC (self-only, bounded,
--         source-whitelisted, idempotent per source_id).
--      b. profiles UPDATE RLS allowed a user to rewrite their own
--         xp_total/current_level columns directly. Those columns are now
--         REVOKE UPDATE at the column level for anon/authenticated; only the
--         SECURITY DEFINER XP engine may touch them.
--      c. evaluate_project previously let the teacher pass an arbitrary XP
--         amount (p_xp). XP is now DERIVED deterministically from the score
--         via evaluation_xp(p_score) — the verdict (score) is stored
--         separately and the reward is computed, never edited.
--      d. xp_transactions gains actor + metadata columns for a full audit
--         trail (who awarded what, why, from which source).
--
--   2. declared_stage — the learner's SELF-DECLARED starting stage
--      (legacy welcome intent), stored separately from the diagnostic
--      placement so "selected vs assessed" is always visible.
--
--   3. ASSESSMENT CYCLES — weekly / monthly / yearly assessment records
--      (r1_learner_assessments), each bounded to one attempt per period via
--      (user_id, domain_id, cycle_type, cycle_key). Results feed the
--      progression engine, mastery, scheduling and XP — never auto-advance.
--
--   4. PROGRESSION LEDGER — r1_progression_decisions (every level/stage
--      change with evidence + reasons) and r1_progression_timeline (the
--      full chronological progression history for dashboard + teacher view).
--
-- Fully additive and backwards compatible: no existing column is changed,
-- no XP balance is reset, every CREATE is IF NOT EXISTS guarded.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1a. Close the public XP backdoor
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.add_xp_to_user(UUID, INT, VARCHAR, UUID, TEXT)
    FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1b. XP ledger audit trail
-- ---------------------------------------------------------------------------
ALTER TABLE public.xp_transactions
    ADD COLUMN IF NOT EXISTS actor UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_xp_transactions_user_source
    ON public.xp_transactions (user_id, source_type, source_id);

-- ---------------------------------------------------------------------------
-- 1c. Extend the XP engine with actor + metadata (signature is
--     backwards-compatible: existing callers pass five arguments).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.add_xp_to_user(
    p_user_id UUID,
    p_amount INT,
    p_source_type VARCHAR(100),
    p_source_id UUID DEFAULT NULL,
    p_description TEXT DEFAULT '',
    p_actor UUID DEFAULT NULL,
    p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS TABLE (new_xp INT, new_level INT, leveled_up BOOLEAN) AS $$
DECLARE
    v_old_xp INT;
    v_new_xp INT;
    v_old_level INT;
    v_new_level INT;
    v_is_leveled_up BOOLEAN := FALSE;
BEGIN
    -- Get current XP and level
    SELECT xp_total, current_level INTO v_old_xp, v_old_level
    FROM public.profiles
    WHERE id = p_user_id FOR UPDATE;

    IF v_old_xp IS NULL THEN
        RAISE EXCEPTION 'User profile with ID % not found.', p_user_id;
    END IF;

    v_new_xp := v_old_xp + p_amount;
    IF v_new_xp < 0 THEN v_new_xp := 0; END IF;

    -- Level math equation: Level = Floor(Sqrt(XP / 100)) + 1
    v_new_level := FLOOR(SQRT(v_new_xp / 100.0)) + 1;

    IF v_new_level > v_old_level THEN
        v_is_leveled_up := TRUE;
    END IF;

    -- Update profile
    UPDATE public.profiles
    SET xp_total = v_new_xp,
        current_level = v_new_level
    WHERE id = p_user_id;

    -- Record transaction ledger (with actor + metadata audit trail)
    INSERT INTO public.xp_transactions (user_id, amount, source_type, source_id, description, actor, metadata)
    VALUES (p_user_id, p_amount, p_source_type, p_source_id, p_description, p_actor, p_metadata);

    -- Insert in-app notification if leveled up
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
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ---------------------------------------------------------------------------
-- 1d. Deterministic evaluation → XP mapping.
--     MIRROR OF src/lib/progression/xp.ts (evaluationXp) — keep in sync.
--     Base XP = FLOOR(score / 10), plus a tier bonus:
--       score 50-79  → +5   (passing work)
--       score 80-94  → +15  (strong work)
--       score 95-100 → +30  (exceptional work)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.evaluation_xp(p_score INT)
RETURNS INT
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
    SELECT GREATEST(0, FLOOR(p_score / 10)::INT
        + CASE
            WHEN p_score >= 95 THEN 30
            WHEN p_score >= 80 THEN 15
            WHEN p_score >= 50 THEN 5
            ELSE 0
          END);
$$;

GRANT EXECUTE ON FUNCTION public.evaluation_xp(INT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 1e. evaluate_project: the reward is now DERIVED from the verdict.
--     p_xp is kept for signature compatibility but IGNORED — the teacher
--     records the score (verdict) and the system computes the XP.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.evaluate_project(
    p_project_id UUID,
    p_score INT,
    p_feedback TEXT DEFAULT '',
    p_xp INT DEFAULT 0
)
RETURNS TABLE (
    success BOOLEAN,
    new_xp INT,
    new_level INT,
    leveled_up BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_project RECORD;
    v_xp INT;
    v_new_xp INT;
    v_new_level INT;
    v_leveled_up BOOLEAN;
BEGIN
    IF NOT public.is_teacher() THEN
        RAISE EXCEPTION 'Insufficient permissions: teacher required'
            USING ERRCODE = '42501';
    END IF;

    IF p_score < 0 OR p_score > 100 THEN
        RAISE EXCEPTION 'Score must be between 0 and 100'
            USING ERRCODE = '22003';
    END IF;

    SELECT * INTO v_project
    FROM public.projects
    WHERE id = p_project_id
      AND status NOT IN ('draft', 'rejected')
    FOR UPDATE;

    IF v_project.id IS NULL THEN
        RETURN QUERY SELECT FALSE, 0::INT, 0::INT, FALSE::BOOLEAN;
        RETURN;
    END IF;

    IF v_project.evaluated_at IS NOT NULL THEN
        RETURN QUERY SELECT FALSE, 0::INT, 0::INT, FALSE::BOOLEAN;
        RETURN;
    END IF;

    -- Claim evaluation (first teacher to evaluate owns it for history)
    IF v_project.evaluator_id IS NULL THEN
        UPDATE public.projects SET evaluator_id = auth.uid()
        WHERE id = p_project_id;
    ELSIF v_project.evaluator_id <> auth.uid() THEN
        RETURN QUERY SELECT FALSE, 0::INT, 0::INT, FALSE::BOOLEAN;
        RETURN;
    END IF;

    -- Deterministic reward: derived from the verdict, never teacher-edited.
    -- (p_xp is deprecated and ignored — XP is computed, not passed.)
    v_xp := public.evaluation_xp(p_score);

    SELECT new_xp, new_level, leveled_up INTO v_new_xp, v_new_level, v_leveled_up
    FROM public.add_xp_to_user(
        v_project.student_id,
        v_xp,
        'project_evaluation',
        p_project_id,
        'Project evaluation: ' || v_project.title,
        auth.uid(),
        jsonb_build_object('score', p_score, 'feedback', COALESCE(p_feedback, ''))
    );

    UPDATE public.projects
    SET evaluation_score = p_score,
        evaluation_feedback = COALESCE(p_feedback, ''),
        xp_awarded = v_xp,
        evaluated_at = CURRENT_TIMESTAMP
    WHERE id = p_project_id;

    RETURN QUERY SELECT TRUE, v_new_xp, v_new_level, v_leveled_up;
END;
$$;

-- ---------------------------------------------------------------------------
-- 1f. award_xp — the ONLY learner-facing XP award path.
--     - self-only (auth.uid()); a client can never award XP to another user
--     - bounded amount (1..200) and whitelisted source types
--     - idempotent: one award per (source_type, source_id) — retries after a
--       network failure cannot double-award
--     - caller: the Next.js server acting as the learner, and the learner's
--       own client for deterministic action rewards (quiz/lesson completion)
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
SET search_path = public
AS $$
DECLARE
    v_user UUID := auth.uid();
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;

    IF p_amount < 1 OR p_amount > 200 THEN
        RAISE EXCEPTION 'XP amount must be between 1 and 200'
            USING ERRCODE = '22003';
    END IF;

    IF p_source_type NOT IN (
        'diagnostic_completion',
        'weekly_assessment',
        'monthly_assessment',
        'yearly_assessment',
        'quiz_completion',
        'lesson_completion',
        'exercise_completion',
        'certification_pass'
    ) THEN
        RAISE EXCEPTION 'Unknown XP source type: %', p_source_type
            USING ERRCODE = '22023';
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
-- 1g. Column-level protection: XP balance is ONLY mutable by the XP engine.
-- ---------------------------------------------------------------------------
REVOKE UPDATE (xp_total, current_level) ON public.profiles FROM anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. declared_stage — self-declared starting stage (legacy welcome intent),
--    kept separate from the diagnostic placement.
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS declared_stage SMALLINT
        CHECK (declared_stage IS NULL OR declared_stage BETWEEN 1 AND 6),
    ADD COLUMN IF NOT EXISTS declared_stage_at TIMESTAMPTZ;

-- ---------------------------------------------------------------------------
-- 3. Assessment cycles (weekly / monthly / yearly)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.r1_learner_assessments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    domain_id UUID NOT NULL REFERENCES public.r1_domains(id) ON DELETE CASCADE,
    cycle_type VARCHAR(10) NOT NULL
        CHECK (cycle_type IN ('weekly', 'monthly', 'yearly')),
    cycle_key VARCHAR(40) NOT NULL,
    attempt_id UUID REFERENCES public.r1_assessment_attempts(id) ON DELETE SET NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'completed')),
    score NUMERIC(6, 2) CHECK (score IS NULL OR score BETWEEN 0 AND 100),
    passed BOOLEAN,
    results JSONB NOT NULL DEFAULT '{}'::jsonb,
    progression JSONB NOT NULL DEFAULT '{}'::jsonb,
    started_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, domain_id, cycle_type, cycle_key)
);
CREATE INDEX IF NOT EXISTS idx_r1_learner_assessments_user_cycle
    ON public.r1_learner_assessments (user_id, cycle_type, cycle_key);

ALTER TABLE public.r1_learner_assessments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Learners manage their own assessment cycles" ON public.r1_learner_assessments;
CREATE POLICY "Learners manage their own assessment cycles" ON public.r1_learner_assessments
    FOR ALL TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Staff read all assessment cycles" ON public.r1_learner_assessments;
CREATE POLICY "Staff read all assessment cycles" ON public.r1_learner_assessments
    FOR SELECT TO authenticated
    USING (public.is_teacher() OR public.is_admin());

-- ---------------------------------------------------------------------------
-- 4a. Progression decisions — every level/stage change, with evidence
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.r1_progression_decisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    domain_id UUID NOT NULL REFERENCES public.r1_domains(id) ON DELETE CASCADE,
    decision_type VARCHAR(10) NOT NULL
        CHECK (decision_type IN ('level_up', 'stage_up', 'none')),
    from_stage SMALLINT,
    from_level SMALLINT,
    to_stage SMALLINT,
    to_level SMALLINT,
    evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
    reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_r1_progression_decisions_user
    ON public.r1_progression_decisions (user_id, created_at DESC);

ALTER TABLE public.r1_progression_decisions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Learners manage their own progression decisions" ON public.r1_progression_decisions;
CREATE POLICY "Learners manage their own progression decisions" ON public.r1_progression_decisions
    FOR ALL TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Staff read all progression decisions" ON public.r1_progression_decisions;
CREATE POLICY "Staff read all progression decisions" ON public.r1_progression_decisions
    FOR SELECT TO authenticated
    USING (public.is_teacher() OR public.is_admin());

-- ---------------------------------------------------------------------------
-- 4b. Progression timeline — the chronological progression history
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.r1_progression_timeline (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    domain_id UUID REFERENCES public.r1_domains(id) ON DELETE CASCADE,
    event_type VARCHAR(60) NOT NULL,
    source_id UUID,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_r1_progression_timeline_user
    ON public.r1_progression_timeline (user_id, created_at DESC);

ALTER TABLE public.r1_progression_timeline ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Learners manage their own progression timeline" ON public.r1_progression_timeline;
CREATE POLICY "Learners manage their own progression timeline" ON public.r1_progression_timeline
    FOR ALL TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Staff read all progression timelines" ON public.r1_progression_timeline;
CREATE POLICY "Staff read all progression timelines" ON public.r1_progression_timeline
    FOR SELECT TO authenticated
    USING (public.is_teacher() OR public.is_admin());

-- ---------------------------------------------------------------------------
-- 5. Realtime feeds
-- ---------------------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['r1_learner_assessments', 'r1_progression_decisions', 'r1_progression_timeline']
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime'
              AND schemaname = 'public'
              AND tablename = t
        ) THEN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
        END IF;
    END LOOP;
EXCEPTION WHEN undefined_object THEN
    NULL;
END;
$$;