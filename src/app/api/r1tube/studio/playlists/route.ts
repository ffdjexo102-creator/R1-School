import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { createPlaylistSchema } from '@/lib/r1tube/validation';
import { requireStudio, toStudioPlaylist } from '@/lib/r1tube/studio';
import type { PlaylistRow } from '@/lib/r1tube/types';

export const runtime = 'nodejs';

/**
 * GET /api/r1tube/studio/playlists — the creator's own playlists.
 * RLS already scopes this to `owner_id = auth.uid()`; the explicit filter
 * keeps the intent obvious and independent of the policy.
 */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const studio = await requireStudio();
  if (!studio.ok) return studio.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-studio-playlists',
    limit: 120,
    windowMs: 60_000,
    userId: studio.userId,
  });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('r1tube_playlists')
    .select('*')
    .eq('owner_id', studio.userId)
    .order('updated_at', { ascending: false });

  if (error) return NextResponse.json({ error: 'Could not list playlists.' }, { status: 500 });
  return NextResponse.json({ playlists: ((data ?? []) as PlaylistRow[]).map(toStudioPlaylist) });
}

/** POST /api/r1tube/studio/playlists — create an empty playlist. */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const studio = await requireStudio();
  if (!studio.ok) return studio.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-studio-playlists-write',
    limit: 30,
    windowMs: 60_000,
    userId: studio.userId,
  });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const parsed = createPlaylistSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'invalid_input',
        details: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      },
      { status: 400 }
    );
  }

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('r1tube_playlists')
    .insert({
      owner_id: studio.userId,
      title: parsed.data.title,
      description: parsed.data.description,
      visibility: parsed.data.visibility,
    })
    .select('*')
    .single<PlaylistRow>();

  if (error || !data) {
    return NextResponse.json({ error: 'Could not create the playlist.' }, { status: 500 });
  }
  return NextResponse.json({ playlist: toStudioPlaylist(data) }, { status: 201 });
}
