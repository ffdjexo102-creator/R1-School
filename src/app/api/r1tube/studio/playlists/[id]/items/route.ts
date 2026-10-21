import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { playlistItemSchema } from '@/lib/r1tube/validation';
import { requireStudio, playlistErrorResponse, loadPlaylistDetail } from '@/lib/r1tube/studio';

export const runtime = 'nodejs';
type Params = { params: Promise<{ id: string }> };

async function checkOwnership(userId: string, playlistId: string) {
  const supabase = createServerSupabaseClient();
  const { data } = await supabase
    .from('r1tube_playlists')
    .select('id, owner_id')
    .eq('id', playlistId)
    .maybeSingle<{ id: string; owner_id: string }>();
  return !!data && data.owner_id === userId ? supabase : null;
}

/**
 * POST /api/r1tube/studio/playlists/[id]/items — append one of the caller's
 * own videos. The SECURITY DEFINER RPC re-checks playlist ownership and video
 * ownership, so a forged videoId cannot file someone else's video away.
 */
export async function POST(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const studio = await requireStudio();
  if (!studio.ok) return studio.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-playlist-items',
    limit: 60,
    windowMs: 60_000,
    userId: studio.userId,
  });
  if (limited.response) return limited.response;

  const supabase = await checkOwnership(studio.userId, params.id);
  if (!supabase) return NextResponse.json({ error: 'playlist_not_found' }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = playlistItemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }

  const { data, error } = await supabase.rpc('r1tube_playlist_add', {
    p_playlist_id: params.id,
    p_video_id: parsed.data.videoId,
  });
  if (error) return playlistErrorResponse(error);

  const detail = await loadPlaylistDetail(params.id);
  return NextResponse.json({ result: data, playlist: detail });
}

/** DELETE /api/r1tube/studio/playlists/[id]/items — remove ?videoId=. */
export async function DELETE(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const studio = await requireStudio();
  if (!studio.ok) return studio.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-playlist-items',
    limit: 60,
    windowMs: 60_000,
    userId: studio.userId,
  });
  if (limited.response) return limited.response;

  const supabase = await checkOwnership(studio.userId, params.id);
  if (!supabase) return NextResponse.json({ error: 'playlist_not_found' }, { status: 404 });

  const videoId = req.nextUrl.searchParams.get('videoId') ?? '';
  const parsed = playlistItemSchema.safeParse({ videoId });
  if (!parsed.success) return NextResponse.json({ error: 'invalid_input' }, { status: 400 });

  const { data, error } = await supabase.rpc('r1tube_playlist_remove', {
    p_playlist_id: params.id,
    p_video_id: parsed.data.videoId,
  });
  if (error) return playlistErrorResponse(error);

  const detail = await loadPlaylistDetail(params.id);
  return NextResponse.json({ result: data, playlist: detail });
}
