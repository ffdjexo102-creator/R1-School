import { NextRequest, NextResponse } from 'next/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { resolveViewer } from '@/lib/r1tube/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { videoIdSchema } from '@/lib/r1tube/validation';

export const runtime = 'nodejs';

type Params = { params: Promise<{ id: string; commentId: string }> };

/**
 * DELETE /api/r1tube/videos/[id]/comments/[commentId] — remove a comment.
 * RLS allows the author, the video's owner (channel moderation) and admins;
 * a row the caller may not delete simply does not match, so this reports 404
 * without leaking whether the comment exists.
 */
export async function DELETE(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  if (
    !videoIdSchema.safeParse(params.id).success ||
    !videoIdSchema.safeParse(params.commentId).success
  ) {
    return NextResponse.json({ error: 'comment_not_found' }, { status: 404 });
  }

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-comments-delete',
    limit: 30,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('r1tube_comments')
    .delete()
    .eq('id', params.commentId)
    .eq('video_id', params.id)
    .select('id');
  if (error) return NextResponse.json({ error: 'Could not delete the comment.' }, { status: 500 });
  if (!data || data.length === 0) {
    return NextResponse.json({ error: 'comment_not_found' }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
