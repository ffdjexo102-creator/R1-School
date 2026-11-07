import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';

/**
 * GET /api/files/[id]/content?offset=&limit=&page=&section=&version=&q=
 * Partial retrieval of extracted chunks (never a whole-file dump).
 * With `q`, performs content search over the file's chunks instead.
 */
export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({
    request: req,
    namespace: 'r1-files-content',
    limit: 120,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  const url = new URL(req.url);
  const offset = Math.max(0, Number.parseInt(url.searchParams.get('offset') ?? '0', 10) || 0);
  const limit = Math.min(100, Math.max(1, Number.parseInt(url.searchParams.get('limit') ?? '20', 10) || 20));
  const page = url.searchParams.get('page') ? Number.parseInt(url.searchParams.get('page')!, 10) : null;
  const section = url.searchParams.get('section')?.trim() || null;
  const version = url.searchParams.get('version') ? Number.parseInt(url.searchParams.get('version')!, 10) : null;
  const q = url.searchParams.get('q')?.trim() || '';

  const supabase = createServerSupabaseClient();
  const { data: file } = await supabase
    .from('r1_files')
    .select('id')
    .eq('id', id)
    .eq('owner_id', auth.user.id)
    .is('deleted_at', null)
    .maybeSingle();
  if (!file) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  let query = supabase.from('r1_file_chunks').select('*').eq('file_id', id);
  if (version) query = query.eq('version', version);
  if (page != null && Number.isFinite(page)) query = query.eq('page', page);
  if (section) query = query.eq('section', section);
  if (q) {
    const term = q.replace(/%/g, '\\%').replace(/_/g, '\\_');
    query = query.ilike('text', `%${term}%`);
  }
  query = query.order('chunk_index', { ascending: true }).range(offset, offset + limit - 1);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: 'Could not read content.' }, { status: 500 });

  return NextResponse.json({
    fileId: id,
    chunks: (data ?? []).map((c: any) => ({
      chunkIndex: c.chunk_index,
      page: c.page,
      section: c.section,
      text: c.text,
      tokenEstimate: c.token_estimate,
      citation: c.citation,
    })),
    offset,
    limit,
  });
}
