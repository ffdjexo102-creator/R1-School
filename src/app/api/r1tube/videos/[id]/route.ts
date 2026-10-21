import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { updateVideoSchema } from '@/lib/r1tube/validation';
import {
  resolveViewer,
  resolveViewerAccess,
  resolvePersonalFlags,
  loadOwnedVideo,
  mintThumbnailUrl,
  toPublicVideo,
  toStudioVideo,
  dbErrorResponse,
} from '@/lib/r1tube/server';
import type { VideoRow } from '@/lib/r1tube/types';

export const runtime = 'nodejs';

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/r1tube/videos/[id] — detail.
 * Students get the public projection plus a server-resolved access verdict;
 * the owner and admins get the Studio projection (status, rejection reason).
 */
export async function GET(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-detail',
    limit: 120,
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

  // RLS hides rows the caller may not see — indistinguishable from missing.
  if (error || !data) {
    return NextResponse.json({ error: 'video_not_found' }, { status: 404 });
  }

  const isOwner = data.owner_id === viewer.viewer.userId;
  const isStudioViewer = isOwner || viewer.viewer.isAdmin;

  // Every viewer gets the same public-shaped payload (title, channel, access,
  // personal flags, playable). Owner/admin additionally receive the Studio
  // projection — so opening your own video from Studio renders the player
  // instead of a false "unavailable" state.
  const access = isStudioViewer
    ? ({ allowed: true, reason: isOwner ? 'allowed_owner' : 'allowed_admin' } as const)
    : await resolveViewerAccess(data, viewer.viewer);
  const flags = await resolvePersonalFlags(viewer.viewer.userId, [data.id]);
  const personal = flags.get(data.id);
  const thumbnailUrl = await mintThumbnailUrl(data);
  const { data: profile } = await supabase
    .from('profiles')
    .select('display_name, username')
    .eq('id', data.owner_id)
    .maybeSingle();

  const publicVideo = toPublicVideo(
    data,
    profile?.display_name || profile?.username || null,
    thumbnailUrl,
    access,
    personal
  );

  if (isStudioViewer) {
    return NextResponse.json({ video: publicVideo, studio: toStudioVideo(data), isStudio: true, playable: true });
  }

  return NextResponse.json({ video: publicVideo, playable: access.allowed });
}

/** PATCH /api/r1tube/videos/[id] — owner edits metadata (RLS column grant). */
export async function PATCH(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-edit',
    limit: 60,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  const owned = await loadOwnedVideo(params.id, viewer.viewer);
  if (!owned.ok) {
    return NextResponse.json({ error: owned.code }, { status: owned.status });
  }

  const body = await req.json().catch(() => null);
  const parsed = updateVideoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'invalid_input', details: parsed.error.issues.map((i) => i.message) },
      { status: 400 }
    );
  }

  const patch: Record<string, unknown> = {};
  const input = parsed.data;
  if (input.title !== undefined) patch.title = input.title;
  if (input.description !== undefined) patch.description = input.description;
  if (input.subject !== undefined) patch.subject = input.subject;
  if (input.educationLevel !== undefined) patch.education_level = input.educationLevel;
  if (input.accessMode !== undefined) patch.access_mode = input.accessMode;
  if (input.durationSeconds !== undefined) patch.duration_seconds = input.durationSeconds;
  if (input.priceCents !== undefined) patch.price_cents = input.priceCents;

  // Switching to free must zero the price so no paid row is left behind.
  if (input.accessMode === 'free') patch.price_cents = 0;
  if (input.accessMode === 'paid' && input.priceCents === undefined && owned.row.price_cents === 0) {
    return NextResponse.json({ error: 'price_required' }, { status: 400 });
  }

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('r1tube_videos')
    .update(patch)
    .eq('id', params.id)
    .select('*')
    .single<VideoRow>();

  if (error || !data) {
    return dbErrorResponse(error, 'Could not update the video.');
  }
  return NextResponse.json({ video: toStudioVideo(data) });
}

/**
 * DELETE /api/r1tube/videos/[id] — owner removes their own video.
 * A hard delete is refused (409) once purchases or views reference it; the
 * caller should archive through moderation instead, so financial history is
 * never destroyed.
 */
export async function DELETE(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-delete',
    limit: 10,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  const owned = await loadOwnedVideo(params.id, viewer.viewer);
  if (!owned.ok) {
    return NextResponse.json({ error: owned.code }, { status: owned.status });
  }

  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from('r1tube_videos').delete().eq('id', params.id);
  if (error) {
    // FK RESTRICT from purchases — financial history must stay. Only that
    // specific conflict is a 409; anything else is a real server failure.
    if (error.code === '23503') {
      return NextResponse.json(
        { error: 'video_has_history', message: 'This video has purchases and cannot be deleted.' },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: 'Could not delete the video.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
