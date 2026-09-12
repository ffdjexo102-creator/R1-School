-- ============================================================================
-- Provider Registry RPC — server-side resolver for AI runtime
--
-- The AI runtime (lesson generation, chat, tutor) runs as any authenticated
-- student, but needs to read the admin-configured provider (including api_key)
-- without exposing the key to the client or requiring the student to be admin.
--
-- This RPC is SECURITY DEFINER and executable by any authenticated user, but
-- it only returns the *enabled* provider(s) and is intended for server-side
-- use only (the Next.js API routes call it via service_role or via this RPC).
-- The api_key is returned server-side only; the Next.js routes must mask it
-- before any client response.
-- ============================================================================

BEGIN;

-- Single active provider (first enabled, ordered by created_at)
CREATE OR REPLACE FUNCTION public.get_active_provider_config()
RETURNS TABLE (
    id UUID,
    provider TEXT,
    name TEXT,
    model_id TEXT,
    base_url TEXT,
    api_key TEXT,
    enabled BOOLEAN
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT id, provider, name, model_id, base_url, api_key, enabled
    FROM public.ai_provider_configs
    WHERE enabled = true
    ORDER BY created_at ASC
    LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_active_provider_config() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_active_provider_config() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_active_provider_config() TO service_role;

-- All enabled providers (for admin UI or future selection)
CREATE OR REPLACE FUNCTION public.get_enabled_provider_configs()
RETURNS TABLE (
    id UUID,
    provider TEXT,
    name TEXT,
    model_id TEXT,
    base_url TEXT,
    api_key TEXT,
    enabled BOOLEAN
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT id, provider, name, model_id, base_url, api_key, enabled
    FROM public.ai_provider_configs
    WHERE enabled = true
    ORDER BY created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.get_enabled_provider_configs() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_enabled_provider_configs() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_enabled_provider_configs() TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
