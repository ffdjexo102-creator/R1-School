-- ============================================================================
-- ZOOM NAVIGATION (Phase 10) — additive, idempotent.
-- Links reference slides by stable id; deletion surfaces as broken, never
-- silently retargets. Owner-only RLS mirrors presentations.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.r1_zoom_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    presentation_id UUID NOT NULL REFERENCES public.presentations(id) ON DELETE CASCADE,
    source_slide_id TEXT NOT NULL CHECK (char_length(source_slide_id) BETWEEN 1 AND 80),
    type TEXT NOT NULL CHECK (type IN ('summary','section','slide')),
    target_id TEXT NOT NULL CHECK (char_length(target_id) BETWEEN 1 AND 80),
    section_title TEXT CHECK (section_title IS NULL OR char_length(section_title) <= 300),
    created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_r1_zoom_links_presentation
    ON public.r1_zoom_links (presentation_id, created_at DESC);

ALTER TABLE public.r1_zoom_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "r1_zoom_links_select_own" ON public.r1_zoom_links;
CREATE POLICY "r1_zoom_links_select_own" ON public.r1_zoom_links
    FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.presentations p WHERE p.id = presentation_id AND p.creator_id = auth.uid()));

DROP POLICY IF EXISTS "r1_zoom_links_insert_own" ON public.r1_zoom_links;
CREATE POLICY "r1_zoom_links_insert_own" ON public.r1_zoom_links
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (SELECT 1 FROM public.presentations p WHERE p.id = presentation_id AND p.creator_id = auth.uid()));

DROP POLICY IF EXISTS "r1_zoom_links_delete_own" ON public.r1_zoom_links;
CREATE POLICY "r1_zoom_links_delete_own" ON public.r1_zoom_links
    FOR DELETE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.presentations p WHERE p.id = presentation_id AND p.creator_id = auth.uid()));
