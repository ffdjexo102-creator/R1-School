import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import {
  R1_FILE_BUCKET,
  canonicalizeUploadedFile,
  classifyStorageUploadError,
  objectKeyFor,
  validateUpload,
} from '@/lib/files';
import { isUploadBlobLike } from '@/lib/files/image-magic';
import { forwardToTrustedCloud, isDesktopCloudProxyActive } from '@/lib/desktop/cloud-proxy';

export const runtime = 'nodejs';

const PAGE_SIZE = 50;

function toPublicFile(row: any) {
  return {
    id: row.id,
    ownerId: row.owner_id,
    originalName: row.original_name,
    sanitizedName: row.sanitized_name,
    mimeType: row.mime_type,
    extension: row.extension,
    kind: row.kind,
    sizeBytes: row.size_bytes,
    bucket: row.bucket,
    currentVersion: row.current_version,
    processingStatus: row.processing_status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * GET /api/files?kind=&q=&page=&includeDeleted=
 * List + filename-search the caller's files.
 */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({
    request: req,
    namespace: 'r1-files-list',
    limit: 120,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  if (isDesktopCloudProxyActive()) {
    const proxied = await forwardToTrustedCloud(req, { requireAuthToken: true, fallbackOnUnreachable: true });
    if (proxied) return proxied;
  }

  const url = new URL(req.url);
  const kind = url.searchParams.get('kind')?.trim() || null;
  const q = url.searchParams.get('q')?.trim() || '';
  const page = Math.max(1, Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1);
  const includeDeleted = url.searchParams.get('includeDeleted') === '1';

  const supabase = createServerSupabaseClient();
  let query = supabase
    .from('r1_files')
    .select('*')
    .eq('owner_id', auth.user.id)
    .order('updated_at', { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  if (kind) query = query.eq('kind', kind);
  if (!includeDeleted) query = query.is('deleted_at', null);
  if (q) {
    // Filename search: original + sanitized both match.
    const term = q.replace(/%/g, '\\%').replace(/_/g, '\\_');
    query = query.or(`original_name.ilike.%${term}%,sanitized_name.ilike.%${term}%`);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: 'Could not list files.' }, { status: 500 });
  return NextResponse.json({ files: (data ?? []).map(toPublicFile), page, pageSize: PAGE_SIZE });
}

/**
 * POST /api/files (multipart: file)
 * Upload → validates against the format registry → stores bytes once in the
 * private `r1-files` bucket → creates ownership row + v1 version row.
 * References (never copies) are attached later via /api/files/[id]/references.
 */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({
    request: req,
    namespace: 'r1-files-upload',
    limit: 30,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  if (isDesktopCloudProxyActive()) {
    const proxied = await forwardToTrustedCloud(req, { requireAuthToken: true, fallbackOnUnreachable: true });
    if (proxied) return proxied;
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!isUploadBlobLike(file)) return NextResponse.json({ error: 'No file provided.' }, { status: 400 });
  if (file.size === 0) return NextResponse.json({ error: 'File is empty.' }, { status: 400 });

  const rawName = typeof file.name === 'string' && file.name.trim() ? file.name : 'upload';
  const rawMime = typeof file.type === 'string' ? file.type : '';

  const validation = validateUpload({
    filename: rawName,
    mimeType: rawMime,
    sizeBytes: file.size,
  });
  if (!validation.ok) {
    const status = validation.errors.some((e) => e.includes('exceeds'))
      ? 413
      : validation.errors.some((e) => e.includes('empty'))
        ? 400
        : 415;
    return NextResponse.json({ error: validation.errors[0] ?? 'Invalid file.' }, { status });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const resolved = canonicalizeUploadedFile(validation, bytes, rawName, rawMime);
  if (!resolved.ok) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }

  const finalMime = resolved.mimeType;
  const finalExtension = resolved.extension;
  const finalSanitizedName = resolved.sanitizedName;

  const supabase = createServerSupabaseClient();
  const { data: created, error: insertError } = await supabase
    .from('r1_files')
    .insert({
      owner_id: auth.user.id,
      original_name: rawName.slice(0, 300),
      sanitized_name: finalSanitizedName,
      mime_type: finalMime,
      extension: finalExtension,
      kind: validation.kind,
      size_bytes: bytes.byteLength,
      bucket: R1_FILE_BUCKET,
      object_key: 'pending',
      current_version: 1,
      processing_status: 'pending',
    })
    .select('*')
    .single();
  if (insertError || !created) {
    return NextResponse.json({ error: 'Could not create file record.' }, { status: 500 });
  }

  const key = objectKeyFor(auth.user.id, created.id, 1, finalSanitizedName);
  const service = createServiceSupabaseClient();
  const { error: upErr } = await service.storage
    .from(R1_FILE_BUCKET)
    .upload(key, bytes, { contentType: finalMime, upsert: false });
  if (upErr) {
    console.error('[api/files] storage upload failed:', upErr);
    await supabase.from('r1_files').delete().eq('id', created.id);
    const classified = classifyStorageUploadError(upErr);
    return NextResponse.json({ error: classified.error }, { status: classified.status });
  }

  const { error: updErr } = await supabase
    .from('r1_files')
    .update({ object_key: key })
    .eq('id', created.id)
    .eq('owner_id', auth.user.id);
  if (updErr) {
    return NextResponse.json({ error: 'Upload succeeded but metadata update failed.' }, { status: 500 });
  }

  await supabase.from('r1_file_versions').insert({
    file_id: created.id,
    version: 1,
    object_key: key,
    size_bytes: bytes.byteLength,
    created_by: auth.user.id,
  });

  const { data: final } = await supabase
    .from('r1_files')
    .select('*')
    .eq('id', created.id)
    .eq('owner_id', auth.user.id)
    .maybeSingle();

  return NextResponse.json({ file: toPublicFile(final ?? created) }, { status: 201 });
}
