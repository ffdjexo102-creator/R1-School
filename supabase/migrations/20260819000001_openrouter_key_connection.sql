-- ============================================================================
-- OPENROUTER AI CONNECTION — switch BYO keys from NVIDIA to OpenRouter
--
-- The AI provider moved from NVIDIA NIM (keys start with "nvapi-") to
-- OpenRouter (keys start with "sk-or-v1-"). The save_my_ai_key RPC's format
-- check must accept the OpenRouter format, otherwise the connect flow rejects
-- every valid key with "Invalid API key format" (22023) at the database level.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.save_my_ai_key(p_api_key TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user UUID := auth.uid();
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;
    IF p_api_key IS NULL
       OR char_length(p_api_key) < 15
       OR char_length(p_api_key) > 200
       OR p_api_key NOT LIKE 'sk-or-v1-%' THEN
        RAISE EXCEPTION 'Invalid API key format' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.user_ai_keys (user_id, api_key)
    VALUES (v_user, p_api_key)
    ON CONFLICT (user_id) DO UPDATE
        SET api_key = EXCLUDED.api_key, updated_at = now();

    RETURN TRUE;
END;
$$;

-- Grant hardening: these SECURITY DEFINER RPCs must be callable by the
-- authenticated role only. Environments bootstrapped before this migration
-- (e.g. from supabase/setup/full-setup.sql) may have left EXECUTE on PUBLIC /
-- anon — close that now. The functions themselves still guard on auth.uid(),
-- but defense-in-depth requires no anonymous invocation surface at all.
REVOKE ALL ON FUNCTION public.save_my_ai_key(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_my_ai_key(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.has_my_ai_key() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_my_ai_key() TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_ai_key() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_ai_key() TO authenticated;

REVOKE ALL ON FUNCTION public.clear_my_ai_key() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_my_ai_key() TO authenticated;

COMMIT;