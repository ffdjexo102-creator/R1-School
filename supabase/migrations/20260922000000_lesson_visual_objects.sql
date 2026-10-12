-- ============================================================================
-- VISUAL LEARNING OBJECTS (R1 University — Lessons Generator)
-- Generic visual-object store: ONE table for Timeline, Graph, and Diagram.
-- The renderer regenerates the visualization entirely from `data`; only
-- structured educational content is persisted (never SVG/HTML/coordinates).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.lesson_visual_objects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id UUID NOT NULL REFERENCES public.ai_lessons(id) ON DELETE CASCADE,
    part_number INT CHECK (part_number IS NULL OR part_number > 0),
    type TEXT NOT NULL CHECK (type IN ('timeline', 'graph', 'diagram')),
    version INT NOT NULL DEFAULT 1 CHECK (version > 0),
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    style JSONB NOT NULL DEFAULT '{}'::jsonb,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_lesson_visual_objects_lesson
    ON public.lesson_visual_objects (lesson_id, part_number);

-- ----------------------------------------------------------------------------
-- Row Level Security (mirrors ai_lesson_parts + P1-02 creator-only privacy):
-- only the lesson creator may read or write their visual objects.
-- ----------------------------------------------------------------------------
ALTER TABLE public.lesson_visual_objects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "lesson_visual_objects_select_own_lesson" ON public.lesson_visual_objects;
CREATE POLICY "lesson_visual_objects_select_own_lesson" ON public.lesson_visual_objects
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.ai_lessons l
            WHERE l.id = lesson_id AND l.creator_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "lesson_visual_objects_insert_own_lesson" ON public.lesson_visual_objects;
CREATE POLICY "lesson_visual_objects_insert_own_lesson" ON public.lesson_visual_objects
    FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.ai_lessons l
            WHERE l.id = lesson_id AND l.creator_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "lesson_visual_objects_update_own_lesson" ON public.lesson_visual_objects;
CREATE POLICY "lesson_visual_objects_update_own_lesson" ON public.lesson_visual_objects
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.ai_lessons l
            WHERE l.id = lesson_id AND l.creator_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.ai_lessons l
            WHERE l.id = lesson_id AND l.creator_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "lesson_visual_objects_delete_own_lesson" ON public.lesson_visual_objects;
CREATE POLICY "lesson_visual_objects_delete_own_lesson" ON public.lesson_visual_objects
    FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.ai_lessons l
            WHERE l.id = lesson_id AND l.creator_id = auth.uid()
        )
    );

-- ----------------------------------------------------------------------------
-- updated_at trigger (reuses the project's shared function)
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_lesson_visual_objects_updated_at ON public.lesson_visual_objects;
CREATE TRIGGER trg_lesson_visual_objects_updated_at
    BEFORE UPDATE ON public.lesson_visual_objects
    FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();
