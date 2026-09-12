-- ============================================================================
-- FAAT Agent — per-user OpenCode Zen credential storage
--
-- Mirrors the Gemini BYO key pattern (user_ai_keys) but for FAAT:
--   - table user_faat_keys: RLS + REVOKE, only SECURITY DEFINER RPCs
--   - RPCs: has_my_faat_key, save_my_faat_key, get_my_faat_key, clear_my_faat_key
--   - key is per-user, isolated, never in URLs/logs, masked in responses
--   - uses same auth.uid() ownership, no client-supplied user_id
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.user_faat_keys (
    user_id    UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    api_key    TEXT NOT NULL CHECK (char_length(api_key) BETWEEN 15 AND 500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.user_faat_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_faat_keys FROM PUBLIC, anon, authenticated;

-- has_my_faat_key
CREATE OR REPLACE FUNCTION public.has_my_faat_key()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (SELECT 1 FROM public.user_faat_keys WHERE user_id = auth.uid());
$$;

-- save_my_faat_key
CREATE OR REPLACE FUNCTION public.save_my_faat_key(p_api_key TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_user UUID := auth.uid();
BEGIN
    IF v_user IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
    IF p_api_key IS NULL OR char_length(trim(p_api_key)) < 15 OR char_length(trim(p_api_key)) > 500 THEN
        RAISE EXCEPTION 'Invalid API key format' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.user_faat_keys (user_id, api_key)
    VALUES (v_user, trim(p_api_key))
    ON CONFLICT (user_id) DO UPDATE SET api_key = EXCLUDED.api_key, updated_at = now();
    RETURN TRUE;
END;
$$;

-- get_my_faat_key (server-only)
CREATE OR REPLACE FUNCTION public.get_my_faat_key()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT api_key FROM public.user_faat_keys WHERE user_id = auth.uid();
$$;

-- clear_my_faat_key
CREATE OR REPLACE FUNCTION public.clear_my_faat_key()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    DELETE FROM public.user_faat_keys WHERE user_id = auth.uid();
    SELECT TRUE;
$$;

REVOKE ALL ON FUNCTION public.has_my_faat_key() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_my_faat_key() TO authenticated;
REVOKE ALL ON FUNCTION public.save_my_faat_key(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_my_faat_key(TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.get_my_faat_key() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_faat_key() TO authenticated;
REVOKE ALL ON FUNCTION public.clear_my_faat_key() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.clear_my_faat_key() TO authenticated;

-- Also revoke anon explicitly for defense in depth
REVOKE ALL ON FUNCTION public.has_my_faat_key() FROM anon;
REVOKE ALL ON FUNCTION public.save_my_faat_key(TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.get_my_faat_key() FROM anon;
REVOKE ALL ON FUNCTION public.clear_my_faat_key() FROM anon;

NOTIFY pgrst, 'reload schema';

COMMIT;
