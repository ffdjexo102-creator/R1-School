-- ============================================================================
-- 20261110000003 - Repair the self-service profile access broken by
--                   20261110000001
-- ----------------------------------------------------------------------------
-- THE REGRESSION
-- --------------
-- 20261110000001 added the self-scoped read RPC (get_my_welcome_profile) and
-- then ran:
--
--     REVOKE SELECT ON TABLE public.profiles FROM anon, authenticated;
--
-- In PostgreSQL a table-level REVOKE also removes the COLUMN-level SELECT
-- grants that were inherited from the table-level grant - and 20260815000004
-- had deliberately granted exactly such a whitelist:
--
--     GRANT SELECT (id, display_name, username, bio, avatar_url, gender,
--                   flowers_count, xp_total, current_level, is_active,
--                   is_verified, declared_stage, declared_stage_at,
--                   r1_onboarded, r1_onboarded_at, updated_at)
--         ON public.profiles TO anon, authenticated;
--
-- The whitelist was therefore wiped, and the table-level SELECT stayed
-- revoked. Every browser read of `profiles` then answered
-- "permission denied for table profiles" (403):
--
--   * social.ts  - getProfileById / listProfiles / friends' profiles
--   * ChatContext - the profile map for message authors
--   * r1/engine  - r1_onboarded / r1_onboarded_at  (/api/r1/me, so the
--                  Welcome page could never recognise a returning learner)
--   * r1/guard   - r1_onboarded (the mandatory Welcome gate in the middleware)
--
-- The WRITE path broke the same way: `syncProfileToDb` used
-- `.update(writable, { count: 'exact' })`, and PostgREST answers a count with
-- `SELECT count(*)`, which needs a table-level SELECT. A column-level grant
-- cannot satisfy it (verified live: `count(*)` as `authenticated` fails).
--
-- THE FIX
-- -------
-- 1. Restore the column-level SELECT whitelist exactly as 20260815000004
--    defined it. The welcome/PII columns (first_name, last_name,
--    education_level, education_specialization, academic_year,
--    welcome_assessment) stay revoked - 20260902000001/2 revoked them and
--    nothing here re-grants them. The table-level SELECT stays revoked, so
--    `SELECT *` and `count(*)` are still impossible from a client role.
-- 2. Add a self-scoped SECURITY DEFINER write RPC so the browser can update
--    its own profile without needing table-level UPDATE/SELECT. It can only
--    touch the caller's own row (auth.uid()) and only the four ordinary
--    profile columns; the integrity columns (r1_onboarded, r1_onboarded_at,
--    is_verified, xp_total, ...) remain unreachable, so the mandatory
--    Welcome gate cannot be bypassed with a forged payload.
-- 3. NOTIFY pgrst so PostgREST sees the new function immediately.
--
-- Fully additive: no table is dropped, no existing grant is widened beyond
-- the 20260815000004 whitelist, and no policy is changed.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Restore the safe, column-level SELECT whitelist.
--    (Exactly the list from 20260815000004; the PII/welcome columns are NOT
--    part of it and remain revoked.)
-- ----------------------------------------------------------------------------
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

-- The table-level SELECT stays revoked: the whitelist is per column, so a
-- client can still never read a PII column, `SELECT *`, or `count(*)`.
REVOKE SELECT ON TABLE public.profiles FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Self-scoped profile write.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_my_profile(
    p_display_name text DEFAULT NULL,
    p_username     text DEFAULT NULL,
    p_bio          text DEFAULT NULL,
    p_avatar_url   text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_id      uuid := auth.uid();
    v_user    text;
    v_created boolean := false;
BEGIN
    IF v_id IS NULL THEN
        RAISE EXCEPTION 'Not authenticated.' USING ERRCODE = '42501';
    END IF;

    -- Normalise the username exactly like the client used to: lower case,
    -- max 50 chars, and never empty.
    v_user := lower(left(coalesce(p_username, ''), 50));
    IF v_user = '' THEN
        v_user := 'user_' || substr(v_id::text, 1, 8);
    END IF;

    BEGIN
        UPDATE public.profiles
           SET display_name = coalesce(p_display_name, display_name),
               username     = v_user,
               bio          = coalesce(p_bio, bio),
               avatar_url   = coalesce(p_avatar_url, avatar_url),
               updated_at   = now()
         WHERE id = v_id;

        IF NOT FOUND THEN
            -- No profile row yet (pre-existing auth user): create it. The id is
            -- always the caller's own uid - never a client-supplied id.
            INSERT INTO public.profiles (id, display_name, username, bio, avatar_url, updated_at)
            VALUES (v_id, coalesce(p_display_name, ''), v_user, coalesce(p_bio, ''), coalesce(p_avatar_url, ''), now())
            ON CONFLICT (id) DO NOTHING;
            v_created := true;
        END IF;
    EXCEPTION
        WHEN unique_violation THEN
            -- The username belongs to somebody else. Report it as data so the
            -- caller can retry with a suffixed username instead of failing.
            RETURN jsonb_build_object('ok', false, 'reason', 'username_taken');
    END;

    RETURN jsonb_build_object('ok', true, 'created', v_created, 'username', v_user);
END
$$;

-- EXECUTE only for signed-in learners: never for anon, never for PUBLIC.
REVOKE ALL ON FUNCTION public.update_my_profile(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_profile(text, text, text, text) TO authenticated;

-- Make the new function visible to PostgREST immediately.
NOTIFY pgrst, 'reload schema';

COMMIT;

-- ----------------------------------------------------------------------------
-- Rollback (documented, NOT executed automatically):
--   REVOKE EXECUTE ON FUNCTION public.update_my_profile(text, text, text, text) FROM authenticated;
--   DROP FUNCTION IF EXISTS public.update_my_profile(text, text, text, text);
--   REVOKE SELECT (id, display_name, username, bio, avatar_url, gender,
--                  flowers_count, xp_total, current_level, is_active,
--                  is_verified, declared_stage, declared_stage_at,
--                  r1_onboarded, r1_onboarded_at, updated_at)
--      ON public.profiles FROM anon, authenticated;
-- ----------------------------------------------------------------------------
