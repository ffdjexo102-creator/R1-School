-- ============================================================================
-- 20261031000002: ASSET PROVENANCE (R1 University — Plan v2.3, M2)
--
-- Implements D-10: content-addressed blob/source/attachment model with
--   * DB-first upload election (register) + 5-minute pending leases
--   * ready-state validated and locked INSIDE attach (never inferred from FK)
--   * GC serialized on the same asset_blobs row lock, re-counting links
--   * atomic source registration + primary attribution under the lock
--   * reaper recovery incl. "storage upload succeeded, ready update failed"
--
-- All write paths are SECURITY DEFINER RPCs; clients hold no direct DML.
-- Every RPC serializes on: SELECT ... FROM asset_blobs WHERE content_hash=$1
-- FOR UPDATE  (single lock resource ⇒ no deadlock cycles).
-- ============================================================================

DO $$
BEGIN
    IF to_regclass('public.presentations') IS NULL THEN
        RAISE EXCEPTION 'M2 precondition failed: public.presentations does not exist';
    END IF;
    IF to_regclass('public.profiles') IS NULL THEN
        RAISE EXCEPTION 'M2 precondition failed: public.profiles does not exist';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_attribute a
        WHERE a.attrelid = 'public.presentations'::regclass
          AND a.attname = 'creator_id' AND NOT a.attisdropped
    ) THEN
        RAISE EXCEPTION 'M2 precondition failed: presentations.creator_id missing';
    END IF;
END $$;

-- ---------------------------------------------------------------------------
-- TABLES
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.asset_blobs (
    content_hash    TEXT PRIMARY KEY CHECK (char_length(content_hash) BETWEEN 16 AND 128),
    mime_type       TEXT NOT NULL CHECK (char_length(mime_type) <= 100),
    byte_size       BIGINT NOT NULL CHECK (byte_size > 0),
    storage_path    TEXT NOT NULL,
    width           INT,
    height          INT,
    state           TEXT NOT NULL DEFAULT 'pending'
                    CHECK (state IN ('pending', 'ready', 'garbage', 'failed')),
    upload_token    UUID,
    lease_expires_at TIMESTAMPTZ,
    integrity_note  TEXT,          -- populated on 'failed': mismatch specifics
    ready_at        TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((state = 'pending') = (upload_token IS NOT NULL)),
    CHECK (ready_at IS NULL OR state IN ('ready', 'garbage'))
);

