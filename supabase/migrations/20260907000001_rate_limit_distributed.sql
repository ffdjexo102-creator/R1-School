-- ============================================================================
-- Distributed rate limiting — Supabase-backed shared bucket store
-- Replaces single-process in-memory Map (P1-01).
-- Atomic per-key sliding window via row-level lock, TTL via query filter.
-- ============================================================================

BEGIN;

-- Table: one row per rate-limit key (namespace:identity)
CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
  key TEXT PRIMARY KEY,
  hits TIMESTAMPTZ[] NOT NULL DEFAULT '{}'::timestamptz[],
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- No RLS needed — only SECURITY DEFINER RPC touches this table.
ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;

-- Deny direct access; RPC is the only entry point.
DROP POLICY IF EXISTS "rate_limit_buckets_no_direct" ON public.rate_limit_buckets;
CREATE POLICY "rate_limit_buckets_no_direct" ON public.rate_limit_buckets
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- Index on updated_at for cleanup
CREATE INDEX IF NOT EXISTS idx_rate_limit_buckets_updated_at ON public.rate_limit_buckets (updated_at);

-- Cleanup helper: remove buckets idle > 10 minutes (called ad-hoc, not scheduled)
CREATE OR REPLACE FUNCTION public.cleanup_rate_limit_buckets()
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count INT;
BEGIN
  DELETE FROM public.rate_limit_buckets
  WHERE updated_at < now() - interval '10 minutes';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_rate_limit_buckets() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cleanup_rate_limit_buckets() TO authenticated, service_role;

-- Main RPC: atomic sliding-window check
-- p_key: "namespace:identity" (e.g. "ai-chat:uuid" or "ai-chat:1.2.3.4")
-- p_limit: max requests per window
-- p_window_ms: window length in milliseconds
-- Returns: allowed BOOLEAN, retry_after INT (seconds, 0 if allowed)
CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_key TEXT,
  p_limit INT,
  p_window_ms INT
)
RETURNS TABLE(allowed BOOLEAN, retry_after INT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_window INTERVAL;
  v_hits TIMESTAMPTZ[];
  v_filtered TIMESTAMPTZ[];
  v_count INT;
  v_oldest TIMESTAMPTZ;
  v_retry INT := 0;
BEGIN
  IF p_key IS NULL OR char_length(p_key) = 0 THEN
    RAISE EXCEPTION 'p_key required' USING ERRCODE = '22023';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 1000 THEN
    RAISE EXCEPTION 'p_limit out of range' USING ERRCODE = '22023';
  END IF;
  IF p_window_ms IS NULL OR p_window_ms < 1000 OR p_window_ms > 86400000 THEN
    RAISE EXCEPTION 'p_window_ms out of range' USING ERRCODE = '22023';
  END IF;

  v_window := (p_window_ms || ' milliseconds')::interval;

  -- Lock the row for this key to serialize concurrent requests for same identity
  SELECT hits INTO v_hits FROM public.rate_limit_buckets WHERE key = p_key FOR UPDATE;
  IF NOT FOUND THEN
    v_hits := '{}'::timestamptz[];
  END IF;

  -- Keep only hits inside the sliding window
  SELECT array_agg(h) INTO v_filtered
  FROM unnest(v_hits) AS h
  WHERE h > v_now - v_window;

  IF v_filtered IS NULL THEN
    v_filtered := '{}'::timestamptz[];
  END IF;

  v_count := array_length(v_filtered, 1);
  IF v_count IS NULL THEN v_count := 0; END IF;

  IF v_count < p_limit THEN
    v_filtered := array_append(v_filtered, v_now);
    INSERT INTO public.rate_limit_buckets(key, hits, updated_at)
    VALUES (p_key, v_filtered, v_now)
    ON CONFLICT (key) DO UPDATE SET hits = EXCLUDED.hits, updated_at = EXCLUDED.updated_at;
    RETURN QUERY SELECT true, 0;
  ELSE
    -- At limit — persist the filtered (pruned) hits so old entries don't linger
    INSERT INTO public.rate_limit_buckets(key, hits, updated_at)
    VALUES (p_key, v_filtered, v_now)
    ON CONFLICT (key) DO UPDATE SET hits = EXCLUDED.hits, updated_at = EXCLUDED.updated_at;
    -- retry_after = ceil((oldest + window - now) in seconds)
    SELECT min(h) INTO v_oldest FROM unnest(v_filtered) AS h;
    IF v_oldest IS NOT NULL THEN
      v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_oldest + v_window - v_now)))::int);
    ELSE
      v_retry := CEIL(p_window_ms / 1000.0)::int;
    END IF;
    RETURN QUERY SELECT false, v_retry;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.check_rate_limit(TEXT, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(TEXT, INT, INT) TO anon, authenticated, service_role;

COMMENT ON TABLE public.rate_limit_buckets IS 'Distributed rate-limit buckets — one row per namespace:identity, hits is sliding window timestamps.';
COMMENT ON FUNCTION public.check_rate_limit(TEXT, INT, INT) IS 'Atomic sliding-window rate limit check — use for all API rate limits. Returns allowed + retry_after seconds.';

COMMIT;
