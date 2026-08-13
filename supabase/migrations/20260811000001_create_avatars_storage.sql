-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration 000016: PROFILE AVATARS (public storage bucket + RLS policies)
--
-- Adds a PUBLIC `avatars` storage bucket. Object path:
--     <user_id>/avatar.<ext>
-- One canonical file per user, replaced via upsert on change.
--
-- The bucket is public because profile photos are shown to every
-- authenticated user (chat contacts, community feed, leaderboard) and a
-- permanent public URL is stored in profiles.avatar_url — no signed URLs.
-- Users may only touch files inside their own folder.
-- ============================================================================

-- 1. Bucket (public)
INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

-- 2. Upload: users may only write into their own folder
DROP POLICY IF EXISTS "avatars_upload_own" ON storage.objects;
CREATE POLICY "avatars_upload_own" ON storage.objects
    FOR INSERT TO authenticated WITH CHECK (
        bucket_id = 'avatars'
        AND (storage.foldername(name))[1] = auth.uid()::text
    );

-- 3. Update (upsert): users may overwrite only their own avatar file
DROP POLICY IF EXISTS "avatars_update_own" ON storage.objects;
CREATE POLICY "avatars_update_own" ON storage.objects
    FOR UPDATE TO authenticated USING (
        bucket_id = 'avatars'
        AND (storage.foldername(name))[1] = auth.uid()::text
    ) WITH CHECK (
        bucket_id = 'avatars'
        AND (storage.foldername(name))[1] = auth.uid()::text
    );

-- 4. Delete: users may remove their own avatar
DROP POLICY IF EXISTS "avatars_delete_own" ON storage.objects;
CREATE POLICY "avatars_delete_own" ON storage.objects
    FOR DELETE TO authenticated USING (
        bucket_id = 'avatars'
        AND (storage.foldername(name))[1] = auth.uid()::text
    );
