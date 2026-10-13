-- Fix r1tube_channel_analytics: `v_to - v_from` is integer days, so
-- `> INTERVAL '365 days'` fails with "operator does not exist: integer > interval".
-- Compare as integer days (or add the interval to a date instead).
-- Regression: GET /api/r1tube/studio/analytics returned 500 for every range.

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
    v_from := COALESCE(p_from, v_to - 27)::DATE;
    IF v_from > v_to THEN
        v_from := v_to - 27;
    END IF;
    -- A 365-day ceiling keeps a single request bounded no matter what the
    -- client asks for; the UI only offers 7/28/90/365.
    -- NOTE: DATE - DATE is integer days; do not compare that to INTERVAL.
    IF (v_to - v_from) > 365 THEN
        v_from := v_to - 365;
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
