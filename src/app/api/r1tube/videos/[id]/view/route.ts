import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { recordViewSchema } from '@/lib/r1tube/validation';
import { resolveViewer, resolveViewerAccess, rpcErrorResponse } from '@/lib/r1tube/server';
import type { VideoRow } from '@/lib/r1tube/types';

export const runtime = 'nodejs';

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/r1tube/videos/[id]/view — record playback progress.
 *
 * The client reports seconds watched; the SERVER decides qualification using
 * the same rule the DB enforces (floor 10s, 25% share, 60s cap), and only
 * after confirming the viewer was actually entitled to play the video.
 * Deduplication per viewer per UTC day happens in SQL (UNIQUE index), so a
 * refresh loop cannot farm views. The owner's own plays never count.
 */
export async function POST(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-view',
    limit: 120,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const parsed = recordViewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_watch_seconds' }, { status: 400 });
  }

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('r1tube_videos')
    .select('*')
    .eq('id', params.id)
    .maybeSingle<VideoRow>();

  if (error || !data || data.status !== 'published') {
    return NextResponse.json({ error: 'video_not_found' }, { status: 404 });
  }

  const access = await resolveViewerAccess(data, viewer.viewer);
  if (!access.allowed) {
    return NextResponse.json({ error: 'purchase_required' }, { status: 402 });
  }

  const { data: result, error: rpcError } = await supabase.rpc('r1tube_record_view', {
    p_video_id: params.id,
    p_watch_seconds: Math.floor(parsed.data.watchSeconds),
  });

  if (rpcError) return rpcErrorResponse(rpcError, 'Could not record the view.');
  return NextResponse.json(result);
}
