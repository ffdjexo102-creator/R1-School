-- ============================================================================
-- 20260902000000 — Welcome Experience upgrade: profile extensions + assessment store
--
-- Adds explicit profile columns for the upgraded Welcome flow:
--   - first_name / last_name (split from display_name; display_name stays canonical)
--   - education_level (primary/middle/secondary/baccalaureate/university/other)
--   - education_specialization (R1 domain slug when university/other)
--   - academic_year (1..6, master, phd)
--   - welcome_assessment (JSONB snapshot of AI-generated assessment + result)
--
-- Reuses existing r1_onboarded / r1_onboarded_at flag as the completion gate;
-- does NOT create duplicate onboarding tables.
-- All columns are nullable so existing rows need no backfill; new flow writes
-- them atomically on completion.
-- ============================================================================

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS first_name TEXT,
    ADD COLUMN IF NOT EXISTS last_name TEXT,
    ADD COLUMN IF NOT EXISTS education_level TEXT
        CHECK (education_level IS NULL OR education_level IN ('primary','middle','secondary','baccalaureate','university','other')),
    ADD COLUMN IF NOT EXISTS education_specialization TEXT,
    ADD COLUMN IF NOT EXISTS academic_year TEXT
        CHECK (academic_year IS NULL OR academic_year IN ('1','2','3','4','5','6','master','phd')),
    ADD COLUMN IF NOT EXISTS welcome_assessment JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.profiles.first_name IS 'Welcome flow: learner first name';
COMMENT ON COLUMN public.profiles.last_name IS 'Welcome flow: learner last name';
COMMENT ON COLUMN public.profiles.education_level IS 'Welcome flow: education level id (education taxonomy)';
COMMENT ON COLUMN public.profiles.education_specialization IS 'Welcome flow: R1 domain slug for university/other specializations';
COMMENT ON COLUMN public.profiles.academic_year IS 'Welcome flow: university year/stage';
COMMENT ON COLUMN public.profiles.welcome_assessment IS 'Welcome flow: AI-generated assessment questions + answers + result snapshot';

-- Ensure RLS column whitelist expectations: declared_stage and welcome fields must be
-- selectable by authenticated users. The existing reapply_security_revokes view logic
-- will grant via RLS policies; this migration only ensures columns exist.

-- Index for analytics (optional, not required for flow)
CREATE INDEX IF NOT EXISTS idx_profiles_education_level ON public.profiles (education_level) WHERE education_level IS NOT NULL;
