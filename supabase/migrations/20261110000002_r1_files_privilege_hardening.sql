-- ============================================================================
-- 20261110000002 — Least-privilege hardening for the R1 file/zoom tables
--
-- Supabase's default privileges grant ALL on new public tables to anon and
-- authenticated. RLS only mediates SELECT/INSERT/UPDATE/DELETE; TRUNCATE,
-- REFERENCES and TRIGGER bypass it. These tables are authenticated-only, so:
--   * anon gets no table access at all;
--   * authenticated keeps exactly SELECT/INSERT/UPDATE/DELETE (the app's
--     actual access paths) and loses the non-DML capabilities.
-- service_role is unchanged.
-- ============================================================================

BEGIN;

REVOKE ALL ON TABLE
    public.r1_files,
    public.r1_file_versions,
    public.r1_file_references,
    public.r1_assets,
    public.r1_brand_profiles,
    public.r1_file_chunks,
    public.r1_processing_jobs,
    public.r1_zoom_links
FROM anon;

REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE
    public.r1_files,
    public.r1_file_versions,
    public.r1_file_references,
    public.r1_assets,
    public.r1_brand_profiles,
    public.r1_file_chunks,
    public.r1_processing_jobs,
    public.r1_zoom_links
FROM authenticated;

COMMIT;
