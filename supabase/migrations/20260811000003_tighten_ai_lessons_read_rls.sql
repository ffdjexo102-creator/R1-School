-- ============================================================================
-- TIGHTEN AI LESSONS READ RLS (security audit)
-- ai_lessons / ai_lesson_parts were readable by ANY authenticated user
-- (originally "allows safe future cross-user caching / sharing" — but no
-- sharing feature exists, so every student could read every other student's
-- lesson titles, blueprints and full generated content).
-- Now: SELECT is owner-only, mirroring the write policies.
-- ============================================================================

DROP POLICY IF EXISTS "ai_lessons_select_authenticated" ON public.ai_lessons;
DROP POLICY IF EXISTS "ai_lesson_parts_select_authenticated" ON public.ai_lesson_parts;

CREATE POLICY "ai_lessons_select_own" ON public.ai_lessons
    FOR SELECT TO authenticated USING (creator_id = auth.uid());

CREATE POLICY "ai_lesson_parts_select_own_lesson" ON public.ai_lesson_parts
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.ai_lessons l
            WHERE l.id = lesson_id AND l.creator_id = auth.uid()
        )
    );