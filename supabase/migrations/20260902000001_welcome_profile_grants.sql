-- Welcome columns (added in 20260902000000) are PRIVATE user data.
-- They must NOT be readable via broad anon/authenticated column grants.
-- Access is ONLY via the authenticated server-side API
-- GET /api/r1/welcome/status which verifies auth and reads the current
-- user's own row with a service-role client scoped to auth.uid().
-- This migration ensures no broad grants exist (idempotent revoke).

REVOKE SELECT (first_name, last_name, education_level, education_specialization, academic_year, welcome_assessment) ON public.profiles FROM anon, authenticated;
REVOKE UPDATE (first_name, last_name, education_level, education_specialization, academic_year, welcome_assessment) ON public.profiles FROM anon, authenticated;
REVOKE INSERT (first_name, last_name, education_level, education_specialization, academic_year, welcome_assessment) ON public.profiles FROM anon, authenticated;
