-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration 000014: RBAC PHASE 1 — FOUNDATIONAL ROLE-BASED ACCESS CONTROL
--
-- The roles / permissions / user_roles / role_permissions tables shipped in
-- 000001 and the is_admin()/is_teacher() helpers in 000004, but:
--   * NO role rows were ever seeded  (reads were NULL-guarded) → user_roles
--     stayed empty, is_admin() was ALWAYS false,
--   * NO assignment mechanism existed,
--   * NO way to bootstrap the very first admin existed.
--
-- This migration makes the system real, strictly server-side:
--   1. Seed the three Phase-1 roles: student (default) / teacher / admin.
--      ('super_admin' and 'parent' stay in the enum but are RESERVED — no
--       function in this migration can ever assign or remove them.)
--   2. Backfill: every profile without a role becomes a 'student'.
--   3. RLS stays DEFAULT-DENY on roles/permissions/user_roles/role_permissions
--      (no policies added) — clients can never read or write role rows directly;
--      every access goes through SECURITY DEFINER functions below.
--   4. Privileged RPCs (admin-gated, atomic):
--        assign_user_role  /  remove_user_role  /  bootstrap_first_admin
--   5. Read-only RPCs for the UI + middleware (SECURITY DEFINER):
--        get_my_roles  /  list_users_with_roles
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. SEED ROLES (idempotent; super_admin/parent intentionally not seeded)
-- ----------------------------------------------------------------------------
INSERT INTO public.roles (name, description) VALUES
    ('student', 'Default registered user — learns lessons, uses the AI Tutor, takes part in the community.'),
    ('teacher', 'Teacher account — Phase 2 will add verification and teaching tools.'),
    ('admin',    'Administrator — manages platform roles and user access (Phase 1).')
ON CONFLICT (name) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. BACKFILL: every existing profile that has NO role gets 'student'
--    (accounts created before this migration — or before the role rows
--     existed — never received a user_roles row.)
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
-- 3. PRIVILEGED RPCs — ADMIN-GATED ASSIGNMENT (SECURITY DEFINER)
-- ----------------------------------------------------------------------------

-- Assign a role to a user. Only an admin may call this.
-- Returns:
--   TRUE                → role granted (or already present)
--   FALSE               → rejected by policy (reserved role / self-admin / bad target)
--   ERROR 42501         → caller is not an admin
CREATE OR REPLACE FUNCTION public.assign_user_role(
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

-- Remove a role from a user. Only an admin may call this.
-- Additional guards:
--   * reserved roles (super_admin / parent) can never be removed here,
--   * an admin cannot demote THEMSELVES,
--   * the LAST admin can never be removed (no lockout).
CREATE OR REPLACE FUNCTION public.remove_user_role(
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

-- Bootstrap the VERY FIRST admin. Succeeds ONLY while the platform has zero
-- existing admins — after that it is a no-op (returns FALSE). This is the
-- only path allowed to grant 'admin' without being an admin already.
CREATE OR REPLACE FUNCTION public.bootstrap_first_admin(p_target_user_id UUID)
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
-- 4. READ-ONLY RPCs — SELF ROLES + ADMIN USER LIST
-- ----------------------------------------------------------------------------

-- Current user's own roles (used by the UI, server components AND edge
-- middleware — SECURITY DEFINER so RLS default-deny doesn't block it).
CREATE OR REPLACE FUNCTION public.get_my_roles()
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

-- Admin-only directory: every user with their roles (for the management UI).
-- Non-admin callers receive an EMPTY set (no information leak).
CREATE OR REPLACE FUNCTION public.list_users_with_roles()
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
-- 5. GRANTS — functions only, tables stay default-deny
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