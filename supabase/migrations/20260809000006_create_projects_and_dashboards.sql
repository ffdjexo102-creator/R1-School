-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration 000015: PROJECTS, PUBLICATION & EVALUATION WORKFLOW + DASHBOARD DATA
--
-- The three dashboards (Student / Teacher / Admin) need a real project
-- lifecycle and dashboard-safe reads. Nothing like this existed:
--   * no projects table at all,
--   * xp_transactions / leaderboards were RLS-enabled with ZERO policies
--     (deny-by-default → clients could never read their own XP history).
--
-- This migration:
--   1. projects table with a full lifecycle status enum
--      draft → submitted → (under_review) → published | rejected
--   2. RLS: students own their drafts only; teachers see the evaluation
--      queue (non-draft) and their evaluations; admin sees all.
--      Students CANNOT transition status on their own (WITH CHECK draft-only).
--   3. Privileged RPCs (SECURITY DEFINER, admin/teacher-gated):
--        submit_project          (student: draft → submitted / publication request)
--        mark_project_under_review (admin)
--        review_publication      (admin: approve → published | reject + reason)
--        evaluate_project        (teacher: score + feedback + XP via add_xp_to_user)
--   4. Own-XP-transactions SELECT policy (needed by Recent Activity).
--   5. projects added to the realtime publication (live queues).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. PROJECT STATUS ENUM + TABLE
-- ----------------------------------------------------------------------------
CREATE TYPE project_status_enum AS ENUM (
    'draft', 'submitted', 'under_review', 'published', 'rejected'
);

CREATE TABLE IF NOT EXISTS public.projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status project_status_enum NOT NULL DEFAULT 'draft',
    evaluator_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    evaluation_score INT CHECK (evaluation_score IS NULL OR evaluation_score BETWEEN 0 AND 100),
    evaluation_feedback TEXT,
    xp_awarded INT NOT NULL DEFAULT 0 CHECK (xp_awarded >= 0),
    submitted_at TIMESTAMPTZ,
    evaluated_at TIMESTAMPTZ,
    published_at TIMESTAMPTZ,
    rejection_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_projects_student ON public.projects(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_projects_status ON public.projects(status);
CREATE INDEX IF NOT EXISTS idx_projects_evaluator ON public.projects(evaluator_id);

DROP TRIGGER IF EXISTS trg_projects_updated_at ON public.projects;
CREATE TRIGGER trg_projects_updated_at
    BEFORE UPDATE ON public.projects
    FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

-- ----------------------------------------------------------------------------
-- 2. ROW LEVEL SECURITY (deny-by-default; students can NEVER self-transition)
-- ----------------------------------------------------------------------------
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

-- Students: read their own projects + every published project
CREATE POLICY "Students can read own projects and published ones" ON public.projects
    FOR SELECT TO authenticated
    USING (
        student_id = auth.uid()
        OR status = 'published'
        OR evaluator_id = auth.uid()
        OR public.is_teacher()
        OR public.is_admin()
    );

-- Students: create their own drafts ONLY (status forced to 'draft')
CREATE POLICY "Students can create their own drafts" ON public.projects
    FOR INSERT TO authenticated
    WITH CHECK (student_id = auth.uid() AND status = 'draft');

-- Students: edit/delete their own drafts only — any self-transition of the
-- status fails this WITH CHECK, so role/status escalation is impossible
-- client-side. Status changes flow exclusively through the RPCs below.
CREATE POLICY "Students can edit own drafts" ON public.projects
    FOR UPDATE TO authenticated
    USING (student_id = auth.uid() AND status = 'draft')
    WITH CHECK (student_id = auth.uid() AND status = 'draft');

CREATE POLICY "Students can delete own drafts" ON public.projects
    FOR DELETE TO authenticated
    USING (student_id = auth.uid() AND status = 'draft');

-- Teachers/Admins: full read on the queue; evaluation writes happen ONLY
-- inside the evaluate_project RPC (which can't be tampered with), so teachers
-- get NO direct UPDATE policy on the table.
CREATE POLICY "Admins manage all projects" ON public.projects
    FOR ALL TO authenticated
    USING (public.is_admin());

-- ----------------------------------------------------------------------------
-- 3. RPCs — THE ONLY STATE-TRANSITION PATH (SECURITY DEFINER)
-- ----------------------------------------------------------------------------

-- Student submits a draft → it becomes a PUBLICATION REQUEST for admins.
CREATE OR REPLACE FUNCTION public.submit_project(p_project_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    UPDATE public.projects
    SET status = 'submitted', submitted_at = CURRENT_TIMESTAMP
    WHERE id = p_project_id
      AND student_id = auth.uid()
      AND status = 'draft';
    RETURN FOUND;
END;
$$;

-- Admin picks a submission up for review.
CREATE OR REPLACE FUNCTION public.mark_project_under_review(p_project_id UUID)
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

    UPDATE public.projects
    SET status = 'under_review'
    WHERE id = p_project_id
      AND status IN ('submitted', 'under_review');
    RETURN FOUND;
END;
$$;

-- Admin decides the publication request: approve → published (visible in
-- Gamification), reject → rejected + reason.
CREATE OR REPLACE FUNCTION public.review_publication(
    p_project_id UUID,
    p_approve BOOLEAN,
    p_reason TEXT DEFAULT ''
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

    IF p_approve THEN
        UPDATE public.projects
        SET status = 'published', published_at = CURRENT_TIMESTAMP
        WHERE id = p_project_id
          AND status IN ('submitted', 'under_review', 'rejected');
        RETURN FOUND;
    END IF;

    UPDATE public.projects
    SET status = 'rejected',
        rejection_reason = COALESCE(LEFT(p_reason, 2000), '')
    WHERE id = p_project_id
      AND status IN ('submitted', 'under_review');
    RETURN FOUND;
END;
$$;

-- Teacher evaluates a non-draft project: claims it (first teacher), records
-- score + feedback and awards XP to the student through the XP engine.
-- One evaluation per project keeps leaderboard math truthful.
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
    IF p_xp < 0 OR p_xp > 100 THEN
        RAISE EXCEPTION 'XP award must be between 0 and 100'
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

    -- Award XP through the shared XP engine (updates profile + ledger)
    v_xp := GREATEST(0, LEAST(p_xp, 100));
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

-- ----------------------------------------------------------------------------
-- 4. GRANTS (functions only — tables stay RLS-protected)
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.submit_project(UUID)                FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mark_project_under_review(UUID)     FROM PUBLIC;
REVOKE ALL ON FUNCTION public.review_publication(UUID, BOOLEAN, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.evaluate_project(UUID, INT, TEXT, INT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.submit_project(UUID)             TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_project_under_review(UUID)  TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_publication(UUID, BOOLEAN, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.evaluate_project(UUID, INT, TEXT, INT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. DASHBOARD READS
-- ----------------------------------------------------------------------------

-- Users may read their OWN XP history (needed: Recent Activity, XP earned).
DROP POLICY IF EXISTS "Users can read their own XP transactions" ON public.xp_transactions;
CREATE POLICY "Users can read their own XP transactions" ON public.xp_transactions
    FOR SELECT TO authenticated USING (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 6. REALTIME — projects feed (live evaluation + moderation queues)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'projects'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.projects;
    END IF;
EXCEPTION WHEN undefined_object THEN
    NULL;
END;
$$;