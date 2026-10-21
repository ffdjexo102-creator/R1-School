import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { resolveViewer, projectVideoComments } from '@/lib/r1tube/server';
import { createCommentSchema } from '@/lib/r1tube/validation';

export const runtime = 'nodejs';

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/r1tube/videos/[id]/comments — the discussion under one video.
 * Only a viewer who can already see the video gets here: the inner
 * `r1tube_videos` lookup runs under the caller's own RLS, so an unpublished
 * video is a 404, never a leaked comment thread.
 */
export async function GET(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-comments',
    limit: 120,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();
  const { data: video } = await supabase
    .from('r1tube_videos')
    .select('*')
    .eq('id', params.id)
    .maybeSingle();
  if (!video) return NextResponse.json({ error: 'video_not_found' }, { status: 404 });

  const comments = await projectVideoComments(video, viewer.viewer);
  const { data: settings } = await supabase
    .from('r1tube_channel_settings')
    .select('allow_comments')
    .eq('teacher_id', video.owner_id)
    .maybeSingle();

  return NextResponse.json({
    comments,
    canComment: settings ? settings.allow_comments !== false : true,
  });
}

/**
 * POST /api/r1tube/videos/[id]/comments — leave a comment.
 * The column-level rules live in the RLS `WITH CHECK` (author must be the
 * caller, video must be published); this route adds the per-channel comment
 * switch, length validation and the rate limit on top.
 */
export async function POST(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-comment-create',
    limit: 20,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();

  // RLS decides visibility: a draft someone else owns is simply not returned,
  // which collapses to the same 404 the GET above would give.
  const { data: video } = await supabase
    .from('r1tube_videos')
    .select('*')
    .eq('id', params.id)
    .maybeSingle();
  if (!video) return NextResponse.json({ error: 'video_not_found' }, { status: 404 });
  if (video.status !== 'published') {
    return NextResponse.json({ error: 'video_not_published' }, { status: 409 });
  }

  const { data: settings } = await supabase
    .from('r1tube_channel_settings')
    .select('allow_comments')
    .eq('teacher_id', video.owner_id)
    .maybeSingle();
  if (settings && settings.allow_comments === false) {
    return NextResponse.json({ error: 'comments_disabled' }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = createCommentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'invalid_input', details: parsed.error.issues.map((i) => i.message) },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from('r1tube_comments')
    .insert({
      video_id: params.id,
      user_id: viewer.viewer.userId,
      body: parsed.data.body,
    })
    .select('*')
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'Could not post the comment.' }, { status: 500 });
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('display_name, username')
    .eq('id', viewer.viewer.userId)
    .maybeSingle();

  return NextResponse.json(
    {
      comment: {
        id: data.id,
        videoId: data.video_id,
        body: data.body,
        createdAt: data.created_at,
        authorId: data.user_id,
        authorName: profile?.display_name || profile?.username || null,
        canDelete: true,
      },
    },
    { status: 201 }
  );
}
