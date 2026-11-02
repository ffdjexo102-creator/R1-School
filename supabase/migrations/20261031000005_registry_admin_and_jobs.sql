-- ============================================================================
-- 20261031000005: EMBEDDING REGISTRY ADMINISTRATION + JOBS (Plan v2.3, M5)
--
-- Implements P0-7 / D-13 (rev.):
--   * at-most-one-active is structural (ux_embedding_single_active, M1)
--   * exactly-one-active is asserted at bootstrap (M1), on every activation
--     commit (below) and via the health function
--   * storage-compatibility guard: a model whose dims do not match the real
--     context_entities.embedding column type can never be activated
--   * concurrent activation of the same target is idempotent; of different
--     targets, the loser aborts on the partial unique index (23505)
--   * scheduled jobs are installed ONLY when pg_cron is actually present
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Storage compatibility helper (single source of truth)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.embedding_storage_type()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
    SELECT format_type(a.atttypid, a.atttypmod)
      FROM pg_attribute a
     WHERE a.attrelid = 'public.context_entities'::regclass
       AND a.attname = 'embedding'
       AND NOT a.attisdropped;
$$;

-- ---------------------------------------------------------------------------
-- 2. Activation / rollback (serialized, idempotent, invariant-checked)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_activate_embedding_model(
    p_model_key TEXT,
    p_action    TEXT DEFAULT 'activate',
    p_reason    TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor    TEXT := public.r1_actor();
    v_row      public.embedding_models%ROWTYPE;
    v_type     TEXT;
    v_expected TEXT;
    v_active   INT;
BEGIN
    IF NOT (v_actor = 'service_role' OR v_actor = 'server'
            OR (v_actor = 'authenticated' AND public.is_admin())) THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;
    IF p_action NOT IN ('activate', 'rollback') THEN
        RAISE EXCEPTION 'bad action %', p_action;
    END IF;

    SELECT * INTO v_row FROM public.embedding_models WHERE model_key = p_model_key FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'unknown embedding model %', p_model_key USING ERRCODE = '23503';
    END IF;

    -- storage-dimension compatibility --------------------------------------
    v_type := public.embedding_storage_type();
    v_expected := format('vector(%s)', v_row.dims);
    IF v_type IS DISTINCT FROM v_expected
       OR v_row.model_key NOT SIMILAR TO '%@' || v_row.dims::text THEN
        RAISE EXCEPTION 'incompatible_storage: column type % vs model % (dims %)',
            coalesce(v_type, '<missing>'), v_row.model_key, v_row.dims
            USING ERRCODE = '22023';
    END IF;

    -- idempotent: already active (concurrent same-target activation)
    IF v_row.status = 'active' THEN
        RETURN jsonb_build_object('status', 'noop', 'model_key', v_row.model_key,
                                  'active', true, 'detail', 'already active');
    END IF;

    UPDATE public.embedding_models
       SET status = 'retired', retired_at = now()
     WHERE status = 'active'
       AND model_key <> p_model_key;

    UPDATE public.embedding_models
       SET status = 'active', activated_at = now(), retired_at = NULL
     WHERE model_key = p_model_key
       AND status IN ('registered', 'retired');

    INSERT INTO public.embedding_model_events (model_key, action, actor, reason)
    VALUES (p_model_key, p_action, v_actor, p_reason);

    SELECT count(*) INTO v_active FROM public.embedding_models WHERE status = 'active';
    IF v_active <> 1 THEN
        RAISE EXCEPTION 'registry invariant violated: exactly one active expected, found %', v_active;
    END IF;

    RETURN jsonb_build_object('status', 'applied', 'action', p_action,
                              'model_key', p_model_key, 'active', true);
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Active model accessor (raises when the registry has no active model, so
--    callers can degrade to FTS-only explicitly instead of guessing)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_active_embedding_model()
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_key TEXT;
BEGIN
    SELECT model_key INTO v_key FROM public.embedding_models WHERE status = 'active';
    IF v_key IS NULL THEN
        RAISE EXCEPTION 'no_active_embedding_model' USING ERRCODE = 'P0002';
    END IF;
    RETURN v_key;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Health check (deploy gate + cron)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.embedding_registry_health()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor TEXT := public.r1_actor();
    v_active_count INT;
    v_active TEXT;
    v_dim INT;
    v_col TEXT;
    v_stale INT;
    v_ok BOOLEAN;
BEGIN
    IF v_actor NOT IN ('service_role', 'server', 'authenticated') THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;

    SELECT count(*) INTO v_active_count FROM public.embedding_models WHERE status = 'active';
    SELECT model_key, dims INTO v_active, v_dim FROM public.embedding_models WHERE status = 'active';
    v_col := public.embedding_storage_type();
    SELECT count(*) INTO v_stale
      FROM public.context_entities
     WHERE embedding IS NOT NULL
       AND embedding_model IS DISTINCT FROM (SELECT model_key FROM public.embedding_models WHERE status = 'active');

    v_ok := (v_active_count = 1
             AND v_col = format('vector(%s)', v_dim));

    RETURN jsonb_build_object(
        'healthy', v_ok,
        'active_count', v_active_count,       -- must be 1
        'active_model', v_active,
        'column_type', v_col,                 -- must equal vector(<active dims>)
        'expected_type', CASE WHEN v_dim IS NULL THEN NULL ELSE format('vector(%s)', v_dim) END,
        'stale_orphans', v_stale,             -- embeddings from a non-active model
        'checked_at', now());
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Conditional scheduled jobs — installed ONLY when pg_cron is present
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        -- expiry sweep every 15 minutes
        PERFORM cron.schedule(
            'ctx_expire_sweep',
            '*/15 * * * *',
            $job$SELECT public.ctx_expire_sweep(NULL, NULL, 5000);$job$
        );
        -- asset pending-lease reaper candidate sweep every 10 minutes
        PERFORM cron.schedule(
            'asset_reap_pending_sweep',
            '*/10 * * * *',
            $job$SELECT public.asset_reap_pending('sweep');$job$
        );
    ELSE
        RAISE NOTICE 'pg_cron absent: context expiry / asset reaper jobs not scheduled (app-side scheduler must run them; Phase 0 verifies availability)';
    END IF;
EXCEPTION WHEN undefined_table OR undefined_function OR invalid_schema_name THEN
    RAISE NOTICE 'pg_cron extension present but cron schema unavailable: jobs not scheduled';
END $$;

-- ---------------------------------------------------------------------------
-- 6. Grants
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.admin_activate_embedding_model(TEXT, TEXT, TEXT)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_activate_embedding_model(TEXT, TEXT, TEXT)
    TO authenticated, service_role; -- body additionally requires is_admin() for authenticated

REVOKE ALL ON FUNCTION public.get_active_embedding_model()
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_active_embedding_model()
    TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.embedding_registry_health()
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.embedding_registry_health()
    TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.embedding_storage_type()
    FROM PUBLIC, anon, authenticated, service_role; -- internal helper

NOTIFY pgrst, 'reload schema';
