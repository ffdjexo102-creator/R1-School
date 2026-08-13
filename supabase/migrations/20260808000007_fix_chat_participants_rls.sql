-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration 000007: FIX CHAT ROOM HYDRATION (participants visibility)
--
-- PROBLEM: The old policy "Users can see own chat participation" lets a user
--          read ONLY the rows where user_id = auth.uid(). ChatContext reloads
--          participants per room (getRoomParticipants) to learn WHO the other
--          member is and hydrate conversations; with only own rows visible the
--          hydration found no "other" participant, rooms were dropped from the
--          UI and incoming realtime INSERTs were discarded (room not "known").
--
-- FIX:     Any participant of a room can also see the OTHER participant rows
--          of that same room. RLS applies only when the caller is a member.
--
-- This policy is ADDITIVE (policies OR together), the old narrow policy stays.
-- ============================================================================

DROP POLICY IF EXISTS "Participants can see chat room members" ON public.chat_participants;
CREATE POLICY "Participants can see chat room members" ON public.chat_participants
    FOR SELECT TO authenticated USING (
        EXISTS (
            SELECT 1 FROM public.chat_participants mine
            WHERE mine.room_id = chat_participants.room_id
              AND mine.user_id = auth.uid()
        )
    );