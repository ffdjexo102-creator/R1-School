-- ============================================================================
-- 20261018000002: resolve_report - SQLSTATE 42804 (R1 University D-06, P1)
-- ----------------------------------------------------------------------------
-- SYMPTOM (R1 University full verification 2026-10-16): Admin dashboard ->
-- Community -> Reported content: every Hide/Resolve/Dismiss action failed
-- (honest inline "Action failed.", POST /rest/v1/rpc/resolve_report -> 400).
-- Reproduced BEFORE this migration against the live DB with an authenticated
-- qa-admin session on report 873da333-19ac-474d-ab44-9c72c770e9f4:
--     code    42804
--     message column "status" is of type report_status_enum but expression is
--             of type text
-- The report stayed 'pending' (the error fires before any write).
--
-- ROOT CAUSE: public.reports.status is report_status_enum (labels: pending,
-- under_review, resolved, dismissed) while p_status is text, and the UPDATE
-- assigned the parameter without a cast:
--     SET status = p_status        -- text -> enum = 42804
--
-- FIX: cast at the assignment: p_status::public.report_status_enum. The
-- pre-existing validation runs BEFORE the cast and is untouched:
--   * is_admin() guard -> 42501 for non-admins;
--   * p_status NOT IN ('under_review','resolved','dismissed') -> 22023, so
--     'pending' still cannot be set through this admin path and only the same
--     three inputs as before are accepted;
-- every accepted value exists in the enum, so the cast cannot fail. All other
-- p_status uses (text comparisons, notification payload) are unchanged.
-- Signature, SECURITY DEFINER, search_path and grants unchanged.
--
-- The body below was verified identical to the live deployment modulo line
-- endings (repo CRLF / live LF; md5 of the LF-normalized prosrc
-- ba18291ab487b1c1bf11a540deb5399a) before this replacement; only the cast
-- is added.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.resolve_report(
    p_report_id UUID,
    p_status TEXT,
    p_note TEXT DEFAULT ''::text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_reporter UUID;
    v_target   TEXT;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Only admins can resolve reports' USING ERRCODE = '42501';
    END IF;
    IF p_status NOT IN ('under_review','resolved','dismissed') THEN
        RAISE EXCEPTION 'Invalid report status' USING ERRCODE = '22023';
    END IF;

    SELECT reporter_id, target_type INTO v_reporter, v_target
    FROM public.reports WHERE id = p_report_id;
    IF v_reporter IS NULL THEN
        RETURN FALSE;
    END IF;

    UPDATE public.reports
       SET status = p_status::public.report_status_enum,
           admin_note = NULLIF(p_note, ''),
           resolved_by = auth.uid(),
           resolved_at = CASE WHEN p_status IN ('resolved','dismissed') THEN CURRENT_TIMESTAMP ELSE NULL END
     WHERE id = p_report_id;

    IF p_status IN ('resolved','dismissed') THEN
        INSERT INTO public.notifications (user_id, title, body, type, data)
        VALUES (
            v_reporter,
            CASE WHEN p_status = 'resolved' THEN 'Your report was resolved' ELSE 'Your report was reviewed' END,
            CASE WHEN p_status = 'resolved'
                 THEN 'Thank you — the reported ' || COALESCE(v_target,'content') || ' was handled by a moderator.'
                 ELSE 'A moderator reviewed your report and decided no action was needed.' END,
            'report_status',
            jsonb_build_object('report_id', p_report_id, 'status', p_status)
        );
    END IF;
    RETURN TRUE;
END;

$$;