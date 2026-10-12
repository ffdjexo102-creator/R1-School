import { NextRequest, NextResponse } from 'next/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { resolveViewer, projectPublishedVideos } from '@/lib/r1tube/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { pageQuerySchema } from '@/lib/r1tube/validation';
import type { VideoRow } from '@/lib/r1tube/types';

export const runtime = 'nodejs';

const DEFAULT_PAGE_SIZE = 24;

/**
 * GET /api/r1tube/saved — the viewer's Watch Later list, newest save first.
 * RLS restricts r1tube_saves to the caller's own rows. The save order is
 * re-applied after the video fetch (`.in()` does not preserve ordering).
 */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-saved',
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

  const { data: saves, error } = await supabase
    .from('r1tube_saves')
    .select('video_id')
    .eq('user_id', viewer.viewer.userId)
    .order('created_at', { ascending: false })
    .range((page - 1) * pageSize, page * pageSize);

  if (error) return NextResponse.json({ error: 'Could not load saved videos.' }, { status: 500 });

  const allSaves = (saves ?? []) as { video_id: string }[];
  const hasMore = allSaves.length > pageSize;
  const pageSaves = hasMore ? allSaves.slice(0, pageSize) : allSaves;
  if (pageSaves.length === 0) {
    return NextResponse.json({ videos: [], page, pageSize, hasMore: false });
  }

  const { data: videos, error: videoError } = await supabase
    .from('r1tube_videos')
    .select('*')
    .eq('status', 'published')
    .in('id', pageSaves.map((s) => s.video_id));

  if (videoError) return NextResponse.json({ error: 'Could not load saved videos.' }, { status: 500 });

  const byId = new Map(((videos ?? []) as VideoRow[]).map((v) => [v.id, v]));
  const ordered = pageSaves.flatMap((s) => {
    const row = byId.get(s.video_id);
    return row ? [row] : [];
  });

  const projected = await projectPublishedVideos(ordered, viewer.viewer);
  return NextResponse.json({ videos: projected, page, pageSize, hasMore });
}
