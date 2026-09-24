-- ============================================================================
-- R1 PRESENTATION STUDIO (Milestone 1)
-- presentations: canonical document store (Presentation State JSONB).
-- presentation_versions: explicit checkpoints for version history / restore.
-- Bucket presentation-images: private user image uploads for slides.
-- RLS: owner-only (creator_id = auth.uid()), mirroring ai_lessons privacy.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.presentations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'Untitled presentation' CHECK (char_length(title) BETWEEN 1 AND 300),
    document JSONB NOT NULL DEFAULT '{"slides":[]}'::jsonb,
    theme JSONB NOT NULL DEFAULT '{}'::jsonb,
    version INT NOT NULL DEFAULT 1 CHECK (version > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_presentations_creator
    ON public.presentations (creator_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.presentation_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    presentation_id UUID NOT NULL REFERENCES public.presentations(id) ON DELETE CASCADE,
    version INT NOT NULL CHECK (version > 0),
    label TEXT NOT NULL DEFAULT '' CHECK (char_length(label) <= 200),
    snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_presentation_versions_presentation
    ON public.presentation_versions (presentation_id, version DESC);

-- ----------------------------------------------------------------------------
-- Row Level Security: owner-only
-- ----------------------------------------------------------------------------
ALTER TABLE public.presentations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "presentations_select_own" ON public.presentations;
CREATE POLICY "presentations_select_own" ON public.presentations
    FOR SELECT TO authenticated
    USING (creator_id = auth.uid());

DROP POLICY IF EXISTS "presentations_insert_own" ON public.presentations;
CREATE POLICY "presentations_insert_own" ON public.presentations
    FOR INSERT TO authenticated
    WITH CHECK (creator_id = auth.uid());

DROP POLICY IF EXISTS "presentations_update_own" ON public.presentations;
CREATE POLICY "presentations_update_own" ON public.presentations
    FOR UPDATE TO authenticated
    USING (creator_id = auth.uid())
    WITH CHECK (creator_id = auth.uid());

DROP POLICY IF EXISTS "presentations_delete_own" ON public.presentations;
CREATE POLICY "presentations_delete_own" ON public.presentations
    FOR DELETE TO authenticated
    USING (creator_id = auth.uid());

ALTER TABLE public.presentation_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "presentation_versions_select_own" ON public.presentation_versions;
CREATE POLICY "presentation_versions_select_own" ON public.presentation_versions
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.presentations p
            WHERE p.id = presentation_id AND p.creator_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "presentation_versions_insert_own" ON public.presentation_versions;
CREATE POLICY "presentation_versions_insert_own" ON public.presentation_versions
    FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.presentations p
            WHERE p.id = presentation_id AND p.creator_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "presentation_versions_delete_own" ON public.presentation_versions;
CREATE POLICY "presentation_versions_delete_own" ON public.presentation_versions
    FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.presentations p
            WHERE p.id = presentation_id AND p.creator_id = auth.uid()
        )
    );

-- ----------------------------------------------------------------------------
-- updated_at trigger (reuses the project's shared function)
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_presentations_updated_at ON public.presentations;
CREATE TRIGGER trg_presentations_updated_at
    BEFORE UPDATE ON public.presentations
    FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

-- ----------------------------------------------------------------------------
-- Private storage bucket for slide images.
-- Writes go through the service-role API route; reads via signed URLs.
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('presentation-images', 'presentation-images', false)
ON CONFLICT (id) DO NOTHING;
