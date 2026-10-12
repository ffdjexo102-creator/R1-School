import { NextRequest, NextResponse } from 'next/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { resolveViewer, projectPublishedVideos } from '@/lib/r1tube/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { pageQuerySchema } from '@/lib/r1tube/validation';
import type { VideoRow } from '@/lib/r1tube/types';

export const runtime = 'nodejs';

const DEFAULT_PAGE_SIZE = 24;
/** Events fetched per request — enough headroom that dedup still fills a page. */
const EVENT_SCAN_LIMIT = 400;

/**
 * GET /api/r1tube/history — the viewer's own watch history, newest first.
 * Built from view events (one row per viewer+video+UTC day), so revisits on
 * later days collapse into the single most recent entry. Unpublished videos
 * drop out via RLS on the videos join. Paginated over the deduped list.
 */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-history',
    limit: 60,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  const rawPage = Number(req.nextUrl.searchParams.get('page') ?? '1');
  const rawLimit = Number(req.nextUrl.searchParams.get('limit') ?? String(DEFAULT_PAGE_SIZE));
  const parsed = pageQuerySchema.safeParse({
    page: Number.isFinite(rawPage) ? rawPage : 1,
    limit: Number.isFinite(rawLimit) ? rawLimit : DEFAULT_PAGE_SIZE,
  });
  if (!parsed.success) return NextResponse.json({ error: 'invalid_query' }, { status: 400 });
  const page = parsed.data.page ?? 1;
  const pageSize = parsed.data.limit ?? DEFAULT_PAGE_SIZE;

  const supabase = createServerSupabaseClient();

  const { data: events, error } = await supabase
    .from('r1tube_view_events')
    .select('video_id, watch_seconds, created_at')
    .eq('viewer_id', viewer.viewer.userId)
    .order('created_at', { ascending: false })
    .limit(EVENT_SCAN_LIMIT);

  if (error) return NextResponse.json({ error: 'Could not load history.' }, { status: 500 });

  // De-duplicate by video, keeping the most recent event (already ordered),
  // THEN paginate — the old limit-before-dedup order silently dropped older
  // distinct videos once a viewer re-watched anything.
  const seen = new Set<string>();
  const deduped: { video_id: string; watch_seconds: number; created_at: string }[] = [];
  for (const e of events ?? []) {
    if (seen.has(e.video_id)) continue;
    seen.add(e.video_id);
    deduped.push(e as { video_id: string; watch_seconds: number; created_at: string });
  }
  const start = (page - 1) * pageSize;
  const slice = deduped.slice(start, start + pageSize);
  const hasMore = deduped.length > start + pageSize;
  if (slice.length === 0) {
    return NextResponse.json({ entries: [], page, pageSize, hasMore: false });
  }

  const { data: videos, error: videoError } = await supabase
    .from('r1tube_videos')
    .select('*')
    .eq('status', 'published')
    .in('id', slice.map((e) => e.video_id));

  if (videoError) return NextResponse.json({ error: 'Could not load history.' }, { status: 500 });

  const byId = new Map((videos ?? []).map((v) => [v.id, v as VideoRow]));
  const rows = slice.flatMap((e) => {
    const row = byId.get(e.video_id);
    return row ? [{ row, watchedAt: e.created_at, watchSeconds: e.watch_seconds }] : [];
  });

  const projected = await projectPublishedVideos(
    rows.map((r) => r.row),
    viewer.viewer
  );
  const entriesOut = projected.map((video, i) => ({
    video,
    watchedAt: rows[i].watchedAt,
    watchSeconds: rows[i].watchSeconds,
  }));

  return NextResponse.json({ entries: entriesOut, page, pageSize, hasMore });
}