CREATE TABLE IF NOT EXISTS public.asset_sources (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    content_hash   TEXT NOT NULL REFERENCES public.asset_blobs (content_hash) ON DELETE CASCADE,
    source_url     TEXT NOT NULL,
    source_domain  TEXT NOT NULL DEFAULT '' CHECK (char_length(source_domain) <= 200),
    license        TEXT NOT NULL DEFAULT 'unknown' CHECK (char_length(license) <= 100),
    attribution    TEXT NOT NULL DEFAULT '' CHECK (char_length(attribution) <= 500),
    is_primary     BOOLEAN NOT NULL DEFAULT false,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- per-hash primary uniqueness backstop (25505 caught → already primary)
CREATE UNIQUE INDEX IF NOT EXISTS ux_asset_sources_primary
    ON public.asset_sources (content_hash)
    WHERE is_primary;

CREATE INDEX IF NOT EXISTS idx_asset_sources_hash ON public.asset_sources (content_hash);

CREATE TABLE IF NOT EXISTS public.presentation_assets (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    presentation_id UUID NOT NULL REFERENCES public.presentations (id) ON DELETE CASCADE,
    content_hash    TEXT NOT NULL,
    element_id      TEXT CHECK (char_length(element_id) <= 80),
    added_by        UUID NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.presentation_assets
    DROP CONSTRAINT IF EXISTS fk_presentation_assets_blob_ready;
-- fk: existence only — READINESS is proven by the locked state read, never by
-- the FK itself (correcting the v2.2 claim). Purposely plain FK.
DO $$
BEGIN
    -- Scope the existence probe to the owning table: a constraint with this
    -- name on ANY table elsewhere in the database must not make this a silent
    -- no-op that leaves content_hash unconstrained.
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_presentation_assets_blob'
          AND conrelid = 'public.presentation_assets'::regclass
    ) THEN
        ALTER TABLE public.presentation_assets
            ADD CONSTRAINT fk_presentation_assets_blob
            FOREIGN KEY (content_hash)
            REFERENCES public.asset_blobs (content_hash);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_pres_assets_presentation ON public.presentation_assets (presentation_id);
CREATE INDEX IF NOT EXISTS idx_pres_assets_blob ON public.presentation_assets (content_hash);
CREATE INDEX IF NOT EXISTS idx_asset_blobs_gc ON public.asset_blobs (ready_at)
    WHERE state = 'ready';
CREATE INDEX IF NOT EXISTS idx_asset_blobs_lease ON public.asset_blobs (lease_expires_at)
    WHERE state = 'pending';

ALTER TABLE public.asset_blobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asset_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.presentation_assets ENABLE ROW LEVEL SECURITY;

-- No direct client surface: table privileges are revoked and RLS is deny-all.
-- Reads and writes both go through the SECURITY DEFINER RPCs above.
REVOKE ALL ON public.asset_blobs        FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.asset_sources      FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.presentation_assets FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- FUNCTIONS
-- ---------------------------------------------------------------------------

-- asset_register: DB-first election + 5-minute lease. Returns the acting
-- caller's obligation:
--   elected    → upload to storage_path, then call asset_confirm
--   pending    → someone else holds the upload lease (retry later)
--   existing   → blob ready (dedupe success)
--   gc/err states surface as structured jsonb.
CREATE OR REPLACE FUNCTION public.asset_register(
    p_user         UUID,
    p_content_hash TEXT,
    p_mime_type    TEXT,
    p_byte_size    BIGINT,
    p_storage_path TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor TEXT := public.r1_actor();
    v_target UUID;
    v_blob  public.asset_blobs%ROWTYPE;
    v_token UUID;
    v_elected TEXT;
BEGIN
    IF v_actor NOT IN ('authenticated', 'service_role') THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;
    IF v_actor = 'authenticated' THEN
        v_target := auth.uid();
        IF v_target IS NULL THEN
            RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
        END IF;
        -- user-supplied p_user ignored for authenticated (own scope only)
        v_target := v_target;
    ELSE
        IF p_user IS NULL THEN
            RAISE EXCEPTION 'service_role must pass p_user';
        END IF;
        v_target := p_user;
    END IF;

    IF p_content_hash IS NULL OR p_mime_type IS NULL OR p_byte_size IS NULL
       OR char_length(btrim(p_content_hash)) < 16
       OR p_byte_size <= 0 THEN
        RAISE EXCEPTION 'invalid asset registration arguments';
    END IF;

    -- DB-first election: attempt to become the electing uploader for this hash
    v_token := gen_random_uuid();
    INSERT INTO public.asset_blobs
        (content_hash, mime_type, byte_size, storage_path,
         state, upload_token, lease_expires_at)
    VALUES
        (btrim(p_content_hash), p_mime_type, p_byte_size, p_storage_path,
         'pending', v_token, now() + interval '5 minutes')
    ON CONFLICT (content_hash) DO NOTHING
    RETURNING content_hash INTO v_elected;

    IF v_elected IS NOT NULL THEN
        RETURN jsonb_build_object('status', 'elected', 'content_hash', btrim(p_content_hash),
                                  'upload_token', v_token, 'storage_path', p_storage_path,
                                  'lease_expires_at', now() + interval '5 minutes');
    END IF;

    SELECT * INTO v_blob FROM public.asset_blobs
     WHERE content_hash = btrim(p_content_hash)
       FOR UPDATE;

    -- The conflicting row can be removed between the election INSERT and this
    -- lock (a concurrent reaper 'drop'). Without this guard every branch below
    -- is skipped and the function would return a false 'elected' with a NULL
    -- content_hash / storage_path.
    IF NOT FOUND THEN
        RETURN jsonb_build_object('status', 'retry', 'retryable', true,
                                  'content_hash', btrim(p_content_hash),
                                  'detail', 'blob row disappeared during election; retry');
    END IF;

    IF v_blob.state = 'ready' THEN
        -- content-addressed dedupe: same hash must describe the same bytes
        IF v_blob.byte_size <> p_byte_size OR v_blob.mime_type <> p_mime_type THEN
            RAISE EXCEPTION 'blob_integrity_mismatch: hash % stored with byte_size % / mime %, registration claims % / %',
                v_blob.content_hash, v_blob.byte_size, v_blob.mime_type, p_byte_size, p_mime_type;
        END IF;
        RETURN jsonb_build_object('status', 'existing', 'content_hash', v_blob.content_hash,
                                  'byte_size', v_blob.byte_size, 'mime_type', v_blob.mime_type);
    END IF;
    IF v_blob.state = 'garbage' THEN
        RETURN jsonb_build_object('status', 'gc_in_progress', 'retryable', true,
                                  'content_hash', v_blob.content_hash);
    END IF;
    IF v_blob.state = 'failed' THEN
        RETURN jsonb_build_object('status', 'failed', 'retryable', false,
                                  'content_hash', v_blob.content_hash,
                                  'detail', v_blob.integrity_note);
    END IF;

    -- pending state -----------------------------------------------------------
    IF v_blob.lease_expires_at IS NOT NULL AND v_blob.lease_expires_at > now() THEN
        RETURN jsonb_build_object('status', 'pending', 'retryable', true,
                                  'content_hash', v_blob.content_hash,
                                  'lease_expires_at', v_blob.lease_expires_at);
    END IF;

    -- expired lease: take over (re-token; content-addressed → idempotent)
    UPDATE public.asset_blobs
       SET upload_token = v_token,
           lease_expires_at = now() + interval '5 minutes',
           updated_at = now()
     WHERE content_hash = btrim(p_content_hash)
       AND state = 'pending'
       AND (lease_expires_at IS NULL OR lease_expires_at <= now());
    RETURN jsonb_build_object('status', 'elected', 'content_hash', v_blob.content_hash,
                              'upload_token', v_token, 'storage_path', v_blob.storage_path,
                              'lease_expires_at', now() + interval '5 minutes');
END;
$$;

-- Upload token re-validation for confirm (single row, token-scoped)
CREATE OR REPLACE FUNCTION public.asset_confirm(
    p_content_hash TEXT,
    p_upload_token UUID,
    p_integrity_ok BOOLEAN DEFAULT true,
    p_integrity_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor TEXT := public.r1_actor();
    v_n INT;
BEGIN
    IF v_actor NOT IN ('authenticated', 'service_role') THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;

    IF p_integrity_ok THEN
        UPDATE public.asset_blobs
           SET state = 'ready', ready_at = now(),
               upload_token = NULL, lease_expires_at = NULL,
               integrity_note = NULL,
               updated_at = now()
         WHERE content_hash = btrim(p_content_hash)
           AND state = 'pending'
           AND upload_token = p_upload_token;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        IF v_n = 0 THEN
            RETURN jsonb_build_object('status', 'not_elected', 'retryable', true,
                'content_hash', btrim(p_content_hash),
                'detail', 'lease taken over or already confirmed');
        END IF;
        RETURN jsonb_build_object('status', 'ready', 'content_hash', btrim(p_content_hash));
    ELSE
        UPDATE public.asset_blobs
           SET state = 'failed',
               integrity_note = p_integrity_note,
               upload_token = NULL, lease_expires_at = NULL,
               updated_at = now()
         WHERE content_hash = btrim(p_content_hash)
           AND state = 'pending'
           AND upload_token = p_upload_token;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        IF v_n = 0 THEN
            RETURN jsonb_build_object('status', 'not_elected', 'retryable', true,
                'content_hash', btrim(p_content_hash));
        END IF;
        RETURN jsonb_build_object('status', 'failed', 'content_hash', btrim(p_content_hash),
            'detail', p_integrity_note);
    END IF;
END;
$$;

-- asset_attach: LOCK the blob row, then validate ready state in the SAME
-- transaction — the v2.3 correction of the v2.2 claim that a FK enforces
-- state='ready' (it does not).
CREATE OR REPLACE FUNCTION public.asset_attach(
    p_user           UUID,
    p_presentation_id UUID,
    p_content_hash   TEXT,
    p_element_id     TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor TEXT := public.r1_actor();
    v_uid   UUID;
    v_blob  public.asset_blobs%ROWTYPE;
    v_oid   UUID;
BEGIN
    IF v_actor NOT IN ('authenticated', 'service_role') THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;

    IF v_actor = 'authenticated' THEN
        v_uid := auth.uid();
        IF v_uid IS NULL THEN
            RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
        END IF;
        -- ownership enforced by the creator_id check below (p_user ignored)
    ELSE
        IF p_user IS NULL THEN
            RAISE EXCEPTION 'service_role must pass p_user';
        END IF;
        v_uid := p_user;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.presentations
         WHERE id = p_presentation_id AND creator_id = v_uid
    ) THEN
        RAISE EXCEPTION 'forbidden: presentation not owned by caller' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_blob FROM public.asset_blobs
     WHERE content_hash = btrim(p_content_hash)
       FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status', 'unknown_blob', 'retryable', false,
                                  'content_hash', btrim(p_content_hash));
    END IF;

    IF v_blob.state = 'pending' THEN
        RETURN jsonb_build_object('status', 'pending', 'retryable', true,
            'content_hash', v_blob.content_hash,
            'lease_expires_at', v_blob.lease_expires_at,
            'recover_hint', CASE
                WHEN v_blob.lease_expires_at IS NULL OR v_blob.lease_expires_at <= now()
                THEN 'asset_pending_recover: run asset_reap_pending first'
                ELSE 'asset_pending: wait for lease completion' END);
    END IF;

    IF v_blob.state = 'garbage' THEN
        RETURN jsonb_build_object('status', 'asset_retired', 'retryable', true,
                                  'content_hash', v_blob.content_hash);
    END IF;

    IF v_blob.state = 'failed' THEN
        RETURN jsonb_build_object('status', 'failed', 'retryable', false,
                                  'content_hash', v_blob.content_hash,
                                  'detail', v_blob.integrity_note);
    END IF;

    INSERT INTO public.presentation_assets
        (presentation_id, content_hash, element_id, added_by)
    VALUES (p_presentation_id, v_blob.content_hash, p_element_id, v_uid)
    RETURNING id INTO v_oid;

    RETURN jsonb_build_object('status', 'attached', 'asset_id', v_oid,
                              'content_hash', v_blob.content_hash);
END;
$$;

-- asset_source_add: source registration + primary attribution; both under the
-- blob row lock so concurrent registrars cannot race the is_primary claim.
CREATE OR REPLACE FUNCTION public.asset_source_add(
    p_user          UUID,
    p_content_hash  TEXT,
    p_source_url    TEXT,
    p_attribution   TEXT DEFAULT '',
    p_license       TEXT DEFAULT 'unknown'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor TEXT := public.r1_actor();
    v_uid UUID;
    v_blob public.asset_blobs%ROWTYPE;
    v_sid UUID;
    v_is_new BOOLEAN;
BEGIN
    IF v_actor NOT IN ('authenticated', 'service_role') THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;
    IF v_actor = 'authenticated' THEN
        v_uid := auth.uid();
        IF v_uid IS NULL THEN
            RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
        END IF;
    ELSE
        IF p_user IS NULL THEN
            RAISE EXCEPTION 'service_role must pass p_user';
        END IF;
        v_uid := p_user;
    END IF;

    SELECT * INTO v_blob FROM public.asset_blobs
     WHERE content_hash = btrim(p_content_hash)
       FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status', 'unknown_blob', 'content_hash', btrim(p_content_hash));
    END IF;

    IF v_blob.state NOT IN ('ready') THEN
        RETURN jsonb_build_object('status', 'not_attachable', 'retryable', true,
                                  'state', v_blob.state, 'content_hash', v_blob.content_hash);
    END IF;

    -- attribution provenance requires an owned link; but a server image-search
    -- registrar may register source metadata before the blob is attached —
    -- permit service_role without any link (trusted server-side path).
    IF v_actor = 'authenticated' THEN
        IF NOT EXISTS (
            SELECT 1
              FROM public.presentation_assets pa
              JOIN public.presentations p ON p.id = pa.presentation_id
             WHERE pa.content_hash = btrim(p_content_hash)
               AND p.creator_id = v_uid
        ) THEN
            RAISE EXCEPTION 'forbidden: no owned presentation linked to this blob'
                  USING ERRCODE = '42501';
        END IF;
    END IF;

    -- Dedupe: the blob row lock serializes every writer for this hash, so an
    -- explicit existence check is race-free; ux_asset_sources_url remains as a
    -- structural backstop for any path that bypasses the lock.
    SELECT id INTO v_sid
      FROM public.asset_sources
     WHERE content_hash = btrim(p_content_hash)
       AND source_url = left(p_source_url, 2000)
     LIMIT 1;

    IF v_sid IS NULL THEN
        INSERT INTO public.asset_sources
            (content_hash, source_url, source_domain, license, attribution, is_primary)
        VALUES
            (btrim(p_content_hash), left(p_source_url, 2000),
             left(split_part(p_source_url, '//', 2), 200),
             left(coalesce(p_license, 'unknown'), 100),
             left(coalesce(p_attribution, ''), 500),
             false)
        RETURNING id INTO v_sid;
        v_is_new := true;
    ELSE
        v_is_new := false;
    END IF;

    -- is_primary = attribution of record: keep an *existing* primary if any,
    -- else claim this one; all under the same blob row lock.
    IF NOT EXISTS (
        SELECT 1 FROM public.asset_sources
         WHERE content_hash = btrim(p_content_hash) AND is_primary
    ) THEN
        UPDATE public.asset_sources SET is_primary = true WHERE id = v_sid;
    END IF;

    RETURN jsonb_build_object('status', 'applied', 'source_id', v_sid,
                              'created', coalesce(v_is_new, true),
                              'content_hash', btrim(p_content_hash));
END;
$$;

-- structural dedupe backstop for asset_sources (also the conflict target used
-- by any direct service-role maintenance inserts).
CREATE UNIQUE INDEX IF NOT EXISTS ux_asset_sources_url
    ON public.asset_sources (content_hash, md5(source_url));

-- asset_reap_pending: lease-expired recovery. Storage HEAD is app-side:
-- two structured sub-actions:
--   heal   → storage object present: promote pending → ready (covers the
--            upload-succeeded-but-ready-failed case)
--   drop   → no object and row old: delete pending row (re-electable)
-- Both run as a server action; per-call 'action'
CREATE OR REPLACE FUNCTION public.asset_reap_pending(
    p_action TEXT DEFAULT 'sweep',  -- 'sweep' (returns list) | 'heal' | 'drop'
    p_content_hash TEXT DEFAULT NULL,
    p_keep_alive_older_than INTERVAL DEFAULT interval '30 minutes'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor TEXT := public.r1_actor();
    r RECORD;
    v_healed INT := 0;
    v_dropped INT := 0;
    v_list JSONB := '[]'::jsonb;
BEGIN
    IF v_actor NOT IN ('service_role', 'server') THEN
        RAISE EXCEPTION 'forbidden: reaper is server-side' USING ERRCODE = '42501';
    END IF;

    IF p_action NOT IN ('sweep', 'heal', 'drop') THEN
        RAISE EXCEPTION 'action must be sweep|heal|drop';
    END IF;

    FOR r IN
        SELECT * FROM public.asset_blobs
         WHERE state = 'pending'
           AND (lease_expires_at IS NULL OR lease_expires_at <= now())
           AND (p_content_hash IS NULL OR content_hash = btrim(p_content_hash))
         FOR UPDATE
    LOOP
        IF p_action = 'sweep' THEN
            v_list := v_list || jsonb_build_object(
                'content_hash', r.content_hash,
                'lease_expires_at', r.lease_expires_at,
                'age', now() - r.created_at);
            CONTINUE;
        END IF;

        IF p_action = 'heal' THEN
            -- storage object exists (verified by app-side HEAD before calling)
            UPDATE public.asset_blobs
               SET state = 'ready',
                   ready_at = now(),
                   upload_token = NULL,
                   lease_expires_at = NULL,
                   updated_at = now()
             WHERE content_hash = r.content_hash AND state = 'pending';
            v_healed := v_healed + 1;
        END IF;

        IF p_action = 'drop' THEN
            IF now() - r.created_at > p_keep_alive_older_than THEN
                DELETE FROM public.asset_blobs WHERE content_hash = r.content_hash;
                v_dropped := v_dropped + 1;
            END IF;
        END IF;
    END LOOP;

    RETURN jsonb_build_object('status', 'applied',
        'action', p_action, 'healed', v_healed, 'dropped', v_dropped,
        'pending_list', v_list);
END;
$$;

-- asset_gc_step: one GC unit of work over an expiring ready blob candidate.
-- serialized on the blob FOR UPDATE row lock vs concurrent attach:
--   * attach wins lock first   → GC re-counts and sees the link, skips.
--   * gc wins lock first       → marks garbage; attach then reports asset_retired.
-- no referenced blob can ever be deleted while a link is visible.
CREATE OR REPLACE FUNCTION public.asset_gc_step(
    p_content_hash TEXT,
    p_object_exists BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor TEXT := public.r1_actor();
    v_blob public.asset_blobs%ROWTYPE;
    v_refs INT;
BEGIN
    IF v_actor NOT IN ('service_role', 'server') THEN
        RAISE EXCEPTION 'forbidden: gc is server-side' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_blob FROM public.asset_blobs
     WHERE content_hash = btrim(p_content_hash)
       FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status', 'gone', 'content_hash', btrim(p_content_hash));
    END IF;

    IF v_blob.state <> 'ready' THEN
        RETURN jsonb_build_object('status', 'skipped', 'state', v_blob.state,
                                  'content_hash', v_blob.content_hash);
    END IF;

    IF coalesce(v_blob.ready_at, now()) > now() - interval '7 days' THEN
        RETURN jsonb_build_object('status', 'skipped', 'reason', 'grace_period',
                                  'content_hash', v_blob.content_hash);
    END IF;

    SELECT count(*) INTO v_refs FROM public.presentation_assets
     WHERE content_hash = v_blob.content_hash;

    IF v_refs > 0 THEN
        RETURN jsonb_build_object('status', 'skipped', 'reason', 'referenced',
                                  'refs', v_refs, 'content_hash', v_blob.content_hash);
    END IF;

    UPDATE public.asset_blobs SET state = 'garbage', updated_at = now()
     WHERE content_hash = v_blob.content_hash;

    RETURN jsonb_build_object('status', 'garbage_marked', 'content_hash', v_blob.content_hash,
        'note', CASE WHEN p_object_exists THEN 'delete storage object then row' ELSE 'delete row' END);
END;
$$;

-- asset_gc_finalize: after storage deletion (second phase): drop the row
CREATE OR REPLACE FUNCTION public.asset_gc_finalize(
    p_content_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor TEXT := public.r1_actor();
    v_blob public.asset_blobs%ROWTYPE;
    v_refs INT;
BEGIN
    IF v_actor NOT IN ('service_role', 'server') THEN
        RAISE EXCEPTION 'forbidden: gc is server-side' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_blob FROM public.asset_blobs
     WHERE content_hash = btrim(p_content_hash)
       FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status', 'gone', 'content_hash', btrim(p_content_hash));
    END IF;

    -- Two-phase GC contract: only a blob already marked 'garbage' by
    -- asset_gc_step may be deleted. Deleting a 'ready' blob here would bypass
    -- the 7-day grace period and the storage-object deletion phase.
    IF v_blob.state <> 'garbage' THEN
        RETURN jsonb_build_object('status', 'skipped', 'reason', 'not_garbage',
                                  'state', v_blob.state,
                                  'content_hash', v_blob.content_hash);
    END IF;

    -- safety re-count even in finalize (crash-between-phases case)
    SELECT count(*) INTO v_refs FROM public.presentation_assets
     WHERE content_hash = v_blob.content_hash;
    IF v_refs > 0 THEN
        RETURN jsonb_build_object('status', 'skipped', 'reason', 'referenced',
                                  'refs', v_refs, 'content_hash', v_blob.content_hash);
    END IF;

    DELETE FROM public.asset_blobs WHERE content_hash = v_blob.content_hash;
    RETURN jsonb_build_object('status', 'deleted', 'content_hash', btrim(p_content_hash));
END;
$$;

-- ---------------------------------------------------------------------------
-- GRANTS
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.asset_register(UUID, TEXT, TEXT, BIGINT, TEXT)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.asset_register(UUID, TEXT, TEXT, BIGINT, TEXT)
    TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.asset_confirm(TEXT, UUID, BOOLEAN, TEXT)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.asset_confirm(TEXT, UUID, BOOLEAN, TEXT)
    TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.asset_attach(UUID, UUID, TEXT, TEXT)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.asset_attach(UUID, UUID, TEXT, TEXT)
    TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.asset_source_add(UUID, TEXT, TEXT, TEXT, TEXT)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.asset_source_add(UUID, TEXT, TEXT, TEXT, TEXT)
    TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.asset_reap_pending(TEXT, TEXT, INTERVAL)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.asset_reap_pending(TEXT, TEXT, INTERVAL)
    TO service_role;

REVOKE ALL ON FUNCTION public.asset_gc_step(TEXT, BOOLEAN)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.asset_gc_step(TEXT, BOOLEAN)
    TO service_role;

REVOKE ALL ON FUNCTION public.asset_gc_finalize(TEXT)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.asset_gc_finalize(TEXT)
    TO service_role;

NOTIFY pgrst, 'reload schema';
