import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';

const ASSET_KINDS = new Set(['image', 'video', 'audio']);

/**
 * Reusable asset library (Phase 3), namespaced under /api/files to avoid
 * clashing with the existing trusted asset intake at /api/assets (M2.1) —
 * the two systems are separate layers: intake there, library here.
 */

/** GET /api/files/assets — list the caller's assets with file metadata. */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'r1-assets-list', limit: 120, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('r1_assets')
    .select('*, r1_files:file_id(id, owner_id, original_name, mime_type, kind, size_bytes, current_version, processing_status)')
    .order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: 'Could not list assets.' }, { status: 500 });

  const assets = (data ?? [])
    .filter((a: any) => a.r1_files?.owner_id === auth.user.id)
    .map((a: any) => ({
      id: a.id,
      fileId: a.file_id,
      kind: a.kind,
      metadata: a.metadata,
      createdAt: a.created_at,
      file: a.r1_files,
    }));
  return NextResponse.json({ assets });
}

/**
 * POST /api/files/assets { fileId }
 * Promote an owned file into a reusable asset. References the file — it never
 * duplicates storage.
 */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'r1-assets-create', limit: 60, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const fileId = typeof body?.fileId === 'string' ? body.fileId.trim() : '';
  if (!fileId) return NextResponse.json({ error: 'fileId is required.' }, { status: 400 });

  const supabase = createServerSupabaseClient();
  const { data: file } = await supabase
    .from('r1_files')
    .select('*')
    .eq('id', fileId)
    .eq('owner_id', auth.user.id)
    .is('deleted_at', null)
    .maybeSingle();
  if (!file) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  if (!ASSET_KINDS.has(file.kind)) {
    return NextResponse.json({ error: `Only image, video, or audio files can become assets (this file is "${file.kind}").` }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('r1_assets')
    .insert({ file_id: fileId, kind: file.kind, metadata: {}, created_by: auth.user.id })
    .select('*')
    .single();
  if (error) {
    if ((error as any)?.code === '23505') {
      return NextResponse.json({ error: 'File is already an asset.' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Could not create asset.' }, { status: 500 });
  }
  return NextResponse.json({ asset: { id: data.id, fileId: data.file_id, kind: data.kind } }, { status: 201 });
}

/** DELETE /api/files/assets?id= — remove asset metadata (never the underlying file). */
export async function DELETE(req: NextRequest) {
  const url = new URL(req.url);
  const id = url.searchParams.get('id')?.trim();
  if (!id) return NextResponse.json({ error: 'id is required.' }, { status: 400 });
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const supabase = createServerSupabaseClient();
  const { data: asset } = await supabase
    .from('r1_assets')
    .select('id, r1_files:file_id(owner_id)')
    .eq('id', id)
    .maybeSingle();
  if (!asset || (asset as any).r1_files?.owner_id !== auth.user.id) {
    return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  }
  const { error } = await supabase.from('r1_assets').delete().eq('id', id);
  if (error) return NextResponse.json({ error: 'Could not delete asset.' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
