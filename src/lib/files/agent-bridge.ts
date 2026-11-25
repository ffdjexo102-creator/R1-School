// ─── Agent bridge: reference-file context → prompt section (additive) ─────────
// The agent's planning/design/codegen pipeline is UNCHANGED. This module only
// formats already-prepared file context as a bounded prompt section. The
// route passes it as an optional argument to the existing prompt builders.

import type { createServerSupabaseClient } from '@/lib/supabase/server';
import { R1_FILE_BUCKET } from './types';
import { prepareReferenceContext } from './context';

export interface ReferenceContextInput {
  fileIds: string[];
  taskQuery?: string;
}

const SECTION_CHAR_BUDGET = 9000;

/**
 * Build a bounded, cited reference section from attached files.
 * Returns '' when nothing usable exists (never throws — a missing file must
 * not fail generation).
 */
export async function buildReferenceSection(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  userId: string,
  input: ReferenceContextInput
): Promise<string> {
  if (!input.fileIds.length) return '';
  try {
    const { data: files } = await supabase
      .from('r1_files')
      .select('*')
      .in('id', input.fileIds.slice(0, 20))
      .eq('owner_id', userId)
      .is('deleted_at', null);
    if (!files?.length) return '';

    const { createServiceSupabaseClient } = await import('@/lib/supabase/server');
    const service = createServiceSupabaseClient();

    const inputs = await Promise.all(
      files.map(async (file: any) => {
        const { data: stored } = await supabase
          .from('r1_file_chunks')
          .select('*')
          .eq('file_id', file.id)
          .eq('version', file.current_version)
          .order('chunk_index', { ascending: true });
        if (stored?.length) {
          return {
            fileId: file.id,
            fileName: file.original_name,
            version: file.current_version,
            extraction: {
              blocks: stored.map((c: any) => ({ text: c.text, page: c.page, section: c.section })),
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
            extraction: { blocks: [], tables: [], images: 0, sheets: [], warnings: [] as string[], metadata: {} },
          };
        }
        const buffer = Buffer.from(await blob.arrayBuffer());
        const { extractFile } = await import('./extractors');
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

    const pkg = prepareReferenceContext(inputs as any, input.taskQuery ?? '', { maxTotalTokens: 4000 });
    if (!pkg.chunks.length && !pkg.tables.length) return '';

    const lines: string[] = ['ATTACHED REFERENCE FILES (source material — use these facts; cite file name + page/section when it matters):'];
    for (const c of pkg.chunks) {
      const loc = c.page != null ? `p.${c.page}` : c.section ? `§ ${c.section}` : `chunk ${c.chunkIndex + 1}`;
      lines.push(`- [${c.fileName} ${loc}] ${c.text.replace(/\s+/g, ' ').trim()}`);
    }
    for (const t of pkg.tables) {
      lines.push(`- TABLE [${t.fileName} / ${t.sheetName}]: columns ${t.headers.join(', ')}; ${t.rowCount} rows; sample: ${JSON.stringify(t.sampleRows.slice(0, 3))}`);
    }
    if (pkg.emptyFiles.length) {
      lines.push(`(No extractable text in ${pkg.emptyFiles.length} file(s) — treat as unavailable.)`);
    }
    let section = lines.join('\n');
    if (section.length > SECTION_CHAR_BUDGET) section = section.slice(0, SECTION_CHAR_BUDGET) + '\n…(truncated)';
    return section;
  } catch {
    return '';
  }
}
