import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { requireAuth } from '@/lib/auth/rbac';

export const runtime = 'nodejs';

type Params = { params: Promise<{ id: string }> };

/**
 * DELETE /api/r1tube/comments/[id] — remove a comment.
 *
 * Three roles may do it, mirroring the RLS `USING` clause exactly: the author,
 * the owner of the video the comment sits on, and an admin. The check is
 * repeated here (rather than relying on RLS alone) so the caller gets a
 * precise 403 instead of a silent no-op delete.
 */
export async function DELETE(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-comment-delete',
    limit: 60,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();
  const { data: comment } = await supabase
    .from('r1tube_comments')
    .select('id, video_id, user_id')
    .eq('id', params.id)
    .maybeSingle();

  // Missing, or not visible to this caller under RLS.
  if (!comment) return NextResponse.json({ error: 'comment_not_found' }, { status: 404 });

  const isAdmin = auth.roles.includes('admin');
  if (!isAdmin && comment.user_id !== auth.user.id) {
    const { data: video } = await supabase
      .from('r1tube_videos')
      .select('owner_id')
      .eq('id', comment.video_id)
      .maybeSingle();
    if (!video || video.owner_id !== auth.user.id) {
      return NextResponse.json({ error: 'forbidden' }, { status: 403 });
    }
  }

  const { error } = await supabase.from('r1tube_comments').delete().eq('id', params.id);
  if (error) return NextResponse.json({ error: 'Could not delete the comment.' }, { status: 500 });

  return NextResponse.json({ ok: true });
}
