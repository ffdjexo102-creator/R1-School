-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration 000013: COMMUNITY ENGAGEMENT — REAL LIKES & COMMENTS
--
-- The tables (community_posts, comments, likes) shipped in 000001 but the
-- engagement layer was never wired up. This migration makes them real:
--
--   1. UNIQUE constraints on likes → one like per user/post (per user/comment)
--   2. RLS policies on comments + likes (posts already had policies)
--   3. Trigger-driven denormalized counters (likes_count, comments_count)
--   4. RPCs: toggle_like_post / toggle_like_comment (atomic, SECURITY DEFINER)
--   5. Real-time publication of posts, comments, likes
-- ============================================================================

-- 1. UNIQUE LIKES (no duplicates; NULLs in the other column don't collide)
ALTER TABLE public.likes
    ADD CONSTRAINT likes_user_post_unique    UNIQUE (user_id, post_id);
ALTER TABLE public.likes
    ADD CONSTRAINT likes_user_comment_unique UNIQUE (user_id, comment_id);

-- 2. DENORMALIZED COUNTERS → KEEP THEM IN SYNC VIA TRIGGERS
--   a. post / comment likes_count on every likes INSERT/DELETE (both fire)
CREATE OR REPLACE FUNCTION public.fn_sync_like_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.post_id IS NOT NULL THEN
            UPDATE public.community_posts
               SET likes_count = likes_count + 1
             WHERE id = NEW.post_id;
        ELSE
            UPDATE public.comments
               SET likes_count = likes_count + 1
             WHERE id = NEW.comment_id;
        END IF;
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        IF OLD.post_id IS NOT NULL THEN
            UPDATE public.community_posts
               SET likes_count = GREATEST(likes_count - 1, 0)
             WHERE id = OLD.post_id;
        ELSE
            UPDATE public.comments
               SET likes_count = GREATEST(likes_count - 1, 0)
             WHERE id = OLD.comment_id;
        END IF;
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$;

CREATE TRIGGER trg_likes_sync_count
    AFTER INSERT OR DELETE ON public.likes
    FOR EACH ROW EXECUTE FUNCTION public.fn_sync_like_count();

-- b. comments count on the post (top-level comments; replies count via parent)
CREATE OR REPLACE FUNCTION public.fn_sync_comment_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.parent_id IS NULL THEN
            UPDATE public.community_posts
               SET comments_count = comments_count + 1
             WHERE id = NEW.post_id;
        END IF;
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        IF OLD.parent_id IS NULL THEN
            UPDATE public.community_posts
               SET comments_count = GREATEST(comments_count - 1, 0)
             WHERE id = OLD.post_id;
        END IF;
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$;

CREATE TRIGGER trg_comments_sync_count
    AFTER INSERT OR DELETE ON public.comments
    FOR EACH ROW EXECUTE FUNCTION public.fn_sync_comment_count();

-- 3. RLS POLICIES (comments + likes were RLS-enabled with ZERO policies)
--   comments mirror posts: everyone reads, authors write/delete their own
DROP POLICY IF EXISTS "Comments viewable by all authenticated" ON public.comments;
CREATE POLICY "Comments viewable by all authenticated" ON public.comments
    FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "Users can create comments" ON public.comments;
CREATE POLICY "Users can create comments" ON public.comments
    FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());

DROP POLICY IF EXISTS "Users can update/delete own comments" ON public.comments;
CREATE POLICY "Users can update/delete own comments" ON public.comments
    FOR ALL TO authenticated USING (author_id = auth.uid() OR public.is_admin());

--   likes: everyone sees them, each user manages exactly their own rows
DROP POLICY IF EXISTS "Likes viewable by all authenticated" ON public.likes;
CREATE POLICY "Likes viewable by all authenticated" ON public.likes
    FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "Users can like (their own like)" ON public.likes;
CREATE POLICY "Users can like (their own like)" ON public.likes
    FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can unlike (their own like)" ON public.likes;
CREATE POLICY "Users can unlike (their own like)" ON public.likes
    FOR DELETE TO authenticated USING (user_id = auth.uid());

-- 4. RPCs — atomic like toggles (insert-or-remove), SECURITY DEFINER so the
--    check-then-write cannot race between the client's two round trips.
CREATE OR REPLACE FUNCTION public.toggle_like_post(p_post_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.likes
        WHERE user_id = auth.uid() AND post_id = p_post_id
    ) THEN
        DELETE FROM public.likes
        WHERE user_id = auth.uid() AND post_id = p_post_id;
        RETURN false; -- now unliked
    END IF;

    INSERT INTO public.likes (user_id, post_id)
    VALUES (auth.uid(), p_post_id);
    RETURN true; -- now liked
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_like_comment(p_comment_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.likes
        WHERE user_id = auth.uid() AND comment_id = p_comment_id
    ) THEN
        DELETE FROM public.likes
        WHERE user_id = auth.uid() AND comment_id = p_comment_id;
        RETURN false;
    END IF;

    INSERT INTO public.likes (user_id, comment_id)
    VALUES (auth.uid(), p_comment_id);
    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_like_post(UUID)   FROM PUBLIC;
REVOKE ALL ON FUNCTION public.toggle_like_comment(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.toggle_like_post(UUID)    TO authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_like_comment(UUID) TO authenticated;

-- 5. REALTIME PUBLICATION (live feed: new posts, new comments, like flips)
DO $$
DECLARE tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'community_posts',
        'comments',
        'likes'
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
    NULL; -- realtime publication missing entirely; chat migration already created it
END;
$$;