-- ============================================================================
-- GEMINI AI CONNECTION — migrate BYO keys from OpenRouter to Google Gemini
--
-- The AI provider moves from OpenRouter (keys sk-or-v1-...) to Google Gemini
-- (Gemini API keys). The user_ai_keys table column is renamed from api_key
-- to gemini_api_key and new SECURITY DEFINER RPCs are introduced:
--   has_my_gemini_key(), save_my_gemini_key(TEXT), get_my_gemini_key(),
--   read_my_gemini_key(), clear_my_gemini_key().
-- Old RPCs (has_my_ai_key etc.) are kept as thin wrappers for zero-downtime
-- transition and will be removed in the follow-up migration.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Rename column api_key -> gemini_api_key (idempotent)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_ai_keys' AND column_name = 'api_key'
  ) THEN
    ALTER TABLE public.user_ai_keys RENAME COLUMN api_key TO gemini_api_key;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_ai_keys' AND column_name = 'gemini_api_key'
  ) THEN
    ALTER TABLE public.user_ai_keys ADD COLUMN gemini_api_key TEXT NOT NULL CHECK (char_length(gemini_api_key) BETWEEN 15 AND 200);
  END IF;
END $$;

ALTER TABLE public.user_ai_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_ai_keys FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. New Gemini RPCs — SECURITY DEFINER, owner always derived from auth.uid()
-- ---------------------------------------------------------------------------

-- Presence check
CREATE OR REPLACE FUNCTION public.has_my_gemini_key()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.user_ai_keys WHERE user_id = auth.uid()
    );
$$;

-- Save (or replace) the caller's own Gemini key. Generic validation only:
-- length 15-200, non-empty. No prefix enforcement (Google keys are typically
-- AIza... but we must not reject valid keys that don't match a hard-coded prefix).
CREATE OR REPLACE FUNCTION public.save_my_gemini_key(p_gemini_api_key TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user UUID := auth.uid();
    v_key TEXT := btrim(p_gemini_api_key);
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;
    IF v_key IS NULL
       OR char_length(v_key) < 15
       OR char_length(v_key) > 200 THEN
        RAISE EXCEPTION 'Invalid API key format' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.user_ai_keys (user_id, gemini_api_key)
    VALUES (v_user, v_key)
    ON CONFLICT (user_id) DO UPDATE
        SET gemini_api_key = EXCLUDED.gemini_api_key, updated_at = now();

    RETURN TRUE;
END;
$$;

-- Server-only read of the caller's own Gemini key
CREATE OR REPLACE FUNCTION public.get_my_gemini_key()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT gemini_api_key FROM public.user_ai_keys WHERE user_id = auth.uid();
$$;

-- Alias for read_my_gemini_key (spec requirement)
CREATE OR REPLACE FUNCTION public.read_my_gemini_key()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT gemini_api_key FROM public.user_ai_keys WHERE user_id = auth.uid();
$$;

-- Disconnect: remove the caller's own key
CREATE OR REPLACE FUNCTION public.clear_my_gemini_key()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    DELETE FROM public.user_ai_keys WHERE user_id = auth.uid();
    SELECT TRUE;
$$;

-- ---------------------------------------------------------------------------
-- 3. Grants — EXECUTE only for authenticated users
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.has_my_gemini_key() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_my_gemini_key() TO authenticated;

REVOKE ALL ON FUNCTION public.save_my_gemini_key(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_my_gemini_key(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_gemini_key() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_gemini_key() TO authenticated;

REVOKE ALL ON FUNCTION public.read_my_gemini_key() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_my_gemini_key() TO authenticated;

REVOKE ALL ON FUNCTION public.clear_my_gemini_key() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_my_gemini_key() TO authenticated;

-- Close anonymous invocation surface for legacy functions (they remain as wrappers until next migration)
REVOKE ALL ON FUNCTION public.has_my_ai_key() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_my_ai_key() TO authenticated;
REVOKE ALL ON FUNCTION public.save_my_ai_key(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_my_ai_key(TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.get_my_ai_key() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_ai_key() TO authenticated;
REVOKE ALL ON FUNCTION public.clear_my_ai_key() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_my_ai_key() TO authenticated;

COMMIT;
