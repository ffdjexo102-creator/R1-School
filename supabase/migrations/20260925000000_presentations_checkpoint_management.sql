-- =============================================================================
-- M9 (Presentation Studio 1.0): checkpoint management RLS
--
-- M1 shipped owner-only SELECT / INSERT / DELETE policies on
-- presentation_versions. Renaming a checkpoint (M9) needs an UPDATE policy too;
-- without it RLS silently filters the write and the API returns 500. This
-- migration is additive and mirrors the existing owner-only expression exactly.
-- =============================================================================

DROP POLICY IF EXISTS "presentation_versions_update_own" ON public.presentation_versions;
CREATE POLICY "presentation_versions_update_own" ON public.presentation_versions
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.presentations p
            WHERE p.id = presentation_id AND p.creator_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.presentations p
            WHERE p.id = presentation_id AND p.creator_id = auth.uid()
        )
    );
