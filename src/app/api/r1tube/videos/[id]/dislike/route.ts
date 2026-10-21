import { NextRequest, NextResponse } from 'next/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { resolveViewer } from '@/lib/r1tube/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { videoIdSchema } from '@/lib/r1tube/validation';

export const runtime = 'nodejs';

type Params = { params: Promise<{ id: string }> };

async function reactionCounts(supabase: ReturnType<typeof createServerSupabaseClient>, videoId: string) {
  const { data: video } = await supabase
    .from('r1tube_videos')
    .select('like_count, dislike_count')
    .eq('id', videoId)
    .maybeSingle();
  return { likeCount: video?.like_count ?? 0, dislikeCount: video?.dislike_count ?? 0 };
}

/**
 * POST /api/r1tube/videos/[id]/dislike — the other half of the exclusive
 * reaction pair: disliking clears any like. Same race-safe ON CONFLICT
 * DO NOTHING insert as the like route.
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
    namespace: 'r1tube-dislike',
    limit: 30,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();

  const { data: existing } = await supabase
    .from('r1tube_dislikes')
    .select('video_id')
    .eq('video_id', params.id)
    .eq('user_id', viewer.viewer.userId)
    .maybeSingle();

  let disliked: boolean;
  if (existing) {
    const { error } = await supabase
      .from('r1tube_dislikes')
      .delete()
      .eq('video_id', params.id)
      .eq('user_id', viewer.viewer.userId);
    if (error) return NextResponse.json({ error: 'Could not update the dislike.' }, { status: 500 });
    disliked = false;
  } else {
    // Exclusive reactions: disliking clears any like first.
    await supabase
      .from('r1tube_likes')
      .delete()
      .eq('video_id', params.id)
      .eq('user_id', viewer.viewer.userId);

    const { error } = await supabase
      .from('r1tube_dislikes')
      .upsert(
        { video_id: params.id, user_id: viewer.viewer.userId },
        { onConflict: 'video_id,user_id', ignoreDuplicates: true }
      );
    if (error) return NextResponse.json({ error: 'video_not_found' }, { status: 404 });
    disliked = true;
  }

  const counts = await reactionCounts(supabase, params.id);
  return NextResponse.json({ liked: false, disliked, ...counts });
}

/** DELETE /api/r1tube/videos/[id]/dislike — explicit undo (idempotent). */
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
    namespace: 'r1tube-dislike',
    limit: 30,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();
  await supabase
    .from('r1tube_dislikes')
    .delete()
    .eq('video_id', params.id)
    .eq('user_id', viewer.viewer.userId);

  const counts = await reactionCounts(supabase, params.id);
  return NextResponse.json({ liked: false, disliked: false, ...counts });
}
