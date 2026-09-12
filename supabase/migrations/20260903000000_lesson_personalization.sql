-- Session 04: Course Generator personalization — additive, nullable columns
-- Preserves existing rows; no backfill required.
ALTER TABLE public.ai_lessons
  ADD COLUMN IF NOT EXISTS education_level TEXT CHECK (education_level IS NULL OR education_level IN ('primary','middle','secondary','baccalaureate','university','other')),
  ADD COLUMN IF NOT EXISTS specialization TEXT,
  ADD COLUMN IF NOT EXISTS academic_year TEXT CHECK (academic_year IS NULL OR academic_year IN ('1','2','3','4','5','6','master','phd'));

-- Index for future analytics/filtering (optional, not required for RLS)
CREATE INDEX IF NOT EXISTS idx_ai_lessons_specialization ON public.ai_lessons (specialization) WHERE specialization IS NOT NULL;
