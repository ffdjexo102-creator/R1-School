-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration 000008: FIX CHAT RLS INFINITE RECURSION (SQLSTATE 42P17)
--
-- ROOT CAUSE (proven on live DB via authenticated-context probe):
--   Migration 000007's policy "Participants can see chat room members" on
--   public.chat_participants contains a subquery that reads the SAME table:
--
--     EXISTS (SELECT 1 FROM public.chat_participants mine
--             WHERE mine.room_id = chat_participants.room_id ...)
--
--   A SELECT policy on chat_participants that queries chat_participants
--   re-enters RLS evaluation on itself → infinite recursion.
--
--   Recursion chain observed (browser + SQL probe identical):
--     SELECT messages (thread render)
--       → messages policy "Participants can view room messages"
--         → EXISTS (SELECT 1 FROM chat_participants cp ...)     (0004)
--           → RLS policy evaluation on chat_participants
--             → "Participants can see chat room members"         (0007)
--               → SELECT 1 FROM chat_participants mine           ← RECURSION
--
--   Same for messages INSERT WITH CHECK (send), messages UPDATE
--   (mark-as-read), chat_rooms SELECT (conversation list).
--
-- FIX:
--   All membership checks delegate to ONE SECURITY DEFINER helper
--   public.is_room_participant(room_id). SECURITY DEFINER runs the inner
--   query with the definer's privileges (table owner), so the inner scan of
--   chat_participants is NOT subject to chat_participants' RLS policies →
--   no recursion. Callers are still gated by RLS on their own table; the
--   helper only answers "is the current user a member of room X?".
--
-- RLS stays ENABLED on every table. Nothing becomes public.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. SECURITY DEFINER membership helper (single source of truth)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_room_participant(p_room_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.chat_participants cp
        WHERE cp.room_id = p_room_id
          AND cp.user_id = auth.uid()
    );
$$;

GRANT EXECUTE ON FUNCTION public.is_room_participant(UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. chat_participants — replace the RECURSIVE policy with the helper
--    (keeps the exact same semantics: a member of a room may see every
--     participant row of that room, including the other member)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Participants can see chat room members" ON public.chat_participants;
CREATE POLICY "Participants can see chat room members" ON public.chat_participants
    FOR SELECT TO authenticated USING (
        public.is_room_participant(room_id)
    );

-- Non-recursive policies stay as they are:
--   "Users can see own chat participation"  SELECT (user_id = auth.uid())
--   "Users can leave own chat participation" DELETE (user_id = auth.uid())

-- ----------------------------------------------------------------------------
-- 3. chat_rooms — membership check via helper (no table subquery)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Participants can view their chat rooms" ON public.chat_rooms;
CREATE POLICY "Participants can view their chat rooms" ON public.chat_rooms
    FOR SELECT TO authenticated USING (
        public.is_room_participant(id)
    );

-- ----------------------------------------------------------------------------
-- 4. messages — all membership checks via helper
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Participants can view room messages" ON public.messages;
CREATE POLICY "Participants can view room messages" ON public.messages
    FOR SELECT TO authenticated USING (
        public.is_room_participant(room_id)
    );

DROP POLICY IF EXISTS "Participants can send messages" ON public.messages;
CREATE POLICY "Participants can send messages" ON public.messages
    FOR INSERT TO authenticated WITH CHECK (
        sender_id = auth.uid() AND public.is_room_participant(room_id)
    );

DROP POLICY IF EXISTS "Participants can mark room messages as read" ON public.messages;
CREATE POLICY "Participants can mark room messages as read" ON public.messages
    FOR UPDATE TO authenticated USING (
        sender_id <> auth.uid() AND public.is_room_participant(room_id)
    ) WITH CHECK (
        public.is_room_participant(room_id)
    );