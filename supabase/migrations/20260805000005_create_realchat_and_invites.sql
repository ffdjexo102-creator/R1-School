-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration 000005: REAL CHAT + REAL FRIEND INVITATIONS
--   * profiles.email column + trigger update
--   * RLS policies for chat_rooms / chat_participants / messages / friends / friend_requests
--   * SECURITY DEFINER RPCs (get_or_create_direct_room, delete_room)
--   * Supabase Realtime publication for live messaging & invitations
-- Safe to re-run (all statements are idempotent).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. PROFILES: add email column (used to search & invite by email)
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email TEXT DEFAULT '';

-- Update the auto-profile trigger so it also records the email address
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    v_default_role_id UUID;
    v_username VARCHAR(50);
BEGIN
    v_username := COALESCE(NEW.raw_user_meta_data->>'username',
                           NEW.raw_user_meta_data->>'preferred_username',
                           'user_' || SUBSTRING(NEW.id::TEXT FROM 1 FOR 8));

    INSERT INTO public.profiles (id, display_name, username, email, phone_number, avatar_url)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data->>'full_name',
                 NEW.raw_user_meta_data->>'display_name',
                 'Student'),
        v_username,
        NEW.email,
        NEW.phone,
        COALESCE(NEW.raw_user_meta_data->>'avatar_url', '')
    )
    ON CONFLICT (id) DO UPDATE
        SET email = EXCLUDED.email,
            display_name = COALESCE(EXCLUDED.display_name, public.profiles.display_name),
            avatar_url  = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url);

    SELECT id INTO v_default_role_id FROM public.roles WHERE name = 'student' LIMIT 1;
    IF v_default_role_id IS NOT NULL THEN
        INSERT INTO public.user_roles (user_id, role_id)
        VALUES (NEW.id, v_default_role_id)
        ON CONFLICT DO NOTHING;
    END IF;

    INSERT INTO public.settings (user_id)
    VALUES (NEW.id)
    ON CONFLICT DO NOTHING;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger (recreated to match the updated function)
DROP TRIGGER IF EXISTS trg_on_auth_user_created ON auth.users;
CREATE TRIGGER trg_on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. PERFORMANCE INDEXES
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_profiles_username ON public.profiles (username);
CREATE INDEX IF NOT EXISTS idx_profiles_email    ON public.profiles (lower(email));
CREATE INDEX IF NOT EXISTS idx_messages_room_time ON public.messages (room_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_participants_user ON public.chat_participants (user_id);
CREATE INDEX IF NOT EXISTS idx_chat_participants_room ON public.chat_participants (room_id);
CREATE INDEX IF NOT EXISTS idx_friend_req_receiver ON public.friend_requests (receiver_id, status);
CREATE INDEX IF NOT EXISTS idx_friend_req_sender   ON public.friend_requests (sender_id, status);

-- ----------------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY POLICIES - CHAT
-- ----------------------------------------------------------------------------
-- Participants can see the rooms they belong to
DROP POLICY IF EXISTS "Participants can view their chat rooms" ON public.chat_rooms;
CREATE POLICY "Participants can view their chat rooms" ON public.chat_rooms
    FOR SELECT TO authenticated USING (
        EXISTS (
            SELECT 1 FROM public.chat_participants cp
            WHERE cp.room_id = chat_rooms.id AND cp.user_id = auth.uid()
        )
    );

-- Any authenticated user may create a room (membership is added via SECURITY DEFINER RPC)
DROP POLICY IF EXISTS "Users can create chat rooms" ON public.chat_rooms;
CREATE POLICY "Users can create chat rooms" ON public.chat_rooms
    FOR INSERT TO authenticated WITH CHECK (true);

-- Users can see their own membership rows (used to list conversations)
DROP POLICY IF EXISTS "Users can see own chat participation" ON public.chat_participants;
CREATE POLICY "Users can see own chat participation" ON public.chat_participants
    FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Users can leave a conversation
DROP POLICY IF EXISTS "Users can leave own chat participation" ON public.chat_participants;
CREATE POLICY "Users can leave own chat participation" ON public.chat_participants
    FOR DELETE TO authenticated USING (user_id = auth.uid());

-- Messages: extend existing policies with the UPDATE (mark-as-read) policy
DROP POLICY IF EXISTS "Participants can mark room messages as read" ON public.messages;
CREATE POLICY "Participants can mark room messages as read" ON public.messages
    FOR UPDATE TO authenticated USING (
        sender_id <> auth.uid() AND
        EXISTS (
            SELECT 1 FROM public.chat_participants cp
            WHERE cp.room_id = messages.room_id AND cp.user_id = auth.uid()
        )
    ) WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.chat_participants cp
            WHERE cp.room_id = messages.room_id AND cp.user_id = auth.uid()
        )
    );

-- ----------------------------------------------------------------------------
-- 4. ROW SECURITY - REAL REQUESTS (INVITES) & FRIENDS
-- ----------------------------------------------------------------------------
-- Invites: you can see your sent AND your received
DROP POLICY IF EXISTS "Users see their friend requests" ON public.friend_requests;
CREATE POLICY "Users see their friend requests" ON public.friend_requests
    FOR SELECT TO authenticated
    USING (sender_id = auth.uid() OR receiver_id = auth.uid());

