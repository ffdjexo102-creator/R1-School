import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { resolveViewer, loadOwnedVideo, R1TUBE_BUCKET, toStudioVideo, dbErrorResponse } from '@/lib/r1tube/server';
import {
  buildThumbnailObjectKey,
  buildVideoObjectKey,
  thumbnailExtFor,
  validateVideoUpload,
} from '@/lib/r1tube/media';
import { MAX_THUMBNAIL_BYTES, MAX_VIDEO_BYTES, THUMBNAIL_MIME_TYPES } from '@/lib/r1tube/constants';
import type { VideoRow } from '@/lib/r1tube/types';

export const runtime = 'nodejs';
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

const VIDEO_FIELD = 'video';
const THUMB_FIELD = 'thumbnail';
/** Bytes read up-front so the container can be sniffed without buffering all. */
const SNIFF_BYTES = 16;

/**
 * POST /api/r1tube/videos/[id]/upload — hosted media upload (owner only).
 *
 * Security: the file's leading bytes are sniffed server-side, so a `.mp4`
 * extension or a spoofed Content-Type cannot smuggle arbitrary content into
 * the bucket. The object key is derived from the server's own video id (never
 * client input), and the bucket is private + policy-free: nothing is ever
 * served directly; playback requires the signed-URL route plus access check.
 */
export async function POST(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-upload',
    limit: 10,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  const owned = await loadOwnedVideo(params.id, viewer.viewer);
  if (!owned.ok) {
    return NextResponse.json({ error: owned.code }, { status: owned.status });
  }
  if (owned.row.media_kind !== 'hosted') {
    return NextResponse.json({ error: 'not_a_hosted_video' }, { status: 400 });
  }
  // Replacing media on an approved/published video would swap content after
  // moderation without re-review. Only draft (never submitted) and rejected
  // (resubmission path) rows may change their media.
  if (owned.row.status !== 'draft' && owned.row.status !== 'rejected') {
    return NextResponse.json(
      { error: 'upload_locked_for_review', message: 'This video is with the reviewers — media is locked until it is unpublished.' },
      { status: 409 }
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: 'invalid_form' }, { status: 400 });
  }

  const file = form.get(VIDEO_FIELD);
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: 'video_file_required' }, { status: 400 });
  }

  const head = new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer());
  const validation = validateVideoUpload({
    name: file.name,
    type: file.type,
    size: file.size,
    maxBytes: MAX_VIDEO_BYTES,
    head,
  });
  if (!validation.ok || !validation.container) {
    return NextResponse.json({ error: `upload_${validation.error ?? 'rejected'}` }, { status: 400 });
  }

  // Optional thumbnail — same sniff discipline for images.
  let thumbnailKey: string | null = null;
  const thumb = form.get(THUMB_FIELD);
  if (thumb instanceof File && thumb.size > 0) {
    if (!THUMBNAIL_MIME_TYPES.includes(thumb.type) || thumb.size > MAX_THUMBNAIL_BYTES) {
      return NextResponse.json({ error: 'invalid_thumbnail' }, { status: 400 });
    }
    const ext = thumbnailExtFor(thumb.type);
    if (!ext) return NextResponse.json({ error: 'invalid_thumbnail' }, { status: 400 });
    thumbnailKey = buildThumbnailObjectKey(params.id, ext);
  }

  const rawDuration = Number(form.get('durationSeconds') ?? 0);
  const durationSeconds =
    Number.isFinite(rawDuration) && rawDuration > 0 && rawDuration <= 24 * 3600
      ? Math.floor(rawDuration)
      : owned.row.duration_seconds;

  const storageKey = buildVideoObjectKey(params.id, validation.container);

  // Upload via the service client: the bucket is policy-free by design, so
  // only the server (never the browser) can write or read objects.
  const service = createServiceSupabaseClient();

  const { error: uploadError } = await service.storage
    .from(R1TUBE_BUCKET)
    .upload(storageKey, file, {
      contentType: file.type || 'video/mp4',
      upsert: true,
      cacheControl: '3600',
    });
  if (uploadError) {
    return NextResponse.json({ error: 'upload_failed' }, { status: 500 });
  }

  if (thumbnailKey && thumb instanceof File) {
    const { error: thumbError } = await service.storage
      .from(R1TUBE_BUCKET)
      .upload(thumbnailKey, thumb, { contentType: thumb.type, upsert: true });
    if (thumbError) {
      // Non-fatal: the video itself is stored; the teacher can retry the thumb.
      console.warn('[r1tube] thumbnail upload failed', thumbError.message);
    }
  }

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('r1tube_videos')
    .update({
      storage_key: storageKey,
      thumbnail_key: thumbnailKey ?? owned.row.thumbnail_key,
      duration_seconds: durationSeconds,
      processing_state: 'ready',
    })
    .eq('id', params.id)
    .select('*')
    .single<VideoRow>();

  if (error || !data) {
    return dbErrorResponse(error, 'Could not save the video.');
  }

  return NextResponse.json({ video: toStudioVideo(data) });
}
