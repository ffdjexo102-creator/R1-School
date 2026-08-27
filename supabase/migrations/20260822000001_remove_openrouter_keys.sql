-- ============================================================================
-- REMOVE OPENROUTER LEGACY — deprecate old api_key RPCs after Gemini migration
--
-- After the Gemini migration (20260822000000) the new canonical key storage
-- is user_ai_keys.gemini_api_key via save_my_gemini_key / get_my_gemini_key /
-- read_my_gemini_key / has_my_gemini_key / clear_my_gemini_key.
--
-- This migration keeps the legacy RPCs as thin wrappers that delegate to the
-- Gemini implementation so rolling deployments do not break, but marks them as
-- deprecated. A future cleanup may DROP them entirely once all application
-- code has been verified to use the Gemini RPCs.
--
-- No client ever accesses user_ai_keys directly (RLS + REVOKE ALL).
-- ============================================================================

BEGIN;

-- Re-create legacy RPCs as wrappers around the Gemini column/functions.
-- They accept the same signature but internally store/read gemini_api_key.
-- This preserves compatibility for any cached server code still calling the
-- old names during a rolling deploy, while the new code uses the Gemini names.

CREATE OR REPLACE FUNCTION public.save_my_ai_key(p_api_key TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN public.save_my_gemini_key(p_api_key);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_ai_key()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.get_my_gemini_key();
$$;

CREATE OR REPLACE FUNCTION public.has_my_ai_key()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.has_my_gemini_key();
$$;

CREATE OR REPLACE FUNCTION public.clear_my_ai_key()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.clear_my_gemini_key();
$$;

REVOKE ALL ON FUNCTION public.save_my_ai_key(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_my_ai_key(TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.get_my_ai_key() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_ai_key() TO authenticated;
REVOKE ALL ON FUNCTION public.has_my_ai_key() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_my_ai_key() TO authenticated;
REVOKE ALL ON FUNCTION public.clear_my_ai_key() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_my_ai_key() TO authenticated;

COMMIT;
