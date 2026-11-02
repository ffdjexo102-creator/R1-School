-- ============================================================================
-- 20261031000007: ASSET STORAGE BUCKET (R1 University — Plan v2.3, M2.1)
--
-- Deliberately NOT part of scripts/context-validate.ps1: the local PostgreSQL
-- container has no Supabase `storage` schema, so this migration is guarded and
-- becomes a no-op there. Apply it wherever Supabase Storage exists.
--
-- The bucket is private and has NO anon/authenticated storage policies: only
-- the service-role client used by src/lib/assets/trust.ts can read or write
-- objects. Browsers upload through /api/assets and never receive credentials
-- or a direct storage URL.
--
-- PRODUCT DECISION STILL OPEN (documented, not encoded here):
--   * retention / legal-hold window for original assets,
--   * per-user and per-presentation quotas,
--   * lifecycle rules for objects whose asset_blobs row is GC-finalized.
-- Until those are chosen, storage deletion stays with the two-phase GC
-- (asset_gc_step/asset_gc_finalize) and the app-side reaper; this migration
-- only provisions the bucket and its limits.
-- ============================================================================

DO $$
BEGIN
    IF to_regclass('storage.buckets') IS NULL THEN
        RAISE NOTICE 'storage schema not present; skipping assets bucket provisioning';
        RETURN;
    END IF;

    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
        'assets',
        'assets',
        false,
        26214400, -- 25 MiB, mirrors ASSET_MAX_BYTES in src/lib/assets/trust.ts
        ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf']
    )
    ON CONFLICT (id) DO UPDATE
        SET public             = false,
            file_size_limit    = EXCLUDED.file_size_limit,
            allowed_mime_types = EXCLUDED.allowed_mime_types;

    -- Stay private on every re-run.
    UPDATE storage.buckets SET public = false WHERE id = 'assets';

    RAISE NOTICE 'assets bucket provisioned (private, 25 MiB, 5 content types)';
END $$;