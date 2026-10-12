-- 20261011000001_r1tube_engagement.sql
--
-- R1Tube repair + engagement delivery:
--
-- 1. r1tube_earnings: a UNIQUE index on (teacher_id, period_start, period_end)
--    so r1tube_recompute_earnings' INSERT ... ON CONFLICT can actually run.
--    Without it every recompute raised 42P10 and the teacher/admin ledgers
--    stayed permanently empty.
--
-- 2. r1tube_dislikes + dislike_count: a YouTube-style exclusive reaction.
--    Same composite-PK / SECURITY-DEFERRED trigger pattern as likes.
--
-- 3. r1tube_comments + comment_count: flat (no threaded replies) video
--    comments. SELECT is open to any authenticated viewer of the video,
--    INSERT requires a published video, DELETE is author / video owner /
--    admin. Counts are denormalized through a SECURITY DEFINER trigger.
--
-- 4. r1tube_record_view: same-day re-report now UPgrades an existing event
--    (watch_seconds = GREATEST, qualification re-evaluated) instead of
--    first-write-wins permanently losing a qualified view because the viewer
--    paused at 5 s. Counters still move at most once per viewer per day.

-- ── 1. Earnings recompute fix ────────────────────────────────────────────────

CREATE UNIQUE INDEX IF NOT EXISTS uq_r1tube_earnings_period
    ON public.r1tube_earnings (teacher_id, period_start, period_end);

-- ── 2. Dislikes ─────────────────────────────────────────────────────────────

