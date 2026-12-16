import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { R1_FILE_BUCKET } from '@/lib/files/types';
import { extractFile } from '@/lib/files/extractors';
import { chunkBlocks, withCitations } from '@/lib/files/chunking';
import { forwardToTrustedCloud, isDesktopCloudProxyActive } from '@/lib/desktop/cloud-proxy';

export const runtime = 'nodejs';

/**
 * POST /api/files/[id]/extract
 * Downloads the stored bytes, runs the per-format extractor, persists bounded
 * chunks + tables (chunks table), and flips processing_status to ready/failed.
 * Extraction failures are reported, never thrown.
 */
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({
    request: req,
    namespace: 'r1-files-extract',
    limit: 20,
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

  await supabase
    .from('r1_files')
    .update({ processing_status: 'processing', processing_error: null })
    .eq('id', id)
    .eq('owner_id', auth.user.id);
  await supabase.from('r1_processing_jobs').insert({
    file_id: id,
    processor: file.mime_type,
    status: 'processing',
    started_at: new Date().toISOString(),
  });

  const service = createServiceSupabaseClient();
  const { data: blob, error: dlErr } = await service.storage.from(R1_FILE_BUCKET).download(file.object_key);
  if (dlErr || !blob) {
    console.error('[api/files/extract] storage download failed:', dlErr);
    await supabase.from('r1_files').update({ processing_status: 'failed', processing_error: 'download failed' }).eq('id', id);
    return NextResponse.json({ error: 'Could not read stored file.' }, { status: 500 });
  }

  const buffer = Buffer.from(await blob.arrayBuffer());
  const outcome = await extractFile(buffer, file.mime_type);

  if (!outcome.ok) {
    await supabase.from('r1_files').update({ processing_status: 'failed', processing_error: outcome.error }).eq('id', id);
    await supabase.from('r1_processing_jobs').insert({
      file_id: id,
      processor: file.mime_type,
      status: 'failed',
      error: outcome.error,
      finished_at: new Date().toISOString(),
    });
    return NextResponse.json({ ok: false, error: outcome.error, status: 'failed' });
  }

  const { extraction } = outcome;
  const chunks = withCitations(
    chunkBlocks(extraction.blocks.map((b) => ({ text: b.text, page: b.page ?? null, section: b.section ?? null }))),
    id
  );

  // Replace chunks for this version (idempotent re-extraction).
  await supabase.from('r1_file_chunks').delete().eq('file_id', id).eq('version', file.current_version);
  if (chunks.length) {
    const { error: chunkErr } = await supabase.from('r1_file_chunks').insert(
      chunks.map((c) => ({
        file_id: id,
        version: file.current_version,
        chunk_index: c.chunkIndex,
        page: c.page,
        section: c.section,
        text: c.text.slice(0, 8000),
        token_estimate: c.tokenEstimate,
        citation: c.citation,
      }))
    );
    if (chunkErr) {
      return NextResponse.json({ error: 'Could not persist extracted content.' }, { status: 500 });
    }
  }

  await supabase
    .from('r1_files')
    .update({ processing_status: 'ready' })
    .eq('id', id);
  await supabase.from('r1_processing_jobs').insert({
    file_id: id,
    processor: file.mime_type,
    status: 'ready',
    finished_at: new Date().toISOString(),
  });

  return NextResponse.json({
    ok: true,
    status: 'ready',
    chunks: chunks.length,
    tables: extraction.tables.length,
    images: extraction.images,
    sheets: extraction.sheets,
    warnings: extraction.warnings,
    metadata: extraction.metadata,
  });
}
