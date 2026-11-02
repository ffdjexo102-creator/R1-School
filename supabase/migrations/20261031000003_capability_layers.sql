-- ============================================================================
-- 20261031000003: CAPABILITY LAYERS (R1 University — Plan v2.3, M3)
--
-- Implements D-12 (rev.): deterministic capability evidence merge across four
-- layers —
--     1. admin disable-only     (ai_provider_configs.disabled_capabilities)
--     2. curated                (rank 1)
--     3. remote provider metadata (rank 2)
--     4. local probe results     (rank 3)
--     5. runtime evidence        (rank 4)
--   * evidence ranked: runtime(4) > probe(3) > remote(2) > curated(1)
--   * TTL eligibility per (rank, sign): a stale POSITIVE degrades to 'unknown',
--     never silently to 'supported'
--   * only deterministic error signatures may write a negative; transient
--     failures (5xx/timeout/rate limit) write nothing (stay 'unknown')
--   * higher-rank evidence can never be overwritten by lower-rank
--   * user preference narrowing applies ABOVE the resolved result and is
--     enforced app-side (never a widening)
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Admin capability disable (additive column; admin-only table)
-- ---------------------------------------------------------------------------
ALTER TABLE public.ai_provider_configs
    ADD COLUMN IF NOT EXISTS disabled_capabilities TEXT[] NOT NULL DEFAULT '{}'::text[];

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_ai_provider_disabled_caps'
          AND conrelid = 'public.ai_provider_configs'::regclass
    ) THEN
        ALTER TABLE public.ai_provider_configs
            ADD CONSTRAINT chk_ai_provider_disabled_caps
            CHECK (disabled_capabilities <@ ARRAY['vision', 'json', 'tools', 'streaming', 'embeddings', 'long_context']::text[]);
    END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Capability evidence cache
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.model_capability_probes (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider    TEXT NOT NULL,
    model_id    TEXT NOT NULL,
    capability  TEXT NOT NULL CHECK (capability IN ('vision', 'json', 'tools', 'streaming', 'embeddings', 'long_context')),
    state       TEXT NOT NULL CHECK (state IN ('supported', 'unsupported', 'unknown')),
    evidence    TEXT NOT NULL DEFAULT 'probe' CHECK (evidence IN ('runtime', 'probe', 'remote', 'curated')),
    rank        SMALLINT NOT NULL GENERATED ALWAYS AS (
                    CASE evidence
                        WHEN 'runtime' THEN 4
                        WHEN 'probe'   THEN 3
                        WHEN 'remote'  THEN 2
                        WHEN 'curated' THEN 1
                    END) STORED,
    detail      TEXT,
    checked_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (provider, model_id, capability, evidence)
);
CREATE INDEX IF NOT EXISTS idx_cap_probes_lookup
    ON public.model_capability_probes (provider, model_id, capability);

