import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';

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
    processingError: row.processing_error ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

async function ownedFile(supabase: any, id: string, userId: string) {
  return supabase.from('r1_files').select('*').eq('id', id).eq('owner_id', userId).maybeSingle();
}

/** GET /api/files/[id] — metadata + versions. */
export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const supabase = createServerSupabaseClient();
  const { data: file } = await ownedFile(supabase, id, auth.user.id);
  if (!file) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  const { data: versions } = await supabase
    .from('r1_file_versions')
    .select('*')
    .eq('file_id', id)
    .order('version', { ascending: false });

  return NextResponse.json({
    file: toPublicFile(file),
    versions: (versions ?? []).map((v: any) => ({
      id: v.id,
      version: v.version,
      sizeBytes: v.size_bytes,
      createdBy: v.created_by,
      createdAt: v.created_at,
    })),
  });
}

/**
 * DELETE /api/files/[id] — soft delete (restore within window via POST ?action=restore).
 * Original bytes + version history are retained; application references survive.
 */
export async function DELETE(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({
    request: req,
    namespace: 'r1-files-delete',
    limit: 30,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();
  const { data: existing } = await ownedFile(supabase, id, auth.user.id);
  if (!existing) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  if (existing.deleted_at) {
    return NextResponse.json({ error: 'File is already deleted.' }, { status: 409 });
  }

  const { error } = await supabase
    .from('r1_files')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id)
    .eq('owner_id', auth.user.id);
  if (error) return NextResponse.json({ error: 'Could not delete file.' }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/** POST /api/files/[id]?action=restore — undo a soft delete. */
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const url = new URL(req.url);
  if (url.searchParams.get('action') !== 'restore') {
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  }
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const supabase = createServerSupabaseClient();
  const { data: existing } = await ownedFile(supabase, id, auth.user.id);
  if (!existing) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  if (!existing.deleted_at) {
    return NextResponse.json({ error: 'File is not deleted.' }, { status: 409 });
  }

  const { error } = await supabase
    .from('r1_files')
    .update({ deleted_at: null })
    .eq('id', id)
    .eq('owner_id', auth.user.id);
  if (error) return NextResponse.json({ error: 'Could not restore file.' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
