-- ============================================================================
-- 20261031000006: ASSET VERIFICATION BOUNDARY (R1 University — Plan v2.3, M2.1)
--
-- Closes the M2 trust-boundary gap without redesigning the approved asset
-- architecture. The M2 state machine (pending → ready/garbage/failed, DB-first
-- election, 5-minute leases, FOR UPDATE serialization) is preserved; what
-- changes is WHO may establish a trusted state and WHAT a storage path means:
--
--   1. A blob's storage object is owner-scoped: every path is
--      `u/<owner-uuid>/...`. A caller can never register, take over, or be
--      handed another user's object path.
--   2. `ready` is server-attested. A row can only become `ready` with
--      `verified_at` set by the trusted server, which is the only actor that
--      may complete a registration (asset_register/asset_confirm are
--      service_role-only). A browser client can therefore never self-certify
--      content integrity by claiming p_integrity_ok = true.
--   3. The trusted server computes the content hash from the actual uploaded
--      bytes (see src/lib/assets/trust.ts) before calling these RPCs, so the
--      globally-unique content_hash always describes the stored bytes.
--   4. Confirmation is idempotent, and a `failed` upload (a transient, non-
--      trusted terminal state) can be re-registered by the server. `garbage`
--      remains terminal until the two-phase GC finalize removes the row.
--
-- Clients keep exactly the RPC surface they need: asset_attach (link a ready,
-- server-verified blob to an owned presentation) and asset_source_add
-- (attribution on an owned link).
-- ============================================================================

DO $$
BEGIN
    IF to_regclass('public.asset_blobs') IS NULL THEN
        RAISE EXCEPTION 'M2.1 precondition failed: public.asset_blobs does not exist';
    END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 1. Columns: owner identity + server verification attestation
-- ---------------------------------------------------------------------------
ALTER TABLE public.asset_blobs
    ADD COLUMN IF NOT EXISTS owner_id    UUID REFERENCES public.profiles (id) ON DELETE SET NULL;
ALTER TABLE public.asset_blobs
    ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE public.asset_blobs
    ADD COLUMN IF NOT EXISTS verified_by TEXT;

-- Legacy rows (none expected: M2 is not deployed yet) must not trip the
-- ready⇒verified invariant when it is added below.
UPDATE public.asset_blobs
   SET verified_at = coalesce(verified_at, ready_at, now()),
       verified_by = coalesce(verified_by, 'legacy')
 WHERE state = 'ready' AND verified_at IS NULL;

-- ---------------------------------------------------------------------------
-- 2. Structural invariants
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    -- Owner-scoped storage namespace. A NULL owner is tolerated only for
    -- legacy/GC rows; every row the server creates has an owner.
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'asset_blobs_owner_scoped_path'
          AND conrelid = 'public.asset_blobs'::regclass
    ) THEN
        ALTER TABLE public.asset_blobs
            ADD CONSTRAINT asset_blobs_owner_scoped_path
            CHECK (owner_id IS NULL OR storage_path LIKE 'u/' || owner_id::text || '/%');
    END IF;

    -- A blob can never become ready without an explicit server verification
    -- stamp. This is the structural backstop behind the RPC checks.
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'asset_blobs_ready_requires_verification'
          AND conrelid = 'public.asset_blobs'::regclass
    ) THEN
        ALTER TABLE public.asset_blobs
            ADD CONSTRAINT asset_blobs_ready_requires_verification
            CHECK (state <> 'ready' OR verified_at IS NOT NULL);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_asset_blobs_owner ON public.asset_blobs (owner_id);

-- ---------------------------------------------------------------------------
-- 3. asset_register — trusted-server registration, owner-scoped path,
--    no cross-user path disclosure, failed-state recovery
-- ---------------------------------------------------------------------------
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
    v_actor    TEXT := public.r1_actor();
    v_target   UUID;
    v_prefix   TEXT;
    v_blob     public.asset_blobs%ROWTYPE;
    v_token    UUID;
    v_elected  TEXT;
