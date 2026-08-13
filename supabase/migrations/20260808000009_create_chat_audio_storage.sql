-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration 000009: CHAT AUDIO MESSAGES (storage bucket + RLS policies)
--
-- Adds private `chat-audio` storage. Object paths are:
--     <room_id>/<uuid>.<ext>
--
-- Uploads/reads are gated by storage RLS that reuses the existing
-- public.is_room_participant(...) helper — a user can only write into /
-- fetch out of a room they are a member of. The bucket is NOT public;
-- the client plays back objects via temporary signed URLs.
-- ============================================================================

-- 1. Bucket (private)
INSERT INTO storage.buckets (id, name, public)
VALUES ('chat-audio', 'chat-audio', false)
ON CONFLICT (id) DO NOTHING;

-- 2. Upload: any participant of the room may write into "<roomId>/..."
DROP POLICY IF EXISTS "chat_audio_upload_participant" ON storage.objects;
CREATE POLICY "chat_audio_upload_participant" ON storage.objects
    FOR INSERT TO authenticated WITH CHECK (
        bucket_id = 'chat-audio'
        AND public.is_room_participant((storage.foldername(name))[1]::uuid)
    );

-- 3. Read: only room participants may download/list room audio
DROP POLICY IF EXISTS "chat_audio_read_participant" ON storage.objects;
CREATE POLICY "chat_audio_read_participant" ON storage.objects
    FOR SELECT TO authenticated USING (
        bucket_id = 'chat-audio'
        AND public.is_room_participant((storage.foldername(name))[1]::uuid)
    );