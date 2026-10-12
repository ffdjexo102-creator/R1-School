-- 20261011000002_r1tube_studio.sql
--
-- R1Tube Studio v1.1.1 — creator-workspace schema.
--
-- 1. r1tube_channel_settings — per-creator channel identity the Studio owns
--    (tagline, banner object key, external links, comment switch). Deliberately
--    NOT columns on public.profiles: that table is shared platform-wide and a
--    R1Tube-only concern must not widen its UPDATE surface.
--
-- 2. r1tube_playlists + r1tube_playlist_items — ordered video collections.
--    Reordering goes through SECURITY DEFINER RPCs because the natural
--    "update positions in a loop" would deadlock against the UNIQUE
--    (playlist_id, position) constraint and against RLS re-checks.
--
-- 3. Analytics support index on r1tube_view_events (video_id, view_day) so the
--    Studio's per-creator time series is a range scan, not a seq scan.
--
-- No existing row is deleted, rewritten or backfilled.

-- ── 1. Channel settings ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.r1tube_channel_settings (
    teacher_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    tagline TEXT NOT NULL DEFAULT ''
        CHECK (char_length(tagline) <= 160),
    banner_key TEXT,
    -- [{ "label": "…", "url": "https://…" }] — shape is enforced here and
    -- re-validated end-to-end in the API layer (zod + https-only).
    links JSONB NOT NULL DEFAULT '[]'::jsonb
        CHECK (jsonb_typeof(links) = 'array' AND jsonb_array_length(links) <= 6),
    allow_comments BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_r1tube_channel_settings_updated
    ON public.r1tube_channel_settings (updated_at DESC);

ALTER TABLE public.r1tube_channel_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.r1tube_channel_settings FROM PUBLIC, anon, authenticated;

-- Read: anyone may see a channel's public identity (it is shown on the public
-- channel page). Write: the teacher themselves. There is no UPDATE grant for
-- status/counters here — this table holds no privileged state.
DROP POLICY IF EXISTS r1tube_channel_settings_select ON public.r1tube_channel_settings;
CREATE POLICY r1tube_channel_settings_select ON public.r1tube_channel_settings
    FOR SELECT TO authenticated
    USING (TRUE);

DROP POLICY IF EXISTS r1tube_channel_settings_insert_own ON public.r1tube_channel_settings;
CREATE POLICY r1tube_channel_settings_insert_own ON public.r1tube_channel_settings
    FOR INSERT TO authenticated
    WITH CHECK (teacher_id = auth.uid());

DROP POLICY IF EXISTS r1tube_channel_settings_update_own ON public.r1tube_channel_settings;
CREATE POLICY r1tube_channel_settings_update_own ON public.r1tube_channel_settings
    FOR UPDATE TO authenticated
    USING (teacher_id = auth.uid())
    WITH CHECK (teacher_id = auth.uid());

