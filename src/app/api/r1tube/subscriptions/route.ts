import { NextRequest, NextResponse } from 'next/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { resolveViewer, projectPublishedVideos } from '@/lib/r1tube/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { DEFAULT_PAGE_SIZE } from '@/lib/r1tube/constants';
import type { VideoRow } from '@/lib/r1tube/types';

export const runtime = 'nodejs';

/**
 * GET /api/r1tube/subscriptions — newest published videos from every teacher
 * the viewer is subscribed to. Subscriptions and rows both come from the
 * database (RLS); the client never supplies the teacher list.
 */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-subs-feed',
    limit: 60,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  const pageSize = Math.min(
    48,
    Math.max(1, Number(req.nextUrl.searchParams.get('limit') ?? DEFAULT_PAGE_SIZE) || DEFAULT_PAGE_SIZE)
  );
  const page = Math.max(1, Number(req.nextUrl.searchParams.get('page') ?? '1') || 1);

  const supabase = createServerSupabaseClient();

  const { data: subs } = await supabase
    .from('r1tube_subscriptions')
    .select('teacher_id')
    .eq('subscriber_id', viewer.viewer.userId);

  const teacherIds = (subs ?? []).map((s) => s.teacher_id);
  if (teacherIds.length === 0) {
    return NextResponse.json({ videos: [], page, pageSize, hasMore: false, teacherCount: 0 });
  }

  // Fetch one extra row so hasMore is exact.
  const { data, error } = await supabase
    .from('r1tube_videos')
    .select('*')
    .eq('status', 'published')
    .in('owner_id', teacherIds)
    .order('published_at', { ascending: false })
    .range((page - 1) * pageSize, page * pageSize);

  if (error) return NextResponse.json({ error: 'Could not load the feed.' }, { status: 500 });

  const all = (data ?? []) as VideoRow[];
  const hasMore = all.length > pageSize;
  const rows = hasMore ? all.slice(0, pageSize) : all;
  const videos = await projectPublishedVideos(rows, viewer.viewer);

  return NextResponse.json({
    videos,
    page,
    pageSize,
    hasMore,
    teacherCount: teacherIds.length,
  });
}
