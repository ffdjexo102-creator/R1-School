import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { reorderPlaylistSchema } from '@/lib/r1tube/validation';
import { requireStudio, playlistErrorResponse, loadPlaylistDetail } from '@/lib/r1tube/studio';

export const runtime = 'nodejs';
type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/r1tube/studio/playlists/[id]/reorder — apply a complete new
 * ordering. The body must be a permutation of exactly the playlist's current
 * items; the SECURITY DEFINER RPC validates that before touching a row, and
 * the deferred unique constraint lets positions move in one transaction.
 */
export async function POST(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const studio = await requireStudio();
  if (!studio.ok) return studio.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-playlist-reorder',
    limit: 30,
    windowMs: 60_000,
    userId: studio.userId,
  });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();
  const { data: playlist } = await supabase
    .from('r1tube_playlists')
    .select('id, owner_id')
    .eq('id', params.id)
    .maybeSingle<{ id: string; owner_id: string }>();
  if (!playlist || playlist.owner_id !== studio.userId) {
    return NextResponse.json({ error: 'playlist_not_found' }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = reorderPlaylistSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'invalid_input', details: parsed.error.issues.map((i) => i.message) },
      { status: 400 }
    );
  }

  const { data, error } = await supabase.rpc('r1tube_reorder_playlist', {
    p_playlist_id: params.id,
    p_video_ids: parsed.data.videoIds,
  });
  if (error) return playlistErrorResponse(error);

  const detail = await loadPlaylistDetail(params.id);
  return NextResponse.json({ result: data, playlist: detail });
}
