import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { updatePlaylistSchema } from '@/lib/r1tube/validation';
import { requireStudio, loadPlaylistDetail, toStudioPlaylist } from '@/lib/r1tube/studio';
import type { PlaylistRow } from '@/lib/r1tube/types';

export const runtime = 'nodejs';
type Params = { params: Promise<{ id: string }> };

async function guard(req: NextRequest, id: string) {
  const studio = await requireStudio();
  if (!studio.ok) return { studio: null, response: studio.response };
  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-studio-playlist',
    limit: 120,
    windowMs: 60_000,
    userId: studio.userId,
  });
  if (limited.response) return { studio: null, response: limited.response };
  const supabase = createServerSupabaseClient();
  const { data } = await supabase
    .from('r1tube_playlists')
    .select('id, owner_id')
    .eq('id', id)
    .maybeSingle<{ id: string; owner_id: string }>();
  // RLS hides other creators' private playlists, so this is a 404 for them.
  if (!data || data.owner_id !== studio.userId) {
    return { studio: null, response: NextResponse.json({ error: 'playlist_not_found' }, { status: 404 }) };
  }
  return { studio, supabase, response: null as NextResponse | null };
}

/** GET /api/r1tube/studio/playlists/[id] — playlist plus its ordered items. */
export async function GET(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const { response } = await guard(req, params.id);
  if (response) return response;

  try {
    const detail = await loadPlaylistDetail(params.id);
    if (!detail) return NextResponse.json({ error: 'playlist_not_found' }, { status: 404 });
    return NextResponse.json({ playlist: detail });
  } catch {
    return NextResponse.json({ error: 'Could not load the playlist.' }, { status: 500 });
  }
}

/** PATCH /api/r1tube/studio/playlists/[id] — title / description / visibility. */
export async function PATCH(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const { studio, supabase, response } = await guard(req, params.id);
  if (response) return response;
  if (!studio || !supabase) return NextResponse.json({ error: 'forbidden' }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = updatePlaylistSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'invalid_input', details: parsed.error.issues.map((i) => i.message) },
      { status: 400 }
    );
  }

  const patch: Record<string, unknown> = {};
  if (parsed.data.title !== undefined) patch.title = parsed.data.title;
  if (parsed.data.description !== undefined) patch.description = parsed.data.description;
  if (parsed.data.visibility !== undefined) patch.visibility = parsed.data.visibility;

  const { data, error } = await supabase
    .from('r1tube_playlists')
    .update(patch)
    .eq('id', params.id)
    .select('*')
    .single<PlaylistRow>();
  if (error || !data) {
    return NextResponse.json({ error: 'Could not update the playlist.' }, { status: 500 });
  }
  return NextResponse.json({ playlist: toStudioPlaylist(data) });
}

/**
 * DELETE /api/r1tube/studio/playlists/[id] — remove the playlist.
 * Items cascade in the database; the videos themselves are untouched.
 */
export async function DELETE(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const { supabase, response } = await guard(req, params.id);
  if (response) return response;
  if (!supabase) return NextResponse.json({ error: 'forbidden' }, { status: 403 });

  const { error } = await supabase.from('r1tube_playlists').delete().eq('id', params.id);
  if (error) return NextResponse.json({ error: 'Could not delete the playlist.' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
