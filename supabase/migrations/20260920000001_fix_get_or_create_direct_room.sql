-- Repair `get_or_create_direct_room` on databases provisioned from
-- `supabase/setup/full-setup.sql`, where the "reuse an existing 1:1 room"
-- lookup referenced a non-existent `chat_rooms.room_id` column
-- (`SELECT room_id FROM public.chat_rooms ...`) instead of the primary key
-- (`SELECT cr.id ...`). On such databases EVERY direct-room call fails with
-- `column "room_id" does not exist`, so no DM conversation can be opened.
-- Databases migrated via `20260805000005_create_realchat_and_invites.sql`
-- already carry the correct body; re-applying it here is a harmless no-op.
CREATE OR REPLACE FUNCTION public.get_or_create_direct_room(p_target_user_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_room_id UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    IF p_target_user_id = auth.uid() THEN
        RAISE EXCEPTION 'Cannot chat with yourself';
    END IF;

    -- Same profile must exist
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id) THEN
        RAISE EXCEPTION 'Target user does not exist';
    END IF;

    -- Reuse an existing 1:1 room
    SELECT cp1.room_id INTO v_room_id
    FROM public.chat_participants cp1
    JOIN public.chat_participants cp2 ON cp2.room_id = cp1.room_id
    WHERE cp1.user_id = auth.uid()
      AND cp2.user_id = p_target_user_id
      AND cp1.room_id IN (SELECT cr.id FROM public.chat_rooms cr WHERE cr.is_group = false)
    LIMIT 1;

    IF v_room_id IS NULL THEN
        INSERT INTO public.chat_rooms (is_group, name)
        VALUES (false, NULL)
        RETURNING id INTO v_room_id;

        INSERT INTO public.chat_participants (room_id, user_id)
        VALUES (v_room_id, auth.uid()),
               (v_room_id, p_target_user_id);
    END IF;

    RETURN v_room_id;
END;
$$;