ALTER TABLE public.model_capability_probes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.model_capability_probes FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Evidence upsert (higher rank wins; TTL evaluated at read)
--    Only deterministic negatives may pass state='unsupported'. The app layer
--    enforces that classification; the RPC additionally refuses to record a
--    negative without explicit deterministic detail (defense in depth).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_capability_evidence(
    p_provider   TEXT,
    p_model_id   TEXT,
    p_capability TEXT,
    p_state      TEXT,
    p_evidence   TEXT,
    p_detail     TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor TEXT := public.r1_actor();
    v_rank  SMALLINT;
BEGIN
    IF v_actor NOT IN ('service_role', 'server') THEN
        RAISE EXCEPTION 'forbidden: capability evidence is server-side' USING ERRCODE = '42501';
    END IF;
    IF p_state NOT IN ('supported', 'unsupported', 'unknown')
       OR p_evidence NOT IN ('runtime', 'probe', 'remote', 'curated') THEN
        RAISE EXCEPTION 'invalid state/evidence';
    END IF;
    -- transient failures must never become false unsupported claims
    IF p_state = 'unsupported'
       AND (p_detail IS NULL OR btrim(p_detail) = ''
            OR lower(p_detail) NOT SIMILAR TO '%(404|405|model_not_found|endpoint_absent|not_supported_by_model|invalid_request)%') THEN
        RAISE EXCEPTION 'refusing negative verdict without a deterministic error signature (got %)', coalesce(p_detail, '<null>');
    END IF;

    v_rank := CASE p_evidence WHEN 'runtime' THEN 4 WHEN 'probe' THEN 3 WHEN 'remote' THEN 2 ELSE 1 END;

    INSERT INTO public.model_capability_probes
        (provider, model_id, capability, state, evidence, detail, checked_at)
    VALUES (p_provider, p_model_id, p_capability, p_state, p_evidence, p_detail, now())
    ON CONFLICT (provider, model_id, capability, evidence)
    DO UPDATE SET state = excluded.state,
                  detail = excluded.detail,
                  checked_at = now()
    WHERE public.model_capability_probes.rank >= excluded.rank;

    RETURN jsonb_build_object('status', 'recorded', 'rank', v_rank);
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Deterministic resolution (D-12)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolve_capability(
    p_provider   TEXT,
    p_model_id   TEXT,
    p_capability TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor   TEXT := public.r1_actor();
    v_disabled BOOLEAN := false;
    v_row     RECORD;
    v_state   TEXT := 'unknown';
    v_layer   TEXT := NULL;
    v_checked TIMESTAMPTZ := NULL;
BEGIN
    -- readable by any signed-in caller: capability metadata is not secret and
    -- the agent panel needs it to grey out unusable options.
    IF v_actor NOT IN ('authenticated', 'service_role', 'server') THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;

    -- layer 1: admin disable-only (absolute, cannot be overridden)
    SELECT (p_capability = ANY(disabled_capabilities)) INTO v_disabled
      FROM public.ai_provider_configs
     WHERE provider = p_provider AND model_id = p_model_id
     LIMIT 1;

    IF coalesce(v_disabled, false) THEN
        RETURN jsonb_build_object(
            'state', 'unsupported', 'layer', 'admin_disable',
            'checked_at', NULL, 'age_hours', NULL,
            'narrowing_only', true);
    END IF;

    -- layers 2-5: ranked evidence with TTL eligibility ---------------------
    --   runtime negative 168h   runtime positive 24h
    --   probe positive     6h   probe negative  72h
    --   remote             24h  curated         never
    SELECT * INTO v_row
      FROM public.model_capability_probes p
     WHERE p.provider = p_provider
       AND p.model_id = p_model_id
       AND p.capability = p_capability
       AND (
            p.evidence = 'curated'
         OR p.checked_at + CASE
                WHEN p.evidence = 'runtime' AND p.state = 'unsupported' THEN interval '168 hours'
                WHEN p.evidence = 'runtime' THEN interval '24 hours'
                WHEN p.evidence = 'probe'   AND p.state = 'supported'   THEN interval '6 hours'
                WHEN p.evidence = 'probe'   THEN interval '72 hours'
                WHEN p.evidence = 'remote'  THEN interval '24 hours'
                ELSE interval '0 hours'
            END > now()
       )
     ORDER BY p.rank DESC, p.checked_at DESC
     LIMIT 1;

    IF FOUND THEN
        -- stale positives are ineligible above and can never win here; a row
        -- that explicitly records 'unknown' simply reports unknown.
        v_state := v_row.state;
        v_layer := v_row.evidence;
        v_checked := v_row.checked_at;
    END IF;

    RETURN jsonb_build_object(
        'state', v_state,
        'layer', v_layer,
        'checked_at', v_checked,
        'age_hours', CASE WHEN v_checked IS NULL THEN NULL
                          ELSE round(extract(epoch FROM (now() - v_checked)) / 3600.0, 1) END,
        'narrowing_only', false);
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Grants
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.record_capability_evidence(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_capability_evidence(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT)
    TO service_role;

REVOKE ALL ON FUNCTION public.resolve_capability(TEXT, TEXT, TEXT)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resolve_capability(TEXT, TEXT, TEXT)
    TO authenticated, service_role;

-- curated baseline evidence: registered once so resolution has a floor even
-- before any probe runs (rank 1, never expires).
INSERT INTO public.model_capability_probes
    (provider, model_id, capability, state, evidence, detail)
VALUES
    ('gemini', 'gemini-embedding-001', 'embeddings', 'supported', 'curated', 'documented embedding model'),
    ('openai', 'text-embedding-3-small', 'embeddings', 'supported', 'curated', 'documented embedding model')
ON CONFLICT (provider, model_id, capability, evidence) DO NOTHING;

NOTIFY pgrst, 'reload schema';