BEGIN
    -- The hash and the storage path are only trustworthy when the caller is
    -- the server: a browser must never be able to pre-register an arbitrary
    -- hash or choose a storage namespace.
    IF v_actor NOT IN ('service_role', 'server') THEN
        RAISE EXCEPTION 'forbidden: asset registration is server-side' USING ERRCODE = '42501';
    END IF;
    IF p_user IS NULL THEN
        RAISE EXCEPTION 'service_role must pass p_user';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user) THEN
        RAISE EXCEPTION 'unknown target user %', p_user USING ERRCODE = '23503';
    END IF;
    v_target := p_user;

    IF p_content_hash IS NULL OR p_mime_type IS NULL OR p_byte_size IS NULL
       OR char_length(btrim(p_content_hash)) < 16
       OR p_byte_size <= 0 THEN
        RAISE EXCEPTION 'invalid asset registration arguments';
    END IF;

    -- Owner-scoped namespace: u/<owner-uuid>/<content-addressed name>
    v_prefix := 'u/' || v_target::text || '/';
    IF p_storage_path IS NULL
       OR left(p_storage_path, char_length(v_prefix)) <> v_prefix
       OR char_length(p_storage_path) > 512 THEN
        RAISE EXCEPTION 'storage path must be owner-scoped (%...)', v_prefix
            USING ERRCODE = '42501';
    END IF;

    -- DB-first election: attempt to become the electing uploader for this hash
    v_token := gen_random_uuid();
    INSERT INTO public.asset_blobs
        (content_hash, mime_type, byte_size, storage_path, owner_id,
         state, upload_token, lease_expires_at)
    VALUES
        (btrim(p_content_hash), p_mime_type, p_byte_size, p_storage_path, v_target,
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
    -- lock (a concurrent reaper 'drop').
    IF NOT FOUND THEN
        RETURN jsonb_build_object('status', 'retry', 'retryable', true,
                                  'content_hash', btrim(p_content_hash),
                                  'detail', 'blob row disappeared during election; retry');
    END IF;

    IF v_blob.state = 'ready' THEN
        -- content-addressed dedupe: same hash must describe the same bytes.
        -- The storage path is NEVER returned on dedupe (cross-user privacy).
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
        -- Explicit recovery rule: `failed` is a non-trusted terminal state that
        -- only the trusted server may reset. The row keeps its identity (same
        -- content hash) and starts a fresh lease under the new owner's path.
        UPDATE public.asset_blobs
           SET state = 'pending',
               owner_id = v_target,
               storage_path = p_storage_path,
               mime_type = p_mime_type,
               byte_size = p_byte_size,
               upload_token = v_token,
               lease_expires_at = now() + interval '5 minutes',
               ready_at = NULL,
               verified_at = NULL,
               verified_by = NULL,
               integrity_note = NULL,
               updated_at = now()
         WHERE content_hash = v_blob.content_hash
           AND state = 'failed';
        RETURN jsonb_build_object('status', 'elected', 'content_hash', v_blob.content_hash,
                                  'upload_token', v_token, 'storage_path', p_storage_path,
                                  'lease_expires_at', now() + interval '5 minutes',
                                  'recovered', true);
    END IF;

    -- pending state -----------------------------------------------------------
    IF v_blob.lease_expires_at IS NOT NULL AND v_blob.lease_expires_at > now() THEN
        -- Never reveal the incumbent's path to a different caller.
        RETURN jsonb_build_object('status', 'pending', 'retryable', true,
                                  'content_hash', v_blob.content_hash,
                                  'lease_expires_at', v_blob.lease_expires_at);
    END IF;

    -- Expired lease: take over. Re-point the row at the new owner's own
    -- namespace so the incumbent's abandoned object path can never leak.
    UPDATE public.asset_blobs
       SET owner_id = v_target,
           storage_path = p_storage_path,
           mime_type = p_mime_type,
           byte_size = p_byte_size,
           upload_token = v_token,
           lease_expires_at = now() + interval '5 minutes',
           updated_at = now()
     WHERE content_hash = btrim(p_content_hash)
       AND state = 'pending'
       AND (lease_expires_at IS NULL OR lease_expires_at <= now());
    RETURN jsonb_build_object('status', 'elected', 'content_hash', v_blob.content_hash,
                              'upload_token', v_token, 'storage_path', p_storage_path,
                              'lease_expires_at', now() + interval '5 minutes');
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. asset_confirm — server-attested promotion; idempotent; failure reporting
-- ---------------------------------------------------------------------------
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
    v_n     INT;
    v_state TEXT;
BEGIN
    -- Only the trusted server may attest object integrity. A client-supplied
    -- p_integrity_ok = true is not evidence and is never accepted.
    IF v_actor NOT IN ('service_role', 'server') THEN
        RAISE EXCEPTION 'forbidden: integrity confirmation is server-side' USING ERRCODE = '42501';
    END IF;

    IF p_content_hash IS NULL OR p_upload_token IS NULL THEN
        RAISE EXCEPTION 'content hash and upload token are required';
    END IF;

    IF p_integrity_ok THEN
        UPDATE public.asset_blobs
           SET state = 'ready', ready_at = now(),
               verified_at = now(), verified_by = v_actor,
               upload_token = NULL, lease_expires_at = NULL,
               integrity_note = NULL,
               updated_at = now()
         WHERE content_hash = btrim(p_content_hash)
           AND state = 'pending'
           AND upload_token = p_upload_token;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        IF v_n > 0 THEN
            RETURN jsonb_build_object('status', 'ready', 'content_hash', btrim(p_content_hash),
                                      'verified', true);
        END IF;

        -- Idempotency: a retried confirmation after a successful commit must
        -- report success, not a spurious retryable failure.
        SELECT state INTO v_state FROM public.asset_blobs
         WHERE content_hash = btrim(p_content_hash);
        IF v_state = 'ready' THEN
            RETURN jsonb_build_object('status', 'ready', 'content_hash', btrim(p_content_hash),
                                      'already', true, 'verified', true);
        END IF;

        RETURN jsonb_build_object('status', 'not_elected', 'retryable', true,
            'content_hash', btrim(p_content_hash), 'state', v_state,
            'detail', 'lease taken over or token no longer valid');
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
        IF v_n > 0 THEN
            RETURN jsonb_build_object('status', 'failed', 'content_hash', btrim(p_content_hash),
                                      'detail', p_integrity_note);
        END IF;

        SELECT state INTO v_state FROM public.asset_blobs
         WHERE content_hash = btrim(p_content_hash);
        IF v_state = 'failed' THEN
            RETURN jsonb_build_object('status', 'failed', 'content_hash', btrim(p_content_hash),
                                      'already', true, 'detail', p_integrity_note);
        END IF;

        RETURN jsonb_build_object('status', 'not_elected', 'retryable', true,
            'content_hash', btrim(p_content_hash), 'state', v_state);
    END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. asset_reap_pending — heal must also be an attested transition, and a
--    per-hash reaper action may not be applied blindly to every expired row
-- ---------------------------------------------------------------------------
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

    -- heal/drop depend on a per-object storage observation. Applying one
    -- observation to every expired row would over-heal or over-drop, so those
    -- actions require an explicit hash. Only the read-only sweep is global.
    IF p_action IN ('heal', 'drop') AND p_content_hash IS NULL THEN
        RAISE EXCEPTION 'p_content_hash is required for action %', p_action
            USING ERRCODE = '22023';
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
            -- The app-side reaper must first re-download the object and verify
            -- the content hash; only then is this attested promotion requested.
            UPDATE public.asset_blobs
               SET state = 'ready',
                   ready_at = now(),
                   verified_at = now(),
                   verified_by = 'reaper',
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

-- ---------------------------------------------------------------------------
-- 6. Grants — register/confirm become trusted-server RPCs; clients keep attach
--    and attribution, which cannot establish integrity or choose a path.
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.asset_register(UUID, TEXT, TEXT, BIGINT, TEXT)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.asset_register(UUID, TEXT, TEXT, BIGINT, TEXT)
    TO service_role;

REVOKE ALL ON FUNCTION public.asset_confirm(TEXT, UUID, BOOLEAN, TEXT)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.asset_confirm(TEXT, UUID, BOOLEAN, TEXT)
    TO service_role;

-- attach / source_add remain client-usable (owner-checked, no integrity claim)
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

-- ---------------------------------------------------------------------------
-- 7. Bounded expiry sweep (M1 p_limit was accepted but ignored)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ctx_expire_sweep(
    p_user UUID DEFAULT NULL,
    p_kind TEXT DEFAULT NULL,
    p_limit INT DEFAULT 1000
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor TEXT := public.r1_actor();
    v_rows  INT;
    v_limit INT;
BEGIN
    IF v_actor NOT IN ('service_role', 'server', 'authenticated') THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;
    IF v_actor = 'authenticated' THEN
        -- authenticated sweeps operate on their own scope only
        IF p_user IS NULL THEN
            p_user := auth.uid();
        ELSIF p_user <> auth.uid() THEN
            RAISE EXCEPTION 'forbidden: scope' USING ERRCODE = '42501';
        END IF;
        IF p_user IS NULL THEN
            RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
        END IF;
    END IF;

    -- A bounded sweep that is also concurrency-safe: two overlapping cron runs
    -- must not both claim the same rows unnecessarily. SKIP LOCKED lets a
    -- second worker process other expiring rows instead of blocking, and LIMIT
    -- makes p_limit real.
    v_limit := coalesce(p_limit, 1000);
    IF v_limit <= 0 THEN
        RAISE EXCEPTION 'p_limit must be positive' USING ERRCODE = '22023';
    END IF;

    WITH candidates AS (
        SELECT id FROM public.context_entities
         WHERE status = 'active'
           AND valid_to IS NOT NULL
           AND valid_to <= now()
           AND (CASE WHEN v_actor = 'authenticated' THEN user_id = auth.uid() ELSE true END)
           AND (p_user IS NULL OR user_id = p_user)
           AND (p_kind IS NULL OR kind = p_kind)
         ORDER BY valid_to
         LIMIT v_limit
         FOR UPDATE SKIP LOCKED
    ), swept AS (
        UPDATE public.context_entities e
           SET status = 'expired', status_changed_at = now()
          FROM candidates c
         WHERE e.id = c.id
         RETURNING 1
    )
    SELECT count(*) INTO v_rows FROM swept;

    RETURN jsonb_build_object('status', 'applied', 'expired', v_rows,
                              'limit', v_limit, 'swept_at', now());
END;
$$;

REVOKE ALL ON FUNCTION public.ctx_expire_sweep(UUID, TEXT, INT)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ctx_expire_sweep(UUID, TEXT, INT)
    TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';