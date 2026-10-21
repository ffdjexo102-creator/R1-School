import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { resolveViewer, loadOwnedVideo, toStudioVideo, rpcErrorResponse } from '@/lib/r1tube/server';
import type { VideoRow } from '@/lib/r1tube/types';

export const runtime = 'nodejs';

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/r1tube/videos/[id]/submit — teacher sends a draft to review.
 * All state transitions live in the SECURITY DEFINER function, so a teacher
 * can never move their own video straight to `published`.
 */
export async function POST(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-submit',
    limit: 20,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  const owned = await loadOwnedVideo(params.id, viewer.viewer);
  if (!owned.ok) {
    return NextResponse.json({ error: owned.code }, { status: owned.status });
  }

  // Cheap pre-checks so the common mistakes get a friendly 400 before the RPC.
  if (owned.row.media_kind === 'hosted' && (owned.row.processing_state !== 'ready' || !owned.row.storage_key)) {
    return NextResponse.json({ error: 'no_media' }, { status: 400 });
  }
  if (owned.row.media_kind === 'external' && (!owned.row.external_id || !owned.row.external_provider)) {
    return NextResponse.json({ error: 'no_media' }, { status: 400 });
  }
  if (owned.row.access_mode === 'paid' && (owned.row.price_cents < 100 || owned.row.price_cents > 1000)) {
    return NextResponse.json({ error: 'price_out_of_range' }, { status: 400 });
  }

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.rpc('r1tube_submit_video', {
    p_video_id: params.id,
  });

  if (error) return rpcErrorResponse(error, 'Could not submit the video.');

  const { data: updated } = await supabase
    .from('r1tube_videos')
    .select('*')
    .eq('id', params.id)
    .maybeSingle<VideoRow>();

  return NextResponse.json({ ok: true, result: data, video: updated ? toStudioVideo(updated) : null });
}
