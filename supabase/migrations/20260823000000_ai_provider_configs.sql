-- ============================================================================
-- AI PROVIDER CONFIGS — Admin-only centralized provider/model registry
--
-- Admins configure system-wide AI providers (openai, openrouter, nvidia, gemini)
-- via the Admin Control Panel. Configurations are NOT per-student — they belong
-- to R1 University administration. Students never see or touch this table.
--
-- Security:
--   - Table is RLS-enabled, REVOKE ALL from PUBLIC/anon/authenticated.
--   - Row Level Security policies enforce public.is_admin() for all operations.
--   - API routes also enforce requireAdmin() server-side (defense in depth).
--   - api_key is stored server-side only, never returned in plaintext to clients
--     (API masks it as ••••••••, only has_api_key boolean is exposed).
--   - No exposure via student profiles, settings, or dashboards.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Table — ai_provider_configs
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_provider_configs (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider    TEXT NOT NULL CHECK (provider IN ('openai', 'openrouter', 'nvidia', 'gemini')),
    name        TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
    model_id    TEXT NOT NULL CHECK (char_length(model_id) BETWEEN 1 AND 200),
    base_url    TEXT NOT NULL CHECK (base_url ~ '^https?://[^[:space:]]+$'),
    api_key     TEXT,
    enabled     BOOLEAN NOT NULL DEFAULT true,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by  UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

-- Helpful indexes — provider / enabled filtering in admin UI
CREATE INDEX IF NOT EXISTS ai_provider_configs_provider_idx
    ON public.ai_provider_configs (provider);

CREATE INDEX IF NOT EXISTS ai_provider_configs_enabled_idx
    ON public.ai_provider_configs (enabled);

CREATE INDEX IF NOT EXISTS ai_provider_configs_created_at_idx
    ON public.ai_provider_configs (created_at DESC);

-- updated_at trigger (reuses existing fn_update_timestamp)
DROP TRIGGER IF EXISTS trg_ai_provider_configs_updated_at ON public.ai_provider_configs;
CREATE TRIGGER trg_ai_provider_configs_updated_at
    BEFORE UPDATE ON public.ai_provider_configs
    FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

-- ---------------------------------------------------------------------------
-- 2. RLS — admin-only
-- ---------------------------------------------------------------------------
ALTER TABLE public.ai_provider_configs ENABLE ROW LEVEL SECURITY;

-- Full revoke from client roles — access only via RLS policies below
REVOKE ALL ON public.ai_provider_configs FROM PUBLIC, anon, authenticated;

-- Admin-only policies (all operations require is_admin())
DROP POLICY IF EXISTS "ai_provider_configs_select_admin" ON public.ai_provider_configs;
CREATE POLICY "ai_provider_configs_select_admin"
    ON public.ai_provider_configs
    FOR SELECT
    TO authenticated
    USING (public.is_admin());

DROP POLICY IF EXISTS "ai_provider_configs_insert_admin" ON public.ai_provider_configs;
CREATE POLICY "ai_provider_configs_insert_admin"
    ON public.ai_provider_configs
    FOR INSERT
    TO authenticated
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "ai_provider_configs_update_admin" ON public.ai_provider_configs;
CREATE POLICY "ai_provider_configs_update_admin"
    ON public.ai_provider_configs
    FOR UPDATE
    TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "ai_provider_configs_delete_admin" ON public.ai_provider_configs;
CREATE POLICY "ai_provider_configs_delete_admin"
    ON public.ai_provider_configs
    FOR DELETE
    TO authenticated
    USING (public.is_admin());

-- Grant minimal privileges to authenticated so RLS policies can be evaluated.
-- RLS still enforces is_admin(); non-admins get zero rows / denied writes.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_provider_configs TO authenticated;

-- PostgREST schema cache reload (mirrors other migrations)
NOTIFY pgrst, 'reload schema';

COMMIT;
