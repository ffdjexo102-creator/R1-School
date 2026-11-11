-- ============================================================================
-- 20261110000001 — Welcome profile self-scoped read RPC
--
-- Why this migration exists
-- -------------------------
-- public.profiles intentionally has NO table-level SELECT for anon/authenticated
-- (20260815000004). Only a safe column whitelist is readable, and the welcome
-- columns are deliberately excluded (20260902000001 / 20260902000002).
--
-- The welcome API used a service-role client to read those private columns.
-- When SUPABASE_SERVICE_ROLE_KEY is absent, createServiceSupabaseClient()
-- silently falls back to the cookie-authenticated client. The resulting query
-- then runs as `authenticated`, selects revoked columns, and PostgreSQL answers
--   42501 permission denied for table profiles
-- even though the caller is legitimately reading their OWN row.
--
-- Granting table-level SELECT to authenticated would NOT be a safe fix: the
-- existing RLS policy is `FOR SELECT TO authenticated USING (TRUE)`, so the
-- grant would expose every learner's welcome/assessment data to every other
-- authenticated user. The correct least-privilege path is a self-scoped,
-- SECURITY DEFINER function: the owner is always auth.uid(), never a
-- client-supplied id, and only this fixed column set is reachable.
--
-- Why there is deliberately NO equivalent write RPC
-- -------------------------------------------------
-- 20260815000003 (ME-11) revoked UPDATE on r1_onboarded / r1_onboarded_at and
-- the integrity columns from anon/authenticated so a learner cannot mark the
-- mandatory Welcome gate complete with a direct PostgREST UPDATE. A write RPC
-- granted to authenticated would re-open that bypass: a single call could set
-- r1_onboarded = TRUE with a forged assessment, because the database cannot
-- tell a genuine server-computed assessment from a crafted one. Completion
-- therefore stays on the server-only service-role client
-- (POST /api/r1/welcome/complete, fail-closed when the key is absent).
--
-- RLS stays enabled. The column whitelist stays unchanged. EXECUTE is granted
-- to authenticated only — never PUBLIC, never anon.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- Read: the caller's own welcome snapshot
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_welcome_profile()
RETURNS TABLE (
    first_name               TEXT,
    last_name                TEXT,
    education_level          TEXT,
    education_specialization TEXT,
    academic_year            TEXT,
    welcome_assessment       JSONB,
    display_name             TEXT,
    r1_onboarded             BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT
        p.first_name,
        p.last_name,
        p.education_level,
        p.education_specialization,
        p.academic_year,
        p.welcome_assessment,
        p.display_name,
        p.r1_onboarded
    FROM public.profiles AS p
    WHERE p.id = auth.uid()
    LIMIT 1;
$$;

-- ---------------------------------------------------------------------------
-- Grants: EXECUTE only for authenticated; nothing for PUBLIC or anon
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.get_my_welcome_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_welcome_profile() TO authenticated;

-- The service-role client is the server-only rolling-deploy fallback used
-- while this migration rolls out. It must have exactly the two privileges that
-- fallback uses. No client role is affected; anon/authenticated grants are
-- untouched (and table-level SELECT stays denied below).
GRANT SELECT, UPDATE ON TABLE public.profiles TO service_role;

-- Defence in depth: table-level SELECT stays denied to client roles. The
-- column-level grants from 20260815000004 are untouched; this read RPC is the
-- only client-reachable path to the private welcome columns, and completion
-- writes remain server-only (service_role) by design.
REVOKE SELECT ON TABLE public.profiles FROM anon, authenticated;

-- Make the new function visible to PostgREST immediately.
NOTIFY pgrst, 'reload schema';

COMMIT;
