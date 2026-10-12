-- 20261010000003_r1tube_library.sql
--
-- R1Tube library features: Likes and Watch Later ("saves").
--
-- Both are per-(video, user) pairs enforced by a composite primary key, so a
-- double-click can never create a duplicate row. They are strictly personal:
-- RLS lets a user read/insert/delete only their own rows. Like COUNTS are
-- public, though, and students may only SELECT their own like rows — so a
-- denormalized `like_count` on the video is maintained by a SECURITY DEFINER
-- trigger instead of a COUNT(*) the caller could not legally run.
--
-- `like_count` is deliberately NOT added to the column-limited UPDATE grant
-- on r1tube_videos: like totals can only change through the trigger.

ALTER TABLE public.r1tube_videos
    ADD COLUMN IF NOT EXISTS like_count INTEGER NOT NULL DEFAULT 0;

-- 1. Tables -------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.r1tube_likes (
    video_id UUID NOT NULL REFERENCES public.r1tube_videos(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (video_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_r1tube_likes_user
    ON public.r1tube_likes (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.r1tube_saves (
    video_id UUID NOT NULL REFERENCES public.r1tube_videos(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (video_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_r1tube_saves_user
    ON public.r1tube_saves (user_id, created_at DESC);

-- 2. Denormalized like counter ------------------------------------------------

CREATE OR REPLACE FUNCTION public.r1tube_touch_like_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE public.r1tube_videos
           SET like_count = like_count + 1
         WHERE id = NEW.video_id;
        RETURN NEW;
    END IF;
    UPDATE public.r1tube_videos
       SET like_count = GREATEST(like_count - 1, 0)
     WHERE id = OLD.video_id;
    RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_r1tube_likes_count ON public.r1tube_likes;
CREATE TRIGGER trg_r1tube_likes_count
AFTER INSERT OR DELETE ON public.r1tube_likes
FOR EACH ROW EXECUTE FUNCTION public.r1tube_touch_like_count();

-- 3. RLS ----------------------------------------------------------------------

ALTER TABLE public.r1tube_likes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.r1tube_likes FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS r1tube_likes_select_own ON public.r1tube_likes;
CREATE POLICY r1tube_likes_select_own ON public.r1tube_likes
    FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS r1tube_likes_insert_own ON public.r1tube_likes;
CREATE POLICY r1tube_likes_insert_own ON public.r1tube_likes
    FOR INSERT TO authenticated
    WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS r1tube_likes_delete_own ON public.r1tube_likes;
CREATE POLICY r1tube_likes_delete_own ON public.r1tube_likes
    FOR DELETE TO authenticated
    USING (user_id = auth.uid());

GRANT SELECT, INSERT, DELETE ON public.r1tube_likes TO authenticated;

ALTER TABLE public.r1tube_saves ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.r1tube_saves FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS r1tube_saves_select_own ON public.r1tube_saves;
CREATE POLICY r1tube_saves_select_own ON public.r1tube_saves
    FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS r1tube_saves_insert_own ON public.r1tube_saves;
CREATE POLICY r1tube_saves_insert_own ON public.r1tube_saves
    FOR INSERT TO authenticated
    WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS r1tube_saves_delete_own ON public.r1tube_saves;
CREATE POLICY r1tube_saves_delete_own ON public.r1tube_saves
    FOR DELETE TO authenticated
    USING (user_id = auth.uid());

GRANT SELECT, INSERT, DELETE ON public.r1tube_saves TO authenticated;

NOTIFY pgrst, 'reload schema';
