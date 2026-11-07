import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { R1_FILE_BUCKET } from '@/lib/files/types';
import { extractFile } from '@/lib/files/extractors';
import { prepareReferenceContext } from '@/lib/files/context';

export const runtime = 'nodejs';

/**
 * POST /api/files/context  { fileIds: string[], taskQuery: string }
 *
 * Builds a bounded, cited context package from multiple attached files.
 * Pipeline: ownership check → download bytes → extract → chunk → rank per
 * task → package. The agent receives this package as input data; its
 * planning/codegen pipeline is unchanged.
 */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({
    request: req,
    namespace: 'r1-files-context',
    limit: 30,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const fileIds: string[] = Array.isArray(body?.fileIds)
    ? body.fileIds.filter((x: unknown) => typeof x === 'string' && x.trim()).slice(0, 20)
    : [];
  const taskQuery = typeof body?.taskQuery === 'string' ? body.taskQuery : '';
  if (!fileIds.length) {
    return NextResponse.json({ error: 'fileIds is required.' }, { status: 400 });
  }

  const supabase = createServerSupabaseClient();
  const { data: files } = await supabase
    .from('r1_files')
    .select('*')
    .in('id', fileIds)
    .eq('owner_id', auth.user.id)
    .is('deleted_at', null);
  if (!files?.length) {
    return NextResponse.json({ error: 'No owned files found.' }, { status: 404 });
  }

  const service = createServiceSupabaseClient();
  const inputs = await Promise.all(
    files.map(async (file: any) => {
      // Prefer persisted chunks (from a prior extraction) when available.
      const { data: chunks } = await supabase
        .from('r1_file_chunks')
        .select('*')
        .eq('file_id', file.id)
        .eq('version', file.current_version)
        .order('chunk_index', { ascending: true });
      if (chunks?.length) {
        return {
          fileId: file.id,
          fileName: file.original_name,
          version: file.current_version,
          extraction: {
            blocks: chunks.map((c: any) => ({ text: c.text, page: c.page, section: c.section })),
            tables: [] as never[],
            images: 0,
            sheets: [] as string[],
            warnings: [] as string[],
            metadata: { source: 'stored-chunks' },
          },
        };
      }
      const { data: blob } = await service.storage.from(R1_FILE_BUCKET).download(file.object_key);
      if (!blob) {
        return {
          fileId: file.id,
          fileName: file.original_name,
          version: file.current_version,
          extraction: { blocks: [], tables: [], images: 0, sheets: [], warnings: ['download failed'], metadata: {} },
        };
      }
      const buffer = Buffer.from(await blob.arrayBuffer());
      const outcome = await extractFile(buffer, file.mime_type);
      return {
        fileId: file.id,
        fileName: file.original_name,
        version: file.current_version,
        extraction: outcome.ok
          ? outcome.extraction
          : { blocks: [], tables: [], images: 0, sheets: [], warnings: [outcome.error], metadata: {} },
      };
    })
  );

  const context = prepareReferenceContext(inputs as any, taskQuery);
  return NextResponse.json({
    chunks: context.chunks.map((c) => ({
      fileId: c.fileId,
      fileName: c.fileName,
      version: c.version,
      page: c.page,
      section: c.section,
      text: c.text,
      citation: c.citation,
    })),
    tables: context.tables,
    totalTokens: context.totalTokens,
    emptyFiles: context.emptyFiles,
    perFile: context.perFile,
  });
}
