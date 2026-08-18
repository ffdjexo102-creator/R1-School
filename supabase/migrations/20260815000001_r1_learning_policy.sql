-- ============================================================================
-- 20260815000001: R1 Adaptive Learning Path System — policy persistence
--
-- WHY: the deterministic learning-policy engine (src/lib/r1/learning-policy)
-- needs three kinds of persisted state that the diagnostic pipeline never
-- wrote:
--
--   1. r1_learner_learning_state — the short-horizon behavioural state
--      (fatigue, recent accuracy, hint dependency, calibration error,
--      independence, error streak) that the policy responds to WITHOUT
--      re-classifying the learner. EMA-updated by POST /api/r1/progress.
--
--   2. r1_learner_profile_transitions — explainable, evidence-gated records
--      of learner-profile changes (from/to, trigger, reason, evidence,
--      confidence) so every transition is auditable by learner and teacher.
--
--   3. r1_learning_paths scheduling columns — per-skill retrieval scheduling
--      (skill_mastery, retrieval_count, success_streak, next_review_at,
--      review_interval_days, last_seen_at, last_correct_at) computed by the
--      spacing policy and consumed by lesson generation / the tutor as
--      "due reviews". stage/level are backfilled from r1_domain_skills.
--
--   4. r1_learner_progress_events.meta + skill_code — the optional evidence
--      payload (hint_requested, correct, confidence_rating, independent,
--      fatigue, transfer/retrieval context) attached by the progress route.
--
-- Fully additive: no existing column, policy or constraint is changed, and
-- the diagnostic chain (assessment → submit → scoring → placement) is
-- untouched.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Short-horizon learning state
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.r1_learner_learning_state (
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    domain_id UUID NOT NULL REFERENCES public.r1_domains(id) ON DELETE CASCADE,
    fatigue_level NUMERIC(5, 4) NOT NULL DEFAULT 0
        CHECK (fatigue_level BETWEEN 0 AND 1),
    recent_accuracy NUMERIC(6, 2) NOT NULL DEFAULT 0
        CHECK (recent_accuracy BETWEEN 0 AND 100),
    hint_dependency NUMERIC(5, 4) NOT NULL DEFAULT 0
        CHECK (hint_dependency BETWEEN 0 AND 1),
    calibration_error NUMERIC(5, 4) NOT NULL DEFAULT 0
        CHECK (calibration_error BETWEEN 0 AND 1),
    independence_estimate NUMERIC(6, 2) NOT NULL DEFAULT 0
        CHECK (independence_estimate BETWEEN 0 AND 100),
    error_streak INTEGER NOT NULL DEFAULT 0
        CHECK (error_streak >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, domain_id)
);
CREATE INDEX IF NOT EXISTS idx_r1_learning_state_user_domain
    ON public.r1_learner_learning_state (user_id, domain_id);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgname = 'trg_r1_learning_state_updated_at'
          AND tgrelid = 'public.r1_learner_learning_state'::regclass
    ) THEN
        CREATE TRIGGER trg_r1_learning_state_updated_at
            BEFORE UPDATE ON public.r1_learner_learning_state
            FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();
    END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Explainable profile transitions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.r1_learner_profile_transitions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    domain_id UUID NOT NULL REFERENCES public.r1_domains(id) ON DELETE CASCADE,
    from_profile VARCHAR(60),
    to_profile VARCHAR(60) NOT NULL,
    trigger_type VARCHAR(30) NOT NULL
        CHECK (trigger_type IN ('reclassification', 'evidence_reversal', 'mastery_shift', 'reassessment')),
    reason TEXT NOT NULL,
    evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
    confidence NUMERIC(4, 3) NOT NULL CHECK (confidence BETWEEN 0 AND 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_r1_profile_transitions_user_domain
    ON public.r1_learner_profile_transitions (user_id, domain_id, created_at);

-- ---------------------------------------------------------------------------
-- 3. r1_learning_paths — retrieval scheduling columns
-- ---------------------------------------------------------------------------
ALTER TABLE public.r1_learning_paths
    ADD COLUMN IF NOT EXISTS stage_number SMALLINT,
    ADD COLUMN IF NOT EXISTS level_number SMALLINT,
    ADD COLUMN IF NOT EXISTS skill_mastery NUMERIC(6, 2) NOT NULL DEFAULT 0
        CHECK (skill_mastery BETWEEN 0 AND 100),
    ADD COLUMN IF NOT EXISTS importance NUMERIC(4, 3) NOT NULL DEFAULT 0.5
        CHECK (importance BETWEEN 0 AND 1),
    ADD COLUMN IF NOT EXISTS retrieval_count INTEGER NOT NULL DEFAULT 0
        CHECK (retrieval_count >= 0),
    ADD COLUMN IF NOT EXISTS success_streak INTEGER NOT NULL DEFAULT 0
        CHECK (success_streak >= 0),
    ADD COLUMN IF NOT EXISTS next_review_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS review_interval_days NUMERIC(6, 2),
    ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS last_correct_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Backfill stage/level from the skill graph (path rows predate the columns).
UPDATE public.r1_learning_paths lp
SET stage_number = s.stage_number,
    level_number = s.level_number
FROM public.r1_domain_skills s
WHERE s.domain_id = lp.domain_id
  AND s.code = lp.skill_code
  AND lp.stage_number IS NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgname = 'trg_r1_paths_updated_at'
          AND tgrelid = 'public.r1_learning_paths'::regclass
    ) THEN
        CREATE TRIGGER trg_r1_paths_updated_at
            BEFORE UPDATE ON public.r1_learning_paths
            FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();
    END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 4. Progress events — optional evidence payload
-- ---------------------------------------------------------------------------
ALTER TABLE public.r1_learner_progress_events
    ADD COLUMN IF NOT EXISTS meta JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS skill_code VARCHAR(60);

-- ---------------------------------------------------------------------------
-- 5. Row-level security (owner-scoped, staff read-only — same pattern as the
--    existing learner tables)
-- ---------------------------------------------------------------------------
ALTER TABLE public.r1_learner_learning_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.r1_learner_profile_transitions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS r1_learning_state_owner ON public.r1_learner_learning_state;
CREATE POLICY r1_learning_state_owner ON public.r1_learner_learning_state FOR ALL TO authenticated
    USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS r1_learning_state_staff_read ON public.r1_learner_learning_state;
CREATE POLICY r1_learning_state_staff_read ON public.r1_learner_learning_state FOR SELECT TO authenticated
    USING (public.is_admin() OR public.is_teacher());

DROP POLICY IF EXISTS r1_transitions_owner ON public.r1_learner_profile_transitions;
CREATE POLICY r1_transitions_owner ON public.r1_learner_profile_transitions FOR ALL TO authenticated
    USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS r1_transitions_staff_read ON public.r1_learner_profile_transitions;
CREATE POLICY r1_transitions_staff_read ON public.r1_learner_profile_transitions FOR SELECT TO authenticated
    USING (public.is_admin() OR public.is_teacher());

-- ---------------------------------------------------------------------------
-- 6. Reload the PostgREST schema cache so the new tables/columns apply
-- ---------------------------------------------------------------------------
NOTIFY pgrst, 'reload schema';