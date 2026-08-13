-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration 000012: CHAT IMAGE MESSAGES (storage bucket + RLS policies)
--
-- Adds private `chat-images` storage (mirror of chat-audio). Object paths:
--     <room_id>/<timestamp>_<random>.<ext>
--
-- Uploads/reads are gated by the same public.is_room_participant(...)
-- helper used by chat-audio — a user can only write into / fetch out of a
-- room they are a member of. The bucket stays private; the client displays
-- images via temporary signed URLs.
-- ============================================================================

-- 1. Bucket (private)
INSERT INTO storage.buckets (id, name, public)
VALUES ('chat-images', 'chat-images', false)
ON CONFLICT (id) DO NOTHING;

-- 2. Upload: any participant of the room may write into "<roomId>/..."
DROP POLICY IF EXISTS "chat_images_upload_participant" ON storage.objects;
CREATE POLICY "chat_images_upload_participant" ON storage.objects
    FOR INSERT TO authenticated WITH CHECK (
        bucket_id = 'chat-images'
        AND public.is_room_participant((storage.foldername(name))[1]::uuid)
    );

-- 3. Read: only room participants may download/list room images
DROP POLICY IF EXISTS "chat_images_read_participant" ON storage.objects;
CREATE POLICY "chat_images_read_participant" ON storage.objects
    FOR SELECT TO authenticated USING (
        bucket_id = 'chat-images'
        AND public.is_room_participant((storage.foldername(name))[1]::uuid)
    );