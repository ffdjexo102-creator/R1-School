-- ============================================================================
-- R1 SCHOOL — Migration 20260814000002: Fix avatars bucket RLS
-- The avatars bucket (20260811000001) was created public but never got a
-- SELECT policy on storage.objects. Supabase storage RLS denies every read
-- path through the client SDK when no policy exists:
--   - storage.list() inside deleteProfileAvatar() → 403 (cleanup never runs)
--   - any future SDK reads of avatar objects are blocked
-- Public object URLs served by the storage API keep working for public
-- buckets, but the SDK operations (list/remove) were broken.
-- Adds a public read policy (matches the bucket's public setting) so avatars
-- can be listed/read, and grants anon+authenticated remove access scoped to
-- the user's own folder (the insert/update policies already exist).
-- ============================================================================

DROP POLICY IF EXISTS "Public avatars read" ON storage.objects;
CREATE POLICY "Public avatars read" ON storage.objects
    FOR SELECT TO public
    USING (bucket_id = 'avatars');

-- Users may delete objects inside their own folder only (list() then remove()
-- is how the app cleans up; the delete policy from 20260811000001 covered
-- UPDATE/DELETE but was written with owner_folder()); keep an explicit,
-- per-user policy for the folder scope used by the client.
DROP POLICY IF EXISTS "Users can delete their own avatar files" ON storage.objects;
CREATE POLICY "Users can delete their own avatar files" ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
