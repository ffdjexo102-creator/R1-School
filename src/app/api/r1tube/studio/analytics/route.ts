import { NextRequest, NextResponse } from 'next/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { analyticsQuerySchema } from '@/lib/r1tube/validation';
import { requireStudio, buildAnalytics } from '@/lib/r1tube/studio';

export const runtime = 'nodejs';

/**
 * GET /api/r1tube/studio/analytics?days=28&videoId=&to=
 *
 * Real, aggregated view events for the caller's own channel. `viewer_id` never
 * leaves Postgres (the RPC is SECURITY DEFINER and returns counts only), and
 * `previous` carries the immediately preceding window so the comparison the
 * UI shows is measured, not invented.
 */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const studio = await requireStudio();
  if (!studio.ok) return studio.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-studio-analytics',
    limit: 60,
    windowMs: 60_000,
    userId: studio.userId,
  });
  if (limited.response) return limited.response;

  const parsed = analyticsQuerySchema.safeParse({
    days: req.nextUrl.searchParams.get('days') ?? undefined,
    videoId: req.nextUrl.searchParams.get('videoId') ?? undefined,
    to: req.nextUrl.searchParams.get('to') ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_query' }, { status: 400 });
  }

  // Narrowing to one video is only meaningful for the caller's own video.
  if (parsed.data.videoId) {
    const { createServerSupabaseClient } = await import('@/lib/supabase/server');
    const supabase = createServerSupabaseClient();
    const { data } = await supabase
      .from('r1tube_videos')
      .select('id')
      .eq('id', parsed.data.videoId)
      .eq('owner_id', studio.userId)
      .maybeSingle();
    if (!data) return NextResponse.json({ error: 'video_not_found' }, { status: 404 });
  }

  try {
    const analytics = await buildAnalytics(studio.userId, parsed.data);
    return NextResponse.json(analytics);
  } catch {
    return NextResponse.json({ error: 'Could not load analytics.' }, { status: 500 });
  }
}
