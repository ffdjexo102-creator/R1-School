-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration: GROUP CHAT CREATION
--
--   1. Add chat_rooms.creator_id (SET NULL) so group ownership is known and
--      enforceable (room deletion for groups is creator-only).
--   2. create_group_room(p_name, p_member_ids) — SECURITY DEFINER RPC that
--      creates a group room (is_group = true) and inserts the creator +
--      all invitees as participants. chat_participants has NO RLS
--      INSERT policy, so membership can only be written inside this RPC.
--   3. delete_chat_room now refuses to delete a group unless the caller is
--      its creator (1:1 rooms keep the "any participant may delete" rule).
-- ============================================================================

ALTER TABLE public.chat_rooms
    ADD COLUMN IF NOT EXISTS creator_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

-- ----------------------------------------------------------------------------
-- CREATE GROUP ROOM (deny-by-default: only authenticated callers)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_group_room(
    p_name TEXT,
    p_member_ids UUID[]
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_room_id UUID;
    v_trimmed TEXT;
    v_members UUID[];
    v_member UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    v_trimmed := TRIM(COALESCE(p_name, ''));
    IF v_trimmed = '' THEN
        RAISE EXCEPTION 'Group name is required';
    END IF;
    IF LENGTH(v_trimmed) > 150 THEN
        RAISE EXCEPTION 'Group name is too long (max 150 characters)';
    END IF;

    -- Deduplicate and drop the creator (added implicitly below).
    SELECT ARRAY(
        SELECT DISTINCT m
        FROM UNNEST(COALESCE(p_member_ids, ARRAY[]::UUID[])) AS m
        WHERE m IS NOT NULL AND m <> auth.uid()
    ) INTO v_members;

    IF array_length(v_members, 1) IS NULL THEN
        RAISE EXCEPTION 'Select at least one other member for the group';
    END IF;

    -- Every invitee must be a real profile.
    FOR v_member IN SELECT UNNEST(v_members) LOOP
        IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_member) THEN
            RAISE EXCEPTION 'One or more selected members do not exist';
        END IF;
    END LOOP;

    INSERT INTO public.chat_rooms (is_group, name, creator_id)
    VALUES (TRUE, v_trimmed, auth.uid())
    RETURNING id INTO v_room_id;

    INSERT INTO public.chat_participants (room_id, user_id)
    SELECT v_room_id, m
    FROM UNNEST(v_members) AS m;

    INSERT INTO public.chat_participants (room_id, user_id)
    VALUES (v_room_id, auth.uid());

    RETURN v_room_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_group_room(TEXT, UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_group_room(TEXT, UUID[]) TO authenticated;

-- ----------------------------------------------------------------------------
-- DELETE CHAT ROOM — group rooms may only be deleted by their creator;
-- 1:1 rooms keep the existing "any participant may delete" behavior.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.delete_chat_room(p_room_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_is_group BOOLEAN;
    v_creator  UUID;
BEGIN
    SELECT cr.is_group, cr.creator_id
    INTO v_is_group, v_creator
    FROM public.chat_rooms cr
    WHERE cr.id = p_room_id;

    IF v_is_group IS NULL THEN
        RETURN FALSE; -- room does not exist
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.chat_participants
        WHERE room_id = p_room_id AND user_id = auth.uid()
    ) THEN
        RETURN FALSE; -- not a participant
    END IF;

    -- Only the creator may delete a group chat.
    IF v_is_group AND v_creator IS DISTINCT FROM auth.uid() THEN
        RETURN FALSE;
    END IF;

    DELETE FROM public.chat_rooms WHERE id = p_room_id;
    RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_chat_room(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_chat_room(UUID) TO authenticated;