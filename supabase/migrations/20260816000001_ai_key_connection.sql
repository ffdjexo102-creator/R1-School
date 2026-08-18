-- ============================================================================
-- NVIDIA AI CONNECTION — server-side per-user BYO API key storage
--
-- Purpose: the AI Tutor onboarding ("Connect your AI") lets a student connect
-- their OWN NVIDIA API key. The key must never live in localStorage /
-- sessionStorage / URLs / logs / client bundles. It is therefore stored
-- server-side, scoped to the authenticated session:
--
--   - table user_ai_keys: RLS enabled, NO policies, and table privileges are
--     fully revoked from anon/authenticated — PostgREST can never touch it.
--   - access happens ONLY through SECURITY DEFINER RPCs that derive the owner
--     from auth.uid() (never from a client-supplied user_id).
--   - keys are stored at rest in the database (server-side only). At-rest
--     encryption was considered but rejected to avoid a required server-side
--     encryption secret; the key is a user-supplied BYO credential scoped to
--     their own account, and every other client surface is closed.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. user_ai_keys table — one key per user
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_ai_keys (
    user_id    UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    api_key    TEXT NOT NULL CHECK (char_length(api_key) BETWEEN 15 AND 200),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.user_ai_keys ENABLE ROW LEVEL SECURITY;

-- Lock the table down from the client: no direct SELECT/INSERT/UPDATE/DELETE
-- (Supabase default privileges would otherwise grant these to anon/authenticated).
REVOKE ALL ON public.user_ai_keys FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. RPCs — SECURITY DEFINER, owner always derived from auth.uid()
-- ---------------------------------------------------------------------------

-- Presence check (used by the middleware gate and the connect UI).
CREATE OR REPLACE FUNCTION public.has_my_ai_key()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.user_ai_keys WHERE user_id = auth.uid()
    );
$$;

-- Save (or replace) the caller's own key. Format-validated before storing;
-- failures are generic, never key material.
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
       OR p_api_key NOT LIKE 'nvapi-%' THEN
        RAISE EXCEPTION 'Invalid API key format' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.user_ai_keys (user_id, api_key)
    VALUES (v_user, p_api_key)
    ON CONFLICT (user_id) DO UPDATE
        SET api_key = EXCLUDED.api_key, updated_at = now();

    RETURN TRUE;
END;
$$;

-- Server-only read of the caller's own key (used by the chat / lessons routes;
-- the value never leaves the server).
CREATE OR REPLACE FUNCTION public.get_my_ai_key()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT api_key FROM public.user_ai_keys WHERE user_id = auth.uid();
$$;

-- Disconnect: remove the caller's own key.
CREATE OR REPLACE FUNCTION public.clear_my_ai_key()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    DELETE FROM public.user_ai_keys WHERE user_id = auth.uid();
    SELECT TRUE;
$$;

-- ---------------------------------------------------------------------------
-- 3. Grants — EXECUTE only for authenticated users, nothing for anon/PUBLIC
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.has_my_ai_key() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_my_ai_key() TO authenticated;

REVOKE ALL ON FUNCTION public.save_my_ai_key(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_my_ai_key(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_ai_key() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_ai_key() TO authenticated;

REVOKE ALL ON FUNCTION public.clear_my_ai_key() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.clear_my_ai_key() TO authenticated;

COMMIT;
