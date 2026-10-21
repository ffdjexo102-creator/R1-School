import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { statusForReason, errorCodeForReason } from '@/lib/r1tube/access';
import {
  resolveViewer,
  resolveViewerAccess,
  mintPlaybackUrl,
  externalEmbedUrlFor,
} from '@/lib/r1tube/server';
import type { VideoRow } from '@/lib/r1tube/types';

export const runtime = 'nodejs';

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/r1tube/videos/[id]/playback — the ONLY way to obtain media.
 *
 * Hosted videos: a short-lived signed URL minted after the server confirms
 * the viewer's plan or purchase (never from the client's claims).
 * External videos: the privacy-enhanced embed URL, built server-side from
 * the validated provider id.
 *
 * The URL is intentionally short-lived (15 min): a leaked link expires, and
 * entitlement is re-checked on every request.
 */
export async function GET(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-playback',
    limit: 60,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('r1tube_videos')
    .select('*')
    .eq('id', params.id)
    .maybeSingle<VideoRow>();

  if (error || !data) {
    return NextResponse.json({ error: 'video_not_found' }, { status: 404 });
  }

  const access = await resolveViewerAccess(data, viewer.viewer);
  if (!access.allowed) {
    return NextResponse.json(
      { error: errorCodeForReason(access.reason) ?? 'forbidden', reason: access.reason },
      { status: statusForReason(access.reason) }
    );
  }

  if (data.media_kind === 'external') {
    const embedUrl = externalEmbedUrlFor(data);
    if (!embedUrl) {
      return NextResponse.json({ error: 'video_unavailable' }, { status: 404 });
    }
    return NextResponse.json({ kind: 'external', embedUrl, reason: access.reason });
  }

  if (data.processing_state !== 'ready' || !data.storage_key) {
    return NextResponse.json({ error: 'video_unavailable' }, { status: 404 });
  }

  const playbackUrl = await mintPlaybackUrl(data);
  if (!playbackUrl) {
    return NextResponse.json({ error: 'video_unavailable' }, { status: 500 });
  }

  return NextResponse.json({ kind: 'hosted', playbackUrl, reason: access.reason });
}
