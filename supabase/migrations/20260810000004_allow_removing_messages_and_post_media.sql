-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration: ALLOW REMOVING CHAT MESSAGES & POST MEDIA
--
-- Adds the missing DELETE permissions behind the app's new delete buttons:
--   1. messages table        : a sender may delete their own message row.
--   2. chat-audio storage    : room participants may delete audio objects.
--   3. chat-images storage   : room participants may delete image objects.
--
-- Community posts and comments already had delete policies
-- ("Users can update/delete own posts" / "Users can update/delete own
-- comments" in 20260809000003); likes/comments cascade off a deleted post.
-- ============================================================================

-- 1. Messages: sender can delete their own message
DROP POLICY IF EXISTS "Users can delete their own messages" ON public.messages;
CREATE POLICY "Users can delete their own messages" ON public.messages
    FOR DELETE TO authenticated USING (sender_id = auth.uid());

-- 2. chat-audio: any room participant may remove audio objects from the room
DROP POLICY IF EXISTS "chat_audio_delete_participant" ON storage.objects;
CREATE POLICY "chat_audio_delete_participant" ON storage.objects
    FOR DELETE TO authenticated USING (
        bucket_id = 'chat-audio'
        AND public.is_room_participant((storage.foldername(name))[1]::uuid)
    );

-- 3. chat-images: any room participant may remove image objects from the room
DROP POLICY IF EXISTS "chat_images_delete_participant" ON storage.objects;
CREATE POLICY "chat_images_delete_participant" ON storage.objects
    FOR DELETE TO authenticated USING (
        bucket_id = 'chat-images'
        AND public.is_room_participant((storage.foldername(name))[1]::uuid)
    );