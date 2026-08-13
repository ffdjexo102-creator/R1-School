-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration: ADMIN DELETE USER ACCOUNTS
--
--   admin_delete_user(p_target_user_id)
--
-- Lets an admin permanently remove a user account. The function:
--   1. verifies the caller is an admin (is_admin()),
--   2. refuses self-deletion and deleting admins / super_admins,
--   3. clears the few RESTRICT-bound references in the public schema
--      (courses.teacher_id, assignments.teacher_id, groups.creator_id),
--   4. deletes the row from auth.users — profiles and every dependent row
--      (roles, chat, community, projects, XP, achievements, ...) cascade off
--      profiles.id (ON DELETE CASCADE) automatically.
--
-- Storage files owned by the account are left in place (storage.objects has
-- no FK constraint) — they can be purged with a separate bucket cleanup.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_delete_user(p_target_user_id UUID)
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

    IF p_target_user_id IS NULL THEN
        RETURN FALSE;
    END IF;

    -- Never allow deleting your own account through this function.
    IF p_target_user_id = auth.uid() THEN
        RETURN FALSE;
    END IF;

    -- Platform admins cannot be deleted via this path (prevents takedowns
    -- and accidental lockout).
    IF EXISTS (
        SELECT 1
        FROM public.user_roles ur
        JOIN public.roles r ON ur.role_id = r.id
        WHERE ur.user_id = p_target_user_id
          AND r.name IN ('admin', 'super_admin')
    ) THEN
        RETURN FALSE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id) THEN
        RETURN FALSE;
    END IF;

    -- Clear RESTRICT-bound references so the cascade below can run.
    UPDATE public.courses      SET teacher_id = NULL WHERE teacher_id = p_target_user_id;
    UPDATE public.assignments  SET teacher_id = NULL WHERE teacher_id = p_target_user_id;
    UPDATE public.groups       SET creator_id  = NULL WHERE creator_id  = p_target_user_id;

    DELETE FROM auth.users WHERE id = p_target_user_id;

    RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_user(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_user(UUID) TO authenticated;