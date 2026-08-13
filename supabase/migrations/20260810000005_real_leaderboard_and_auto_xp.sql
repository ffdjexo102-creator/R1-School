-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration: REAL STUDENT LEADERBOARD + AUTO XP FROM PROJECT GRADE
--
--   1. view_global_leaderboard now excludes teachers/admins - it ranks the
--      actual student body only (user_roles join), so the Gamification page
--      can render a truthful, student-only leaderboard from this view.
--   2. evaluate_project now computes XP from the grade server-side
--      (XP = grade divided by 10), so the "50/100 -> 5 XP" rule cannot be
--      bypassed by the client. The p_xp argument is kept for API
--      compatibility but is ignored - the grade is the single source of truth.
--
-- NOTE: CREATE OR REPLACE is used instead of DROP+CREATE so existing GRANTs
-- on the view survive; the SELECT grant is re-asserted anyway below.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. STUDENT-ONLY GLOBAL LEADERBOARD
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 2. EVALUATE PROJECT: XP IS DERIVED FROM THE GRADE (XP = GRADE / 10)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.evaluate_project(
    p_project_id UUID,
    p_score INT,
    p_feedback TEXT DEFAULT '',
    p_xp INT DEFAULT 0
)
RETURNS TABLE (
    success BOOLEAN,
    new_xp INT,
    new_level INT,
    leveled_up BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_project RECORD;
    v_xp INT;
    v_new_xp INT;
    v_new_level INT;
    v_leveled_up BOOLEAN;
BEGIN
    IF NOT public.is_teacher() THEN
        RAISE EXCEPTION 'Insufficient permissions: teacher required'
            USING ERRCODE = '42501';
    END IF;

    IF p_score < 0 OR p_score > 100 THEN
        RAISE EXCEPTION 'Score must be between 0 and 100'
            USING ERRCODE = '22003';
    END IF;

    SELECT * INTO v_project
    FROM public.projects
    WHERE id = p_project_id
      AND status NOT IN ('draft', 'rejected')
    FOR UPDATE;

    IF v_project.id IS NULL THEN
        RETURN QUERY SELECT FALSE, 0::INT, 0::INT, FALSE::BOOLEAN;
        RETURN;
    END IF;

    IF v_project.evaluated_at IS NOT NULL THEN
        RETURN QUERY SELECT FALSE, 0::INT, 0::INT, FALSE::BOOLEAN;
        RETURN;
    END IF;

    -- Claim evaluation (first teacher to evaluate owns it for history)
    IF v_project.evaluator_id IS NULL THEN
        UPDATE public.projects SET evaluator_id = auth.uid()
        WHERE id = p_project_id;
    ELSIF v_project.evaluator_id <> auth.uid() THEN
        RETURN QUERY SELECT FALSE, 0::INT, 0::INT, FALSE::BOOLEAN;
        RETURN;
    END IF;

    -- XP rule (enforced here, immune to client tampering): 1 XP per 10
    -- grade points - 50/100 -> 5 XP, 80/100 -> 8 XP, 100/100 -> 10 XP.
    v_xp := FLOOR(p_score / 10.0);

    SELECT new_xp, new_level, leveled_up INTO v_new_xp, v_new_level, v_leveled_up
    FROM public.add_xp_to_user(
        v_project.student_id,
        v_xp,
        'project_evaluation',
        p_project_id,
        'Project evaluation: ' || v_project.title
    );

    UPDATE public.projects
    SET evaluation_score = p_score,
        evaluation_feedback = COALESCE(p_feedback, ''),
        xp_awarded = v_xp,
        evaluated_at = CURRENT_TIMESTAMP
    WHERE id = p_project_id;

    RETURN QUERY SELECT TRUE, v_new_xp, v_new_level, v_leveled_up;
END;
$$;

-- Grants are unchanged (same signature) - re-asserted for safety.
GRANT EXECUTE ON FUNCTION public.evaluate_project(UUID, INT, TEXT, INT) TO authenticated;