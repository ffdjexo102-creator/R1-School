-- ============================================================================
-- R1 SCHOOL — FIX list_users_with_roles() RETURN STRUCTURE MISMATCH
-- Migration 000016 (repair): after the Phase-1 redeploy (000015), the live
-- database rejects list_users_with_roles() with
--   "structure of query does not match function result type"
--
-- PostgREST proves get_my_roles() works with the SAME roles subquery
-- (OUT user_role_enum[]), so roles/user_roles are structurally sound. The
-- error persisted through ::TEXT casts, so the live profiles.id is not a
-- plain UUID column: every SELECT column is cast explicitly and the inner
-- join compares on TEXT (uuid = text would otherwise not even plan).
--
-- FIX: recreate ONLY list_users_with_roles() with EXPLICIT casts on ALL
-- four SELECT columns and TEXT-based join equality, so the result matches
-- the RETURNS TABLE contract literally regardless of live column types
-- (text → uuid is an explicit cast; a cast to text exists for every type).
-- The API contract, the admin authorization gate (is_admin()), SECURITY
-- DEFINER, safe search_path, deny-by-default grants and RLS are preserved
-- exactly. Idempotent — safe to re-run. No other RPC is touched.
-- ============================================================================

DROP FUNCTION IF EXISTS public.list_users_with_roles();
CREATE FUNCTION public.list_users_with_roles()
RETURNS TABLE (
    user_id      UUID,
    display_name TEXT,
    email        TEXT,
    roles        user_role_enum[]
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT public.is_admin() THEN
        RETURN; -- non-admins receive an empty set (no information leak)
    END IF;

    RETURN QUERY
    SELECT
        p.id::UUID,
        p.display_name::TEXT,
        COALESCE(p.email::TEXT, '')::TEXT,
        ARRAY(
            SELECT r.name
            FROM public.user_roles ur
            JOIN public.roles r ON ur.role_id = r.id
            WHERE ur.user_id::TEXT = p.id::TEXT
            ORDER BY r.name
        )::user_role_enum[]
    FROM public.profiles p
    ORDER BY p.display_name;
END;
$$;

-- Deny-by-default: no PUBLIC execute, authenticated only (unchanged policy)
REVOKE ALL ON FUNCTION public.list_users_with_roles() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_users_with_roles() TO authenticated;