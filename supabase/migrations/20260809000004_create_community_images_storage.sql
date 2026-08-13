-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration 000014: COMMUNITY POST IMAGES (storage bucket + RLS policies)
--
-- Adds private `community-images` storage for post media. Object paths:
--     <author_profile_id>/<timestamp>_<random>.<ext>
--
-- Policies:
--   * INSERT  — only into your own <author_profile_id> folder (auth.uid())
--   * SELECT  — any authenticated user (media is displayed via signed URLs)
--   * DELETE  — only from your own folder (author removes their post media)
--
-- The bucket is NOT public; `media_urls` in community_posts stores bare
-- object paths and the client resolves display URLs via createSignedUrl().
-- ============================================================================

INSERT INTO storage.buckets (id, name, public)
VALUES ('community-images', 'community-images', false)
ON CONFLICT (id) DO NOTHING;

-- Upload: only into your own folder
DROP POLICY IF EXISTS "community_images_upload_own_folder" ON storage.objects;
CREATE POLICY "community_images_upload_own_folder" ON storage.objects
    FOR INSERT TO authenticated WITH CHECK (
        bucket_id = 'community-images'
        AND (storage.foldername(name))[1] = auth.uid()::text
    );

-- Read: any authenticated user (display via signed URLs)
DROP POLICY IF EXISTS "community_images_read_authenticated" ON storage.objects;
CREATE POLICY "community_images_read_authenticated" ON storage.objects
    FOR SELECT TO authenticated USING (bucket_id = 'community-images');

-- Delete: only from your own folder
DROP POLICY IF EXISTS "community_images_delete_own_folder" ON storage.objects;
CREATE POLICY "community_images_delete_own_folder" ON storage.objects
    FOR DELETE TO authenticated USING (
        bucket_id = 'community-images'
        AND (storage.foldername(name))[1] = auth.uid()::text
    );