-- ============================================================================
-- R1 SCHOOL — RBAC PHASE 1 REPAIR / REDEPLOY
-- Migration 000015 (repair): realigns the live database RBAC functions with
-- the canonical definitions in 20260809000005_create_rbac_phase1.sql.
--
-- WHY: the live DB still runs OLD copies of the RBAC RPCs (assigned before
-- the Phase-1 migration; PUBLIC EXECUTE was never revoked). The old
-- list_users_with_roles() body only fails when an authenticated ADMIN
-- executes it (anonymous callers exit at the is_admin() gate) — which is why
-- /admin/users showed "Failed to load users." while everything else worked.
--
-- WHAT THIS DOES (idempotent, safe to re-run):
--   1. Re-seeds the three Phase-1 roles (ON CONFLICT DO NOTHING)
--   2. Backfills a default 'student' role for any profile still without one
--   3. DROP IF EXISTS + recreates the five RPCs with the repo bodies
--      (DROP-then-CREATE heals even a drifted function signature)
--   4. CREATE OR REPLACE for is_admin()/is_teacher() — NOT dropped because
--      existing RLS policies reference them
--   5. Re-applies deny-by-default: REVOKE public, GRANT only authenticated
-- NO RLS policies are touched. No new privileges are granted.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. SEED ROLES (idempotent)
-- ----------------------------------------------------------------------------
INSERT INTO public.roles (name, description) VALUES
    ('student', 'Default registered user — learns lessons, uses the AI Tutor, takes part in the community.'),
    ('teacher', 'Teacher account — Phase 2 will add verification and teaching tools.'),
    ('admin',    'Administrator — manages platform roles and user access (Phase 1).')
ON CONFLICT (name) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. BACKFILL: every profile WITHOUT any role gets 'student'
-- ----------------------------------------------------------------------------
INSERT INTO public.user_roles (user_id, role_id)
SELECT p.id, r.id
FROM public.profiles p
CROSS JOIN public.roles r
WHERE r.name = 'student'
  AND NOT EXISTS (
      SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p.id
  )
ON CONFLICT DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. REDEPLOY PRIVILEGED RPCs (admin-gated, SECURITY DEFINER, atomic)
-- ----------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.assign_user_role(UUID, user_role_enum);
CREATE FUNCTION public.assign_user_role(
    p_target_user_id UUID,
    p_role_name user_role_enum
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Insufficient permissions: admin required'
            USING ERRCODE = '42501';
    END IF;

    -- Reserved roles can never be granted through this function.
    IF p_role_name IN ('super_admin', 'parent') THEN
        RETURN FALSE;
    END IF;

    -- No self-promotion: a user cannot grant themselves the admin role.
    IF p_role_name = 'admin' AND p_target_user_id = auth.uid() THEN
        RETURN FALSE;
    END IF;

    -- Target must be a real profile.
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id) THEN
        RETURN FALSE;
    END IF;

    INSERT INTO public.user_roles (user_id, role_id)
    SELECT p_target_user_id, r.id
    FROM public.roles r
    WHERE r.name = p_role_name
    ON CONFLICT DO NOTHING;

    RETURN TRUE;
END;
$$;

DROP FUNCTION IF EXISTS public.remove_user_role(UUID, user_role_enum);
CREATE FUNCTION public.remove_user_role(
    p_target_user_id UUID,
    p_role_name user_role_enum
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_admin_count INT;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Insufficient permissions: admin required'
            USING ERRCODE = '42501';
    END IF;

    IF p_role_name IN ('super_admin', 'parent') THEN
        RETURN FALSE;
    END IF;

    IF p_target_user_id = auth.uid() THEN
        RETURN FALSE;
    END IF;

    IF p_role_name = 'admin' THEN
        SELECT COUNT(*) INTO v_admin_count
        FROM public.user_roles ur
        JOIN public.roles r ON ur.role_id = r.id
        WHERE r.name = 'admin' AND ur.user_id <> p_target_user_id;
        IF v_admin_count = 0 THEN
            RETURN FALSE; -- would remove the last admin → lockout
        END IF;
    END IF;

    DELETE FROM public.user_roles ur
    USING public.roles r
    WHERE ur.role_id = r.id
      AND ur.user_id = p_target_user_id
      AND r.name = p_role_name;

    RETURN TRUE;
END;
$$;

DROP FUNCTION IF EXISTS public.bootstrap_first_admin(UUID);
CREATE FUNCTION public.bootstrap_first_admin(p_target_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.user_roles ur
        JOIN public.roles r ON ur.role_id = r.id
        WHERE r.name IN ('admin', 'super_admin')
    ) THEN
        RETURN FALSE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id) THEN
        RETURN FALSE;
    END IF;

    INSERT INTO public.user_roles (user_id, role_id)
    SELECT p_target_user_id, r.id
    FROM public.roles r
    WHERE r.name = 'admin'
    ON CONFLICT DO NOTHING;

    RETURN TRUE;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. REDEPLOY READ-ONLY RPCs (SECURITY DEFINER, trusted role source)
-- ----------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.get_my_roles();
CREATE FUNCTION public.get_my_roles()
RETURNS user_role_enum[]
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN ARRAY(
        SELECT r.name
        FROM public.user_roles ur
        JOIN public.roles r ON ur.role_id = r.id
        WHERE ur.user_id = auth.uid()
        ORDER BY r.name
    );
END;
$$;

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
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        p.id,
        p.display_name,
        COALESCE(p.email, ''),
        ARRAY(
            SELECT r.name
            FROM public.user_roles ur
            JOIN public.roles r ON ur.role_id = r.id
            WHERE ur.user_id = p.id
            ORDER BY r.name
        )
    FROM public.profiles p
    ORDER BY p.display_name;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. RE-ALIGN is_admin() / is_teacher() WITH THE CANONICAL BODIES
--    (CREATE OR REPLACE only — RLS policies depend on these functions)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.user_roles ur
        JOIN public.roles r ON ur.role_id = r.id
        WHERE ur.user_id = auth.uid() AND r.name IN ('admin', 'super_admin')
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_teacher()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.user_roles ur
        JOIN public.roles r ON ur.role_id = r.id
        WHERE ur.user_id = auth.uid() AND r.name IN ('teacher', 'admin', 'super_admin')
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- ----------------------------------------------------------------------------
-- 6. GRANTS — deny-by-default, functions only, tables stay locked down
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.assign_user_role(UUID, user_role_enum)        FROM PUBLIC;
REVOKE ALL ON FUNCTION public.remove_user_role(UUID, user_role_enum)        FROM PUBLIC;
REVOKE ALL ON FUNCTION public.bootstrap_first_admin(UUID)                   FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_roles()                                FROM PUBLIC;
REVOKE ALL ON FUNCTION public.list_users_with_roles()                       FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.assign_user_role(UUID, user_role_enum)     TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_user_role(UUID, user_role_enum)     TO authenticated;
GRANT EXECUTE ON FUNCTION public.bootstrap_first_admin(UUID)                TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_roles()                             TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_users_with_roles()                    TO authenticated;