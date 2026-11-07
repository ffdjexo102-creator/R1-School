import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { R1_FILE_BUCKET } from '@/lib/files/types';
import { importPptx } from '@/lib/files/pptx-import';
import { validatePresentation } from '@/lib/presentations/validator';

export const runtime = 'nodejs';

const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

/**
 * POST /api/import/pptx  { fileId, title? }
 * Imports an owned PPTX file into an editable R1 presentation. The original
 * file is retained in the R1 File System; the imported document validates
 * with `validatePresentation` and opens in Studio.
 */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'r1-import-pptx', limit: 20, windowMs: 60_000, userId: auth.user.id });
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
  if (file.mime_type !== PPTX_MIME) {
    return NextResponse.json({ error: 'Only PPTX files can be imported.' }, { status: 415 });
  }

  const service = createServiceSupabaseClient();
  const { data: blob, error: dlErr } = await service.storage.from(R1_FILE_BUCKET).download(file.object_key);
  if (dlErr || !blob) return NextResponse.json({ error: 'Could not read stored file.' }, { status: 500 });

  let imported;
  try {
    imported = await importPptx(Buffer.from(await blob.arrayBuffer()), {
      title: typeof body?.title === 'string' ? body.title : file.original_name.replace(/\.pptx$/i, '').replace(/[-_]+/g, ' '),
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Import failed.' }, { status: 422 });
  }

  // Ownership stamp + validation gate (same as every other create path).
  imported.document.ownerId = auth.user.id;
  const check = validatePresentation(imported.document);
  if (!check.valid) {
    return NextResponse.json({ error: `Imported document failed validation: ${check.issues[0]?.message}` }, { status: 422 });
  }

  const { data: created, error: insErr } = await supabase
    .from('presentations')
    .insert({
      creator_id: auth.user.id,
      title: imported.document.title,
      document: imported.document,
      theme: imported.document.theme,
      version: 1,
    })
    .select('id')
    .single();
  if (insErr || !created) return NextResponse.json({ error: 'Could not save imported presentation.' }, { status: 500 });

  await supabase.from('r1_file_references').insert({
    file_id: fileId,
    application: 'presentation-generator',
    application_ref_id: created.id,
    purpose: 'pptx import source',
    created_by: auth.user.id,
  });

  return NextResponse.json({
    presentationId: created.id,
    title: imported.document.title,
    slides: imported.document.slides.length,
    parts: imported.parts,
    warnings: imported.warnings,
  }, { status: 201 });
}