ALTER TABLE public.r1tube_videos
    ADD COLUMN IF NOT EXISTS dislike_count INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.r1tube_dislikes (
    video_id UUID NOT NULL REFERENCES public.r1tube_videos(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (video_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_r1tube_dislikes_user
    ON public.r1tube_dislikes (user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.r1tube_touch_dislike_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE public.r1tube_videos
           SET dislike_count = dislike_count + 1
         WHERE id = NEW.video_id;
        RETURN NEW;
    END IF;
    UPDATE public.r1tube_videos
       SET dislike_count = GREATEST(dislike_count - 1, 0)
     WHERE id = OLD.video_id;
    RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_r1tube_dislikes_count ON public.r1tube_dislikes;
CREATE TRIGGER trg_r1tube_dislikes_count
AFTER INSERT OR DELETE ON public.r1tube_dislikes
FOR EACH ROW EXECUTE FUNCTION public.r1tube_touch_dislike_count();

ALTER TABLE public.r1tube_dislikes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.r1tube_dislikes FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS r1tube_dislikes_select_own ON public.r1tube_dislikes;
CREATE POLICY r1tube_dislikes_select_own ON public.r1tube_dislikes
    FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS r1tube_dislikes_insert_own ON public.r1tube_dislikes;
CREATE POLICY r1tube_dislikes_insert_own ON public.r1tube_dislikes
    FOR INSERT TO authenticated
    WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS r1tube_dislikes_delete_own ON public.r1tube_dislikes;
CREATE POLICY r1tube_dislikes_delete_own ON public.r1tube_dislikes
    FOR DELETE TO authenticated
    USING (user_id = auth.uid());

GRANT SELECT, INSERT, DELETE ON public.r1tube_dislikes TO authenticated;

-- ── 3. Comments ─────────────────────────────────────────────────────────────

ALTER TABLE public.r1tube_videos
    ADD COLUMN IF NOT EXISTS comment_count INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.r1tube_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    video_id UUID NOT NULL REFERENCES public.r1tube_videos(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    body TEXT NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_r1tube_comments_video
    ON public.r1tube_comments (video_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_r1tube_comments_user
    ON public.r1tube_comments (user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.r1tube_touch_comment_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE public.r1tube_videos
           SET comment_count = comment_count + 1
         WHERE id = NEW.video_id;
        RETURN NEW;
    END IF;
    UPDATE public.r1tube_videos
       SET comment_count = GREATEST(comment_count - 1, 0)
     WHERE id = OLD.video_id;
    RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_r1tube_comments_count ON public.r1tube_comments;
CREATE TRIGGER trg_r1tube_comments_count
AFTER INSERT OR DELETE ON public.r1tube_comments
FOR EACH ROW EXECUTE FUNCTION public.r1tube_touch_comment_count();

ALTER TABLE public.r1tube_comments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.r1tube_comments FROM PUBLIC, anon, authenticated;

-- Read: any authenticated viewer who may see the video (published for
-- everyone; own rows for the owner; everything for admins). The inner
-- r1tube_videos predicate runs under the caller's own RLS.
DROP POLICY IF EXISTS r1tube_comments_select ON public.r1tube_comments;
CREATE POLICY r1tube_comments_select ON public.r1tube_comments
    FOR SELECT TO authenticated
    USING (
        public.is_admin()
        OR EXISTS (
            SELECT 1 FROM public.r1tube_videos v
            WHERE v.id = video_id
              AND (v.status = 'published' OR v.owner_id = auth.uid())
        )
    );

-- Write: authored by the caller, on a published video only (drafts are
-- private; commenting is a public act on a public artifact).
DROP POLICY IF EXISTS r1tube_comments_insert ON public.r1tube_comments;
CREATE POLICY r1tube_comments_insert ON public.r1tube_comments
    FOR INSERT TO authenticated
    WITH CHECK (
        user_id = auth.uid()
        AND EXISTS (
            SELECT 1 FROM public.r1tube_videos v
            WHERE v.id = video_id AND v.status = 'published'
        )
    );

-- Delete: the author, the video's owner (moderation of their channel), or an
-- admin. No UPDATE policy — comments are immutable, which keeps the audit
-- trail of a discussion honest.
DROP POLICY IF EXISTS r1tube_comments_delete ON public.r1tube_comments;
CREATE POLICY r1tube_comments_delete ON public.r1tube_comments
    FOR DELETE TO authenticated
    USING (
        user_id = auth.uid()
        OR public.is_admin()
        OR EXISTS (
            SELECT 1 FROM public.r1tube_videos v
            WHERE v.id = video_id AND v.owner_id = auth.uid()
        )
    );

GRANT SELECT, INSERT, DELETE ON public.r1tube_comments TO authenticated;

-- ── 4. View recording: allow same-day qualification upgrade ─────────────────
-- First-write-wins meant a pause at 5 s wrote an unqualified event that every
-- later attempt that day could not improve (ON CONFLICT DO NOTHING), silently
-- destroying the teacher's eligible view. The rule "at most one view event and
-- one view_count increment per viewer per UTC day" is preserved: the row is
-- upgraded in place, view_count moves only on first insert, and
-- eligible_view_count moves at most once (when the event first becomes
-- qualified).

CREATE OR REPLACE FUNCTION public.r1tube_record_view(
    p_video_id UUID,
    p_watch_seconds INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v public.r1tube_videos%ROWTYPE;
    v_threshold INTEGER;
    v_qualified BOOLEAN;
    v_day DATE := CURRENT_DATE;
    v_inserted BOOLEAN := FALSE;
    v_seen_seconds INTEGER;
    v_seen_qualified BOOLEAN;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
    END IF;
    IF p_watch_seconds IS NULL OR p_watch_seconds < 0 THEN
        RAISE EXCEPTION 'invalid_watch_seconds';
    END IF;

    SELECT * INTO v FROM public.r1tube_videos WHERE id = p_video_id;
    IF NOT FOUND OR v.status <> 'published' THEN
        -- Do not leak the existence of unpublished videos.
        RAISE EXCEPTION 'not_found';
    END IF;
    IF v.owner_id = auth.uid() THEN
        RETURN jsonb_build_object('ok', true, 'counted', false, 'reason', 'owner_view');
    END IF;

    IF v.duration_seconds > 0 THEN
        -- floor 10s, 25% share capped at 60s, never more than the duration
        v_threshold := LEAST(
            GREATEST(10, ceil(v.duration_seconds * 0.25)::int),
            60,
            v.duration_seconds
        );
    ELSE
        v_threshold := 10;
    END IF;
    v_qualified := (v.media_kind = 'hosted') AND (p_watch_seconds >= v_threshold);

    INSERT INTO public.r1tube_view_events
        (video_id, viewer_id, view_day, watch_seconds, qualified, media_kind)
    VALUES (p_video_id, auth.uid(), v_day, p_watch_seconds, v_qualified, v.media_kind)
    ON CONFLICT (video_id, viewer_id, view_day)
    DO UPDATE
        SET watch_seconds = GREATEST(public.r1tube_view_events.watch_seconds, EXCLUDED.watch_seconds)
    -- xmax = 0 only for a freshly inserted row; a DO UPDATE path has a non-zero
    -- xmax, so this cleanly distinguishes "new view" from "same-day upgrade".
    RETURNING (xmax = 0) AS inserted, watch_seconds, qualified
    INTO v_inserted, v_seen_seconds, v_seen_qualified;

    IF v_inserted IS DISTINCT FROM TRUE THEN
        -- Existing event: qualification may still upgrade (5 s pause → full
        -- watch). Recompute from the upgraded watch_seconds; count the
        -- eligible view at most once, and never touch view_count again.
        v_qualified := (v.media_kind = 'hosted') AND (v_seen_seconds >= v_threshold);
        IF v_qualified AND NOT v_seen_qualified THEN
            UPDATE public.r1tube_view_events
               SET qualified = true
             WHERE video_id = p_video_id AND viewer_id = auth.uid() AND view_day = v_day;
            UPDATE public.r1tube_videos
               SET eligible_view_count = eligible_view_count + 1
             WHERE id = p_video_id;
        END IF;
        RETURN jsonb_build_object(
            'ok', true, 'counted', false, 'reason', 'already_recorded',
            'qualified', v_qualified, 'threshold_seconds', v_threshold
        );
    END IF;

    UPDATE public.r1tube_videos
       SET view_count = view_count + 1,
           eligible_view_count = eligible_view_count + CASE WHEN v_qualified THEN 1 ELSE 0 END
     WHERE id = p_video_id;

    RETURN jsonb_build_object(
        'ok', true, 'counted', true, 'qualified', v_qualified, 'threshold_seconds', v_threshold
    );
END;
$$;

NOTIFY pgrst, 'reload schema';