DROP POLICY IF EXISTS r1tube_channel_settings_delete_own ON public.r1tube_channel_settings;
CREATE POLICY r1tube_channel_settings_delete_own ON public.r1tube_channel_settings
    FOR DELETE TO authenticated
    USING (teacher_id = auth.uid() OR public.is_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.r1tube_channel_settings TO authenticated;

DROP TRIGGER IF EXISTS trg_r1tube_channel_settings_touch ON public.r1tube_channel_settings;
CREATE TRIGGER trg_r1tube_channel_settings_touch
BEFORE UPDATE ON public.r1tube_channel_settings
FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

-- ── 2. Playlists ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.r1tube_playlists (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
    description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
    visibility TEXT NOT NULL DEFAULT 'private'
        CHECK (visibility IN ('private', 'public')),
    item_count INTEGER NOT NULL DEFAULT 0 CHECK (item_count >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_r1tube_playlists_owner
    ON public.r1tube_playlists (owner_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_r1tube_playlists_public
    ON public.r1tube_playlists (owner_id)
    WHERE visibility = 'public';

ALTER TABLE public.r1tube_playlists ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.r1tube_playlists FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS r1tube_playlists_select ON public.r1tube_playlists;
CREATE POLICY r1tube_playlists_select ON public.r1tube_playlists
    FOR SELECT TO authenticated
    USING (owner_id = auth.uid() OR visibility = 'public' OR public.is_admin());

DROP POLICY IF EXISTS r1tube_playlists_insert_own ON public.r1tube_playlists;
CREATE POLICY r1tube_playlists_insert_own ON public.r1tube_playlists
    FOR INSERT TO authenticated
    WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS r1tube_playlists_update_own ON public.r1tube_playlists;
CREATE POLICY r1tube_playlists_update_own ON public.r1tube_playlists
    FOR UPDATE TO authenticated
    USING (owner_id = auth.uid())
    WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS r1tube_playlists_delete_own ON public.r1tube_playlists;
CREATE POLICY r1tube_playlists_delete_own ON public.r1tube_playlists
    FOR DELETE TO authenticated
    USING (owner_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.r1tube_playlists TO authenticated;

DROP TRIGGER IF EXISTS trg_r1tube_playlists_touch ON public.r1tube_playlists;
CREATE TRIGGER trg_r1tube_playlists_touch
BEFORE UPDATE ON public.r1tube_playlists
FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

CREATE TABLE IF NOT EXISTS public.r1tube_playlist_items (
    playlist_id UUID NOT NULL REFERENCES public.r1tube_playlists(id) ON DELETE CASCADE,
    video_id UUID NOT NULL REFERENCES public.r1tube_videos(id) ON DELETE CASCADE,
    position INTEGER NOT NULL CHECK (position >= 0),
    added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (playlist_id, video_id)
);

CREATE INDEX IF NOT EXISTS idx_r1tube_playlist_items_position
    ON public.r1tube_playlist_items (playlist_id, position);

CREATE INDEX IF NOT EXISTS idx_r1tube_playlist_items_video
    ON public.r1tube_playlist_items (video_id);

-- Deferrable so a bulk reorder can move through duplicate positions before
-- committing the final ordering.
ALTER TABLE public.r1tube_playlist_items
    DROP CONSTRAINT IF EXISTS uq_r1tube_playlist_items_position;
ALTER TABLE public.r1tube_playlist_items
    ADD CONSTRAINT uq_r1tube_playlist_items_position
    UNIQUE (playlist_id, position)
    DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE public.r1tube_playlist_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.r1tube_playlist_items FROM PUBLIC, anon, authenticated;

-- Reads are scoped by joining to the playlist, whose own RLS already decides
-- visibility. A viewer can therefore never list the items of a private
-- playlist they do not own.
DROP POLICY IF EXISTS r1tube_playlist_items_select ON public.r1tube_playlist_items;
CREATE POLICY r1tube_playlist_items_select ON public.r1tube_playlist_items
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.r1tube_playlists p
            WHERE p.id = playlist_id
              AND (p.owner_id = auth.uid() OR p.visibility = 'public' OR public.is_admin())
        )
    );

DROP POLICY IF EXISTS r1tube_playlist_items_write_owner ON public.r1tube_playlist_items;
CREATE POLICY r1tube_playlist_items_write_owner ON public.r1tube_playlist_items
    FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.r1tube_playlists p
            WHERE p.id = playlist_id AND p.owner_id = auth.uid()
        )
        -- Only the video's own creator may file it into a playlist.
        AND EXISTS (
            SELECT 1 FROM public.r1tube_videos v
            WHERE v.id = video_id AND v.owner_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS r1tube_playlist_items_delete_owner ON public.r1tube_playlist_items;
CREATE POLICY r1tube_playlist_items_delete_owner ON public.r1tube_playlist_items
    FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.r1tube_playlists p
            WHERE p.id = playlist_id AND p.owner_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS r1tube_playlist_items_update_owner ON public.r1tube_playlist_items;
CREATE POLICY r1tube_playlist_items_update_owner ON public.r1tube_playlist_items
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.r1tube_playlists p
            WHERE p.id = playlist_id AND p.owner_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.r1tube_playlists p
            WHERE p.id = playlist_id AND p.owner_id = auth.uid()
        )
    );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.r1tube_playlist_items TO authenticated;

-- ── 2b. Playlist RPCs ───────────────────────────────────────────────────────

-- Append a video the caller owns to a playlist they own, at the end.
CREATE OR REPLACE FUNCTION public.r1tube_playlist_add(
    p_playlist_id UUID,
    p_video_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_playlist public.r1tube_playlists%ROWTYPE;
    v_video public.r1tube_videos%ROWTYPE;
    v_position INTEGER;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_playlist FROM public.r1tube_playlists WHERE id = p_playlist_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_found';
    END IF;
    IF v_playlist.owner_id <> auth.uid() THEN
        RAISE EXCEPTION 'not_owner' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_video FROM public.r1tube_videos WHERE id = p_video_id;
    IF NOT FOUND OR v_video.owner_id <> auth.uid() THEN
        RAISE EXCEPTION 'not_found';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.r1tube_playlist_items
        WHERE playlist_id = p_playlist_id AND video_id = p_video_id
    ) THEN
        RAISE EXCEPTION 'already_in_playlist';
    END IF;

    SELECT COALESCE(MAX(position) + 1, 0) INTO v_position
      FROM public.r1tube_playlist_items
     WHERE playlist_id = p_playlist_id;

    IF v_position >= 200 THEN
        RAISE EXCEPTION 'playlist_full';
    END IF;

    INSERT INTO public.r1tube_playlist_items (playlist_id, video_id, position)
    VALUES (p_playlist_id, p_video_id, v_position);

    UPDATE public.r1tube_playlists
       SET item_count = item_count + 1, updated_at = now()
     WHERE id = p_playlist_id;

    RETURN jsonb_build_object('ok', true, 'position', v_position);
END;
$$;

-- Rewrite the order of a playlist from an explicit, complete video id list.
-- Passing the full set (not a subset) keeps the invariant "positions are a
-- dense 0..n-1 permutation of exactly the playlist's items" checkable in SQL.
CREATE OR REPLACE FUNCTION public.r1tube_reorder_playlist(
    p_playlist_id UUID,
    p_video_ids UUID[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_playlist public.r1tube_playlists%ROWTYPE;
    v_existing INTEGER;
    v_i INTEGER := 0;
    v_id UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_playlist FROM public.r1tube_playlists WHERE id = p_playlist_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_found';
    END IF;
    IF v_playlist.owner_id <> auth.uid() THEN
        RAISE EXCEPTION 'not_owner' USING ERRCODE = '42501';
    END IF;

    SELECT count(*) INTO v_existing
      FROM public.r1tube_playlist_items
     WHERE playlist_id = p_playlist_id;

    IF p_video_ids IS NULL OR array_length(p_video_ids, 1) IS DISTINCT FROM v_existing THEN
        RAISE EXCEPTION 'invalid_order';
    END IF;
    IF EXISTS (
        SELECT 1 FROM unnest(p_video_ids) x(id)
        WHERE NOT EXISTS (
            SELECT 1 FROM public.r1tube_playlist_items i
            WHERE i.playlist_id = p_playlist_id AND i.video_id = x.id
        )
    ) THEN
        RAISE EXCEPTION 'invalid_order';
    END IF;

    SET CONSTRAINTS ALL DEFERRED;

    FOREACH v_id IN ARRAY p_video_ids LOOP
        UPDATE public.r1tube_playlist_items
           SET position = v_i
         WHERE playlist_id = p_playlist_id AND video_id = v_id;
        v_i := v_i + 1;
    END LOOP;

    UPDATE public.r1tube_playlists SET updated_at = now() WHERE id = p_playlist_id;

    RETURN jsonb_build_object('ok', true, 'item_count', v_existing);
END;
$$;

REVOKE ALL ON FUNCTION public.r1tube_playlist_add(UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.r1tube_reorder_playlist(UUID, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.r1tube_playlist_add(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.r1tube_reorder_playlist(UUID, UUID[]) TO authenticated;

-- Take a video back out of a playlist, keeping the denormalised counter and
-- the dense 0..n-1 position invariant intact.
CREATE OR REPLACE FUNCTION public.r1tube_playlist_remove(
    p_playlist_id UUID,
    p_video_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_playlist public.r1tube_playlists%ROWTYPE;
    v_removed INTEGER;
    v_i INTEGER := 0;
    v_row RECORD;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_playlist FROM public.r1tube_playlists WHERE id = p_playlist_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_found';
    END IF;
    IF v_playlist.owner_id <> auth.uid() THEN
        RAISE EXCEPTION 'not_owner' USING ERRCODE = '42501';
    END IF;

    DELETE FROM public.r1tube_playlist_items
     WHERE playlist_id = p_playlist_id AND video_id = p_video_id;
    GET DIAGNOSTICS v_removed = ROW_COUNT;
    IF v_removed = 0 THEN
        RETURN jsonb_build_object('ok', true, 'removed', false);
    END IF;

    -- Re-pack the remaining positions so they stay a dense 0..n-1 range.
    SET CONSTRAINTS ALL DEFERRED;
    FOR v_row IN
        SELECT video_id FROM public.r1tube_playlist_items
         WHERE playlist_id = p_playlist_id
         ORDER BY position
    LOOP
        UPDATE public.r1tube_playlist_items
           SET position = v_i
         WHERE playlist_id = p_playlist_id AND video_id = v_row.video_id;
        v_i := v_i + 1;
    END LOOP;

    UPDATE public.r1tube_playlists
       SET item_count = GREATEST(item_count - 1, 0), updated_at = now()
     WHERE id = p_playlist_id;

    RETURN jsonb_build_object('ok', true, 'removed', true, 'item_count', v_i);
END;
$$;

REVOKE ALL ON FUNCTION public.r1tube_playlist_remove(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.r1tube_playlist_remove(UUID, UUID) TO authenticated;

-- ── 3. Analytics index ──────────────────────────────────────────────────────
-- The Studio time series reads one teacher's videos across a date window;
-- the existing unique dedup index covers (video_id, …) prefixes but forces a
-- sort on view_day for the group-by. This makes it a plain range scan.

CREATE INDEX IF NOT EXISTS idx_r1tube_view_events_video_day
    ON public.r1tube_view_events (video_id, view_day);

-- Studio comments listing: "everything said on my videos, newest first".
CREATE INDEX IF NOT EXISTS idx_r1tube_comments_created
    ON public.r1tube_comments (created_at DESC);

-- ── 4. Channel analytics RPC ────────────────────────────────────────────────
-- R1Tube records one view event per viewer per UTC day. The Studio needs that
-- rolled up by day and by video for a single creator. Doing it in SQL (a)
-- keeps viewer_id server-side — it is a PII column and must never reach the
-- browser — and (b) avoids shipping a whole window of raw events to Node just
-- to add them up.

DROP FUNCTION IF EXISTS public.r1tube_channel_analytics(UUID, DATE, DATE);
DROP FUNCTION IF EXISTS public.r1tube_channel_analytics(UUID, DATE, DATE, UUID);

CREATE OR REPLACE FUNCTION public.r1tube_channel_analytics(
    p_teacher_id UUID,
    p_from DATE,
    p_to DATE,
    p_video_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_self UUID := auth.uid();
    v_from DATE;
    v_to DATE;
BEGIN
    IF v_self IS NULL THEN
        RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
    END IF;
    IF p_teacher_id <> v_self AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;

    v_to := COALESCE(p_to, CURRENT_DATE);
    v_from := COALESCE(p_from, v_to - INTERVAL '27 days')::DATE;
    IF v_from > v_to THEN
        v_from := v_to - INTERVAL '27 days';
    END IF;
    -- A 366-day ceiling keeps a single request bounded no matter what the
    -- client asks for; the UI only offers 7/28/90/365.
    IF v_to - v_from > INTERVAL '365 days' THEN
        v_from := v_to - INTERVAL '365 days';
    END IF;

    RETURN jsonb_build_object(
        'from', v_from,
        'to', v_to,
        'daily', (
            SELECT COALESCE(jsonb_agg(d ORDER BY d.day), '[]'::jsonb)
            FROM (
                SELECT
                    ve.view_day AS day,
                    count(*)::int AS views,
                    count(*) FILTER (WHERE ve.qualified)::int AS qualified_views,
                    COALESCE(sum(ve.watch_seconds), 0)::bigint AS watch_seconds,
                    count(DISTINCT ve.viewer_id)::int AS unique_viewers
                FROM public.r1tube_view_events ve
                JOIN public.r1tube_videos v ON v.id = ve.video_id
                WHERE v.owner_id = p_teacher_id
                  AND (p_video_id IS NULL OR ve.video_id = p_video_id)
                  AND ve.view_day BETWEEN v_from AND v_to
                GROUP BY ve.view_day
            ) d
        ),
        'videos', (
            SELECT COALESCE(jsonb_agg(x ORDER BY x.views DESC, x.video_id), '[]'::jsonb)
            FROM (
                SELECT
                    ve.video_id,
                    count(*)::int AS views,
                    count(*) FILTER (WHERE ve.qualified)::int AS qualified_views,
                    COALESCE(sum(ve.watch_seconds), 0)::bigint AS watch_seconds,
                    count(DISTINCT ve.viewer_id)::int AS unique_viewers
                FROM public.r1tube_view_events ve
                JOIN public.r1tube_videos v ON v.id = ve.video_id
                WHERE v.owner_id = p_teacher_id
                  AND (p_video_id IS NULL OR ve.video_id = p_video_id)
                  AND ve.view_day BETWEEN v_from AND v_to
                GROUP BY ve.video_id
            ) x
        ),
        'totals', (
            SELECT jsonb_build_object(
                'views', COALESCE(sum(t.views), 0),
                'qualified_views', COALESCE(sum(t.qualified_views), 0),
                'watch_seconds', COALESCE(sum(t.watch_seconds), 0),
                'unique_viewers', COALESCE(sum(t.unique_viewers), 0)
            )
            FROM (
                SELECT
                    count(*)::int AS views,
                    count(*) FILTER (WHERE ve.qualified)::int AS qualified_views,
                    COALESCE(sum(ve.watch_seconds), 0)::bigint AS watch_seconds,
                    count(DISTINCT ve.viewer_id)::int AS unique_viewers
                FROM public.r1tube_view_events ve
                JOIN public.r1tube_videos v ON v.id = ve.video_id
                WHERE v.owner_id = p_teacher_id
                  AND (p_video_id IS NULL OR ve.video_id = p_video_id)
                  AND ve.view_day BETWEEN v_from AND v_to
            ) t
        )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.r1tube_channel_analytics(UUID, DATE, DATE, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.r1tube_channel_analytics(UUID, DATE, DATE, UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
