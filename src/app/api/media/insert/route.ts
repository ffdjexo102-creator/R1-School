import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { R1_FILE_BUCKET } from '@/lib/files/types';
import { mediaKindOf, mediaElementProps, validatePlayback } from '@/lib/files/media';
import { migratePresentation } from '@/lib/presentations/schema';
import { runPipeline } from '@/lib/presentations/agent/pipeline';
import { validatePresentation } from '@/lib/presentations/validator';

export const runtime = 'nodejs';

/**
 * POST /api/media/insert  { fileId, presentationId, slideId?, playback? }
 * Inserts an owned video/audio file as a `media-frame` element through the
 * SAME pipeline the agent uses (runPipeline + fenced save). No new document
 * mutation path.
 */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'r1-media-insert', limit: 30, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const fileId = typeof body?.fileId === 'string' ? body.fileId.trim() : '';
  const presentationId = typeof body?.presentationId === 'string' ? body.presentationId.trim() : '';
  if (!fileId || !presentationId) return NextResponse.json({ error: 'fileId and presentationId are required.' }, { status: 400 });

  const pb = validatePlayback(body?.playback);
  if (!pb.ok) return NextResponse.json({ error: pb.errors[0], errors: pb.errors }, { status: 400 });

  const supabase = createServerSupabaseClient();
  const { data: file } = await supabase
    .from('r1_files')
    .select('*')
    .eq('id', fileId)
    .eq('owner_id', auth.user.id)
    .is('deleted_at', null)
    .maybeSingle();
  if (!file) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  const kind = mediaKindOf(file.mime_type);
  if (!kind) {
    return NextResponse.json({ error: `Only video/audio files can be inserted (this file is "${file.mime_type}").` }, { status: 415 });
  }

  const { data: pres } = await supabase
    .from('presentations')
    .select('document,version')
    .eq('id', presentationId)
    .eq('creator_id', auth.user.id)
    .maybeSingle();
  if (!pres) return NextResponse.json({ error: 'Presentation not found.' }, { status: 404 });

  let doc;
  try {
    doc = migratePresentation(pres.document);
  } catch {
    return NextResponse.json({ error: 'Stored document is invalid.' }, { status: 500 });
  }
  const slideId = (typeof body?.slideId === 'string' && doc.slides.some((s) => s.id === body.slideId))
    ? body.slideId
    : doc.slides[0]?.id;
  if (!slideId) return NextResponse.json({ error: 'Presentation has no slides.' }, { status: 422 });

  const service = createServiceSupabaseClient();
  const { data: signed } = await service.storage
    .from(R1_FILE_BUCKET)
    .createSignedUrl(file.object_key, 60 * 60 * 24 * 365);
  if (!signed?.signedUrl) return NextResponse.json({ error: 'Could not sign media URL.' }, { status: 500 });

  const w = kind === 'video' ? 640 : 320;
  const h = kind === 'video' ? 360 : 80;
  const result = runPipeline(doc, [
    {
      op: 'add_element',
      slideId,
      kind: 'media-frame',
      props: mediaElementProps(signed.signedUrl, pb.value!),
      x: 96,
      y: 96,
      w,
      h,
    } as never,
  ], slideId, false);
  if (!result.ok) {
    return NextResponse.json({ error: result.errors[0]?.message ?? 'Insert failed.' }, { status: 422 });
  }
  const check = validatePresentation(result.document);
  if (!check.valid) {
    return NextResponse.json({ error: `Insert produced an invalid document: ${check.issues[0]?.message}` }, { status: 422 });
  }

  const nextVersion = pres.version + 1;
  const { data: saved, error: saveErr } = await supabase
    .from('presentations')
    .update({ document: result.document, version: nextVersion })
    .eq('id', presentationId)
    .eq('creator_id', auth.user.id)
    .eq('version', pres.version)
    .select('version');
  if (saveErr || !saved?.length) {
    return NextResponse.json({ error: 'The presentation changed while inserting. Retry.' }, { status: 409 });
  }
  await supabase.from('presentation_versions').insert({
    presentation_id: presentationId,
    version: nextVersion,
    label: `Insert ${kind} (scene)`,
    snapshot: result.document,
  });
  await supabase.from('r1_file_references').insert({
    file_id: fileId,
    application: 'presentation-generator',
    application_ref_id: presentationId,
    purpose: `inserted ${kind} media`,
    created_by: auth.user.id,
  });

  return NextResponse.json({ ok: true, kind, version: nextVersion }, { status: 201 });
}
