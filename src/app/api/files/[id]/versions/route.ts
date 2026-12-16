import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { R1_FILE_BUCKET, objectKeyFor } from '@/lib/files/types';
import { canonicalizeUploadedFile, classifyStorageUploadError, sameFileFormatFamily, validateUpload } from '@/lib/files/validation';
import { isUploadBlobLike } from '@/lib/files/image-magic';
import { sha256 } from '@/lib/files/duplicates';
import { forwardToTrustedCloud, isDesktopCloudProxyActive } from '@/lib/desktop/cloud-proxy';

export const runtime = 'nodejs';

/**
 * POST /api/files/[id]/versions (multipart: file)
 * Upload a new version of an existing file. Preserves identity: same fileId,
 * bumped current_version, new object key, new version row. Re-queues
 * processing (status back to pending).
 */
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({
    request: req,
    namespace: 'r1-files-version',
    limit: 30,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  if (isDesktopCloudProxyActive()) {
    const proxied = await forwardToTrustedCloud(req, { requireAuthToken: true, fallbackOnUnreachable: true });
    if (proxied) return proxied;
  }

  const supabase = createServerSupabaseClient();
  const { data: file } = await supabase
    .from('r1_files')
    .select('*')
    .eq('id', id)
    .eq('owner_id', auth.user.id)
    .is('deleted_at', null)
    .maybeSingle();
  if (!file) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  const form = await req.formData().catch(() => null);
  const part = form?.get('file');
  if (!isUploadBlobLike(part)) return NextResponse.json({ error: 'No file provided.' }, { status: 400 });
  if (part.size === 0) return NextResponse.json({ error: 'File is empty.' }, { status: 400 });

  const rawName = typeof part.name === 'string' && part.name.trim() ? part.name : `version.${file.extension || 'bin'}`;
  const rawMime = typeof part.type === 'string' ? part.type : '';

  const validation = validateUpload({ filename: rawName, mimeType: rawMime, sizeBytes: part.size });
  if (!validation.ok) {
    const status = validation.errors.some((e) => e.includes('exceeds'))
      ? 413
      : validation.errors.some((e) => e.includes('empty'))
        ? 400
        : 415;
    return NextResponse.json({ error: validation.errors[0] ?? 'Invalid file.' }, { status });
  }

  const bytes = new Uint8Array(await part.arrayBuffer());
  const resolved = canonicalizeUploadedFile(validation, bytes, rawName, rawMime);
  if (!resolved.ok) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }
  const finalMime = resolved.mimeType;
  const finalExtension = resolved.extension;
  const finalSanitizedName = resolved.sanitizedName;

  // A new version must keep the file's format family.
  if (!sameFileFormatFamily(String(file.extension ?? ''), finalExtension)) {
    return NextResponse.json({ error: `New version must keep the ".${file.extension}" format.` }, { status: 400 });
  }

  const newVersion = file.current_version + 1;
  const key = objectKeyFor(auth.user.id, id, newVersion, finalSanitizedName);
  const digest = await sha256(bytes);

  const service = createServiceSupabaseClient();
  const { error: upErr } = await service.storage
    .from(R1_FILE_BUCKET)
    .upload(key, bytes, { contentType: finalMime, upsert: false });
  if (upErr) {
    console.error('[api/files/versions] storage upload failed:', upErr);
    const classified = classifyStorageUploadError(upErr);
    return NextResponse.json({ error: classified.error }, { status: classified.status });
  }

  const { error: updErr } = await supabase
    .from('r1_files')
    .update({
      current_version: newVersion,
      object_key: key,
      size_bytes: bytes.byteLength,
      sha256: digest,
      processing_status: 'pending',
      processing_error: null,
      sanitized_name: finalSanitizedName,
      mime_type: finalMime,
      extension: finalExtension,
    })
    .eq('id', id)
    .eq('owner_id', auth.user.id);
  if (updErr) return NextResponse.json({ error: 'Version saved but metadata update failed.' }, { status: 500 });

  await supabase.from('r1_file_versions').insert({
    file_id: id,
    version: newVersion,
    object_key: key,
    size_bytes: bytes.byteLength,
    sha256: digest,
    created_by: auth.user.id,
  });

  return NextResponse.json({ ok: true, version: newVersion }, { status: 201 });
}

/**
 * GET /api/files/[id]/download?expires=3600
 * Short-lived signed download URL (default 1 h; max 24 h).
 */
export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const url = new URL(req.url);
  const expires = Math.min(86400, Math.max(60, Number.parseInt(url.searchParams.get('expires') ?? '3600', 10) || 3600));

  const supabase = createServerSupabaseClient();
  const { data: file } = await supabase
    .from('r1_files')
    .select('object_key')
    .eq('id', id)
    .eq('owner_id', auth.user.id)
    .is('deleted_at', null)
    .maybeSingle();
  if (!file) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  const service = createServiceSupabaseClient();
  const { data: signed, error } = await service.storage
    .from(R1_FILE_BUCKET)
    .createSignedUrl(file.object_key, expires);
  if (error || !signed?.signedUrl) {
    return NextResponse.json({ error: 'Could not sign URL.' }, { status: 500 });
  }
  return NextResponse.json({ url: signed.signedUrl, expiresIn: expires });
}
