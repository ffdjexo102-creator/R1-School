-- =============================================================================
-- Mandatory R1 Welcome Experience gate
-- =============================================================================
-- Makes the R1 Welcome Experience a required first-time onboarding step.
--
--   profiles.r1_onboarded (FALSE by default) is the authoritative, persistent
--   "welcome_completed" flag for the authenticated user:
--     FALSE → the user MUST complete the Welcome Experience before using the
--             normal R1 School application (dashboard, lessons, quizzes,
--             chat, AI Tutor, community, lab, …).
--     TRUE  → normal access.
--
-- The flag is set ONLY by finalizeAttempt() (the R1 assessment pipeline) after
-- scores, learner profile, placement (stage/level/mastery), strategy and
-- learning path have all been persisted successfully. It can never be set by
-- merely opening the Welcome page.
-- =============================================================================

-- 1. Ensure the persistent completion fields exist (idempotent; the R1 engine
--    migration 20260814000001 also declares them).
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS r1_onboarded BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS r1_onboarded_at TIMESTAMPTZ;

-- 2. Existing-user migration behaviour.
--    DEFAULT FALSE means every pre-existing account starts as "Welcome NOT
--    completed" — the intended default: an old account without any recorded
--    completion must complete the Welcome Experience.
--    However, if there is already reliable evidence that a user completed the
--    R1 diagnostic (a placement row exists — it is only written by the
--    assessment finalize pipeline), treat that account as already onboarded
--    rather than forcing them through the flow again.
--    r1_learner_placements has no created_at column; placed_at is the
--    timestamp written (DB default CURRENT_TIMESTAMP) when the placement was
--    persisted, so the earliest placement is the earliest completion evidence.
UPDATE public.profiles p
SET r1_onboarded = TRUE,
    r1_onboarded_at = COALESCE(
        p.r1_onboarded_at,
        (SELECT MIN(pl.placed_at)
           FROM public.r1_learner_placements pl
          WHERE pl.user_id = p.id),
        NOW()
    )
WHERE p.r1_onboarded = FALSE
  AND EXISTS (
        SELECT 1
          FROM public.r1_learner_placements pl
         WHERE pl.user_id = p.id
  );

-- 3. Fast lookup of users who still need to complete the Welcome Experience
--    (used by the server-side gate).
CREATE INDEX IF NOT EXISTS idx_profiles_r1_onboarded
    ON public.profiles (r1_onboarded)
    WHERE NOT r1_onboarded;