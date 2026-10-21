import { NextRequest, NextResponse } from 'next/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { resolveViewer } from '@/lib/r1tube/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { videoIdSchema } from '@/lib/r1tube/validation';

export const runtime = 'nodejs';

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/r1tube/videos/[id]/save — toggle "Watch later".
 * Personal-library rows are strictly per-user (RLS); nothing here can read or
 * touch another student's list. Only published videos can be saved, and the
 * insert is ON CONFLICT DO NOTHING so a double-click can never 404.
 */
export async function POST(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  if (!videoIdSchema.safeParse(params.id).success) {
    return NextResponse.json({ error: 'video_not_found' }, { status: 404 });
  }

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-save',
    limit: 30,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();

  const { data: existing } = await supabase
    .from('r1tube_saves')
    .select('video_id')
    .eq('video_id', params.id)
    .eq('user_id', viewer.viewer.userId)
    .maybeSingle();

  let saved: boolean;
  if (existing) {
    const { error } = await supabase
      .from('r1tube_saves')
      .delete()
      .eq('video_id', params.id)
      .eq('user_id', viewer.viewer.userId);
    if (error) return NextResponse.json({ error: 'Could not update the list.' }, { status: 500 });
    saved = false;
  } else {
    // Saving is a public-library act: only published videos qualify. This
    // also makes the FK violation impossible in normal flow.
    const { data: video } = await supabase
      .from('r1tube_videos')
      .select('id, status')
      .eq('id', params.id)
      .maybeSingle();
    if (!video || video.status !== 'published') {
      return NextResponse.json({ error: 'video_not_found' }, { status: 404 });
    }

    const { error } = await supabase.from('r1tube_saves').upsert(
      { video_id: params.id, user_id: viewer.viewer.userId },
      { onConflict: 'video_id,user_id', ignoreDuplicates: true }
    );
    if (error) return NextResponse.json({ error: 'video_not_found' }, { status: 404 });
    saved = true;
  }

  return NextResponse.json({ saved });
}

/** DELETE /api/r1tube/videos/[id]/save — remove from Watch later (idempotent). */
export async function DELETE(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  if (!videoIdSchema.safeParse(params.id).success) {
    return NextResponse.json({ error: 'video_not_found' }, { status: 404 });
  }

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-save',
    limit: 30,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();
  await supabase
    .from('r1tube_saves')
    .delete()
    .eq('video_id', params.id)
    .eq('user_id', viewer.viewer.userId);

  return NextResponse.json({ saved: false });
}
