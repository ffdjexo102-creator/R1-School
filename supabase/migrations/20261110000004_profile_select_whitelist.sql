-- ============================================================================
-- 20261110000004 - Restore the column-level SELECT whitelist on public.profiles
-- ----------------------------------------------------------------------------
-- Follow-up to 20261110000003, which was applied to production with the two
-- statements in the WRONG ORDER:
--
--     GRANT SELECT (id, display_name, ...) ON public.profiles TO anon, authenticated;
--     REVOKE SELECT ON TABLE public.profiles FROM anon, authenticated;
--
-- In PostgreSQL a table-level REVOKE also removes the column-level SELECT
-- grants recorded for the same columns, so the whitelist the GRANT had just
-- created was wiped again by the very next statement. Live state confirmed it:
-- 0 column-level SELECT grants on public.profiles for `authenticated`.
--
-- The correct order is the opposite: revoke the table-level privilege FIRST,
-- then grant the column-level whitelist. After this migration:
--   * table-level SELECT stays revoked  -> `SELECT *` and `count(*)` are
--     impossible for a client role (the PII columns stay unreachable);
--   * the safe, column-level whitelist is present -> every ordinary profile
--     read works again (social profiles, chat author map, r1_onboarded for
--     /api/r1/me and for the mandatory Welcome gate in the middleware).
--
-- 20261110000003 is left untouched on purpose: an applied migration is an
-- immutable record of what actually ran. This migration is idempotent, so a
-- fresh database that runs 0003 then 0004 ends in exactly the same state.
--
-- Fully additive: no table is dropped, no policy is changed, and no grant is
-- wider than the 20260815000004 whitelist (the PII / welcome columns -
-- first_name, last_name, education_level, education_specialization,
-- academic_year, welcome_assessment - are NOT part of it and stay revoked).
-- ============================================================================

BEGIN;

-- 1. Table-level SELECT revoked FIRST (this is what strips any column grants).
REVOKE SELECT ON TABLE public.profiles FROM anon, authenticated;

-- 2. Then the safe column-level whitelist, exactly as 20260815000004 defined it.
GRANT SELECT (
    id,
    display_name,
    username,
    bio,
    avatar_url,
    gender,
    flowers_count,
    xp_total,
    current_level,
    is_active,
    is_verified,
    declared_stage,
    declared_stage_at,
    r1_onboarded,
    r1_onboarded_at,
    updated_at
) ON public.profiles TO anon, authenticated;

COMMIT;

-- ----------------------------------------------------------------------------
-- Rollback (documented, NOT executed automatically):
--   REVOKE SELECT (id, display_name, username, bio, avatar_url, gender,
--                  flowers_count, xp_total, current_level, is_active,
--                  is_verified, declared_stage, declared_stage_at,
--                  r1_onboarded, r1_onboarded_at, updated_at)
--      ON public.profiles FROM anon, authenticated;
-- ----------------------------------------------------------------------------
