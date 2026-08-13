-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration: REPAIR LEADERBOARD VIEW + GRANTS
--
-- Standalone, idempotent repair: re-creates the student-only leaderboard
-- view and re-asserts the authenticated SELECT grant. Safe to run as many
-- times as needed (CREATE OR REPLACE keeps existing grants; the explicit
-- GRANT restores them if a previous DROP VIEW wiped them).
-- ============================================================================

CREATE OR REPLACE VIEW public.view_global_leaderboard AS
SELECT
    p.id AS user_id,
    p.display_name,
    p.username,
    p.avatar_url,
    p.xp_total,
    p.current_level,
    p.flowers_count,
    DENSE_RANK() OVER (ORDER BY p.xp_total DESC) AS global_rank
FROM public.profiles p
WHERE p.is_active = TRUE
  AND NOT EXISTS (
      SELECT 1
      FROM public.user_roles ur
      JOIN public.roles r ON ur.role_id = r.id
      WHERE ur.user_id = p.id
        AND r.name IN ('teacher', 'admin', 'super_admin')
  );

GRANT SELECT ON public.view_global_leaderboard TO authenticated;