-- ============================================================================
-- P1-02 — Fix ai_lessons / ai_lesson_parts RLS: private-by-default
--
-- Before (20260809000001): SELECT USING (TRUE) — any authenticated user could
-- read any lesson by UUID (IDOR). After: creator-only.
--
-- Chosen design: Option A — private lessons (creator_id = auth.uid()).
-- This is the smallest correct design; no is_public column is introduced
-- because no product surface currently publishes lessons publicly. If a
-- public library is later required, add a BOOLEAN is_public DEFAULT false
-- and widen to USING (is_public = true OR creator_id = auth.uid()) — never
-- revert to USING (TRUE).
-- ============================================================================

BEGIN;

-- ai_lessons — fix SELECT (INSERT/UPDATE/DELETE already creator-gated)
DROP POLICY IF EXISTS "ai_lessons_select_authenticated" ON public.ai_lessons;
DROP POLICY IF EXISTS "ai_lessons_select_own" ON public.ai_lessons;
CREATE POLICY "ai_lessons_select_own" ON public.ai_lessons
  FOR SELECT TO authenticated
  USING (creator_id = auth.uid());

-- ai_lesson_parts — fix SELECT (INSERT/UPDATE already EXISTS-creator gate)
DROP POLICY IF EXISTS "ai_lesson_parts_select_authenticated" ON public.ai_lesson_parts;
DROP POLICY IF EXISTS "ai_lesson_parts_select_own_lesson" ON public.ai_lesson_parts;
CREATE POLICY "ai_lesson_parts_select_own_lesson" ON public.ai_lesson_parts
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.ai_lessons l
      WHERE l.id = lesson_id AND l.creator_id = auth.uid()
    )
  );

-- Safety: ensure RLS is still enabled (idempotent)
ALTER TABLE public.ai_lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_lesson_parts ENABLE ROW LEVEL SECURITY;

COMMENT ON POLICY "ai_lessons_select_own" ON public.ai_lessons IS 'P1-02: creator-only SELECT — prevents IDOR by UUID (private by default). Use is_public flag if public sharing is later needed.';
COMMENT ON POLICY "ai_lesson_parts_select_own_lesson" ON public.ai_lesson_parts IS 'P1-02: only parts of owned lessons are readable (via parent ai_lessons.creator_id).';

COMMIT;
