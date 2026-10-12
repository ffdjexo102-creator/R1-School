-- 20261010000002_r1tube_view_threshold_cap.sql
--
-- CORRECTION to 20261010000001_r1tube.sql (already applied).
--
-- The view-qualification threshold was missing the documented 60-second cap,
-- so a 3-hour lecture would have required 27 minutes of playback before a
-- view could qualify. The intended rule — matching src/lib/r1tube/
-- qualification.ts, which is unit-tested against it — is:
--
--   threshold = LEAST( GREATEST(10s, 25% of duration), 60s, duration )
--
-- No view events exist yet (the feature is not wired to any client), so no
-- backfill of `qualified` or `eligible_view_count` is required.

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
    ON CONFLICT (video_id, viewer_id, view_day) DO NOTHING
    RETURNING true INTO v_inserted;

    IF v_inserted IS DISTINCT FROM TRUE THEN
        RETURN jsonb_build_object('ok', true, 'counted', false, 'reason', 'already_recorded');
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
