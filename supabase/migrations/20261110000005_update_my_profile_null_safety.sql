-- ============================================================================
-- 20261110000005 - Correct update_my_profile: a NULL argument must mean
--                   "leave this field alone", never "overwrite it".
-- ----------------------------------------------------------------------------
-- 20261110000003 introduced public.update_my_profile(). Its username handling
-- was wrong: `v_user := lower(left(coalesce(p_username, ''), 50))` turns a NULL
-- argument into an empty string, which was then replaced by the fallback
-- `user_<uid8>`. Calling the RPC without a username therefore OVERWROTE the
-- learner's real username with a generated one - a silent data loss bug that
-- only a NULL-argument caller could trigger.
--
-- The fix: a NULL argument keeps the current value; only a non-null argument
-- is normalised (lower case, max 50 chars, and an empty string still falls
-- back to `user_<uid8>`). Everything else about the function is unchanged:
-- it is still self-scoped (auth.uid() only), SECURITY DEFINER, and it can
-- still only write the four ordinary profile columns.
--
-- CREATE OR REPLACE keeps the existing ACL (postgres + authenticated EXECUTE,
-- nothing for PUBLIC/anon), so no grant is re-issued here.
-- ============================================================================

BEGIN;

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

    -- A NULL argument means "leave this field as it is". Only an explicitly
    -- supplied username is normalised.
    IF p_username IS NOT NULL THEN
        v_user := lower(left(coalesce(p_username, ''), 50));
        IF v_user = '' THEN
            v_user := 'user_' || substr(v_id::text, 1, 8);
        END IF;
    END IF;

    BEGIN
        UPDATE public.profiles
           SET display_name = coalesce(p_display_name, display_name),
               username     = coalesce(v_user, username),
               bio          = coalesce(p_bio, bio),
               avatar_url   = coalesce(p_avatar_url, avatar_url),
               updated_at   = now()
         WHERE id = v_id;

        IF NOT FOUND THEN
            -- No profile row yet (pre-existing auth user): create it. The id is
            -- always the caller's own uid - never a client-supplied id.
            INSERT INTO public.profiles (id, display_name, username, bio, avatar_url, updated_at)
            VALUES (
                v_id,
                coalesce(p_display_name, ''),
                coalesce(v_user, 'user_' || substr(v_id::text, 1, 8)),
                coalesce(p_bio, ''),
                coalesce(p_avatar_url, ''),
                now()
            )
            ON CONFLICT (id) DO NOTHING;
            v_created := true;
        END IF;
    EXCEPTION
        WHEN unique_violation THEN
            -- The username belongs to somebody else. Report it as data so the
            -- caller can retry with a suffixed username instead of failing.
            RETURN jsonb_build_object('ok', false, 'reason', 'username_taken');
    END;

    RETURN jsonb_build_object('ok', true, 'created', v_created);
END
$$;

-- The ACL survives CREATE OR REPLACE, but restate it so the intent is
-- explicit and the function can never drift into PUBLIC/anon reachability.
REVOKE ALL ON FUNCTION public.update_my_profile(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_profile(text, text, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