-- Invites: you can only send in your own name
DROP POLICY IF EXISTS "Users can send friend requests" ON public.friend_requests;
CREATE POLICY "Users can send friend requests" ON public.friend_requests
    FOR INSERT TO authenticated WITH CHECK (sender_id = auth.uid());

-- Invites: only the receiver can accept / decline
DROP POLICY IF EXISTS "Receiver can accept or decline friend requests" ON public.friend_requests;
CREATE POLICY "Receiver can accept or decline friend requests" ON public.friend_requests
    FOR UPDATE TO authenticated USING (receiver_id = auth.uid());

-- Invites: either side can withdraw / remove the request
DROP POLICY IF EXISTS "Users can delete their friend requests" ON public.friend_requests;
CREATE POLICY "Users can delete their friend requests" ON public.friend_requests
    FOR DELETE TO authenticated USING (sender_id = auth.uid() OR receiver_id = auth.uid());

-- Friendships
-- To keep the relationship safe the app inserts TWO rows (A->B and B->A).
-- Each row is inserted by the user who owns it (user_id = auth.uid()).
DROP POLICY IF EXISTS "Users can see their friendships" ON public.friends;
CREATE POLICY "Users can see their friendships" ON public.friends
    FOR SELECT TO authenticated USING (user_id = auth.uid() OR friend_id = auth.uid());

DROP POLICY IF EXISTS "Users accept friends by adding a row" ON public.friends;
CREATE POLICY "Users accept friends by adding a row" ON public.friends
    FOR INSERT TO authenticated WITH CHECK (
        user_id = auth.uid() AND friend_id <> auth.uid()
    );

DROP POLICY IF EXISTS "Users can remove their friendships" ON public.friends;
CREATE POLICY "Users can remove their friendships" ON public.friends
    FOR DELETE TO authenticated USING (user_id = auth.uid() OR friend_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 5. SECURITY DEFINER RPCs (needed because no single user owns both sides)
-- ----------------------------------------------------------------------------

-- Create (or find) a 1:1 direct chat room between the caller and target_user_id.
-- Both participants are added, so BOTH users see the conversation on their devices.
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

-- Delete a conversation (only for participants) - removes room + participants + messages
CREATE OR REPLACE FUNCTION public.delete_chat_room(p_room_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.chat_participants
        WHERE room_id = p_room_id AND user_id = auth.uid()
    ) THEN
        RETURN false;
    END IF;

    DELETE FROM public.chat_rooms WHERE id = p_room_id;
    RETURN true;
END;
$$;

-- Accept / decline a friend request. Runs as the receiver (RLS-verified).
-- On acceptance it creates the friendship on BOTH sides (each side owns a row).
CREATE OR REPLACE FUNCTION public.respond_to_friend_request(
    p_request_id UUID,
    p_status public.friend_status_enum
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sender UUID;
    v_receiver UUID;
BEGIN
    SELECT sender_id, receiver_id INTO v_sender, v_receiver
    FROM public.friend_requests
    WHERE id = p_request_id;

    IF v_receiver IS NULL OR v_receiver <> auth.uid() THEN
        RETURN false; -- only the receiver can respond
    END IF;

    UPDATE public.friend_requests
    SET status = p_status
    WHERE id = p_request_id;

    IF p_status = 'accepted' THEN
        INSERT INTO public.friends (user_id, friend_id) VALUES (v_receiver, v_sender)
        ON CONFLICT DO NOTHING;
        INSERT INTO public.friends (user_id, friend_id) VALUES (v_sender, v_receiver)
        ON CONFLICT DO NOTHING;
    END IF;

    RETURN true;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. REALTIME PUBLICATION (live chat delivery + live invitations)
-- ----------------------------------------------------------------------------
DO $$
DECLARE tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'messages',
        'chat_participants',
        'friend_requests',
        'friends',
        'profiles'
    ]
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime'
              AND schemaname = 'public'
              AND tablename = tbl
        ) THEN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
        END IF;
    END LOOP;
EXCEPTION WHEN undefined_object THEN
    -- "supabase_realtime" publication does not exist yet; create it fresh
    CREATE PUBLICATION supabase_realtime;
END;
$$;

-- A second, simpler attempt for fresh databases where the DO block above
-- ran before the tables were added to the publication
DO $$
DECLARE tbl TEXT;
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        FOREACH tbl IN ARRAY ARRAY[
            'messages',
            'chat_participants',
            'friend_requests',
            'friends',
            'profiles'
        ]
        LOOP
            IF NOT EXISTS (
                SELECT 1 FROM pg_publication_tables
                WHERE pubname = 'supabase_realtime'
                  AND schemaname = 'public'
                  AND tablename = tbl
            ) THEN
                EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
            END IF;
        END LOOP;
    END IF;
EXCEPTION WHEN duplicate_object THEN
    NULL;
END;
$$;