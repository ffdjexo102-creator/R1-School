-- Harden Dashboard Welcome data privacy (PROMPT 03-FIX)
-- Reverts the broad anon/authenticated grants introduced in 20260902000001.
-- Welcome fields are private per-user data and must be accessible ONLY
-- via the server-side authoritative API GET /api/r1/welcome/status which
-- verifies the session and reads the current user's row with a service-role
-- client scoped to auth.uid(). Direct client SELECT/UPDATE on these columns
-- via anon/authenticated must be denied, even for own row, to prevent
-- cross-user reads through the broad RLS USING (TRUE) policy.

REVOKE SELECT (first_name, last_name, education_level, education_specialization, academic_year, welcome_assessment) ON public.profiles FROM anon, authenticated;
REVOKE UPDATE (first_name, last_name, education_level, education_specialization, academic_year, welcome_assessment) ON public.profiles FROM anon, authenticated;
REVOKE INSERT (first_name, last_name, education_level, education_specialization, academic_year, welcome_assessment) ON public.profiles FROM anon, authenticated;
