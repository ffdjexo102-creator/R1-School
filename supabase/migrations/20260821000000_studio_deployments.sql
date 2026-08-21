-- ============================================================================
-- R1 STUDIO — deployment metadata
--
-- R1 Studio is local-first: project SOURCE CODE never leaves the device
-- unless the user explicitly publishes. This table stores only deployment
-- METADATA (site, url, status, sizes) so the Studio can show publish state
-- and history. Rows are owner-scoped by RLS; identity always comes from
-- auth.uid(), never from request payloads.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.studio_deployments (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    project_id   TEXT NOT NULL,
    project_name TEXT,
    site         TEXT,
    url          TEXT,
    status       TEXT NOT NULL CHECK (status IN ('success', 'failed')),
    file_count   INTEGER,
    total_bytes  BIGINT,
    error        TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS studio_deployments_user_project_idx
    ON public.studio_deployments (user_id, project_id, created_at DESC);

ALTER TABLE public.studio_deployments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "studio_deployments_select_own" ON public.studio_deployments;
CREATE POLICY "studio_deployments_select_own"
    ON public.studio_deployments
    FOR SELECT
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "studio_deployments_insert_own" ON public.studio_deployments;
CREATE POLICY "studio_deployments_insert_own"
    ON public.studio_deployments
    FOR INSERT
    WITH CHECK (auth.uid() = user_id);

COMMIT;
