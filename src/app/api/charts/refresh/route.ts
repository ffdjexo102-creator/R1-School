import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { R1_FILE_BUCKET } from '@/lib/files/types';
import { extractFile } from '@/lib/files/extractors';
import { resolveChartData, type ChartSource, type ChartType } from '@/lib/files/charts';

export const runtime = 'nodejs';

/**
 * POST /api/charts/refresh  { fileId, sheetName?, chartType, source }
 * Re-read the source file (it may have a newer version) and re-resolve the
 * chart-data. This is how a chart element stays live against its data.
 */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'r1-charts-refresh', limit: 30, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const fileId = typeof body?.fileId === 'string' ? body.fileId.trim() : '';
  const chartType = body?.chartType as ChartType;
  const source = body?.source as ChartSource;
  if (!fileId || !chartType || !source) {
    return NextResponse.json({ error: 'fileId, chartType, and source are required.' }, { status: 400 });
  }

  const supabase = createServerSupabaseClient();
  const service = createServiceSupabaseClient();
  const { data: file } = await supabase
    .from('r1_files')
    .select('*')
    .eq('id', fileId)
    .eq('owner_id', auth.user.id)
    .is('deleted_at', null)
    .maybeSingle();
  if (!file) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  const { data: blob } = await service.storage.from(R1_FILE_BUCKET).download(file.object_key);
  if (!blob) return NextResponse.json({ error: 'Could not read stored file.' }, { status: 500 });
  const buffer = Buffer.from(await blob.arrayBuffer());
  const outcome = await extractFile(buffer, file.mime_type);
  if (!outcome.ok) return NextResponse.json({ error: `Extraction failed: ${outcome.error}` }, { status: 422 });

  const tables = outcome.extraction.tables;
  const table = tables.find((t) => t.sheetName === source.sheetName) ?? tables[0];
  if (!table) return NextResponse.json({ error: 'No readable tables in this file.' }, { status: 422 });

  const r = resolveChartData(table, { ...source, fileId, sheetName: table.sheetName }, chartType);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 422 });
  return NextResponse.json({
    chartType,
    chartData: { labels: r.data.labels, series: r.data.series },
    stacked: r.data.stacked,
    source: r.data.source,
    fileVersion: file.current_version,
  });
}

/**
 * GET /api/charts/refresh?fileId= — inspect a spreadsheet for range selection:
 * sheet list + per-sheet headers/types/row counts.
 */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const url = new URL(req.url);
  const fileId = url.searchParams.get('fileId')?.trim() ?? '';
  if (!fileId) return NextResponse.json({ error: 'fileId is required.' }, { status: 400 });

  const supabase = createServerSupabaseClient();
  const service = createServiceSupabaseClient();
  const { data: file } = await supabase
    .from('r1_files')
    .select('*')
    .eq('id', fileId)
    .eq('owner_id', auth.user.id)
    .is('deleted_at', null)
    .maybeSingle();
  if (!file) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  const { data: blob } = await service.storage.from(R1_FILE_BUCKET).download(file.object_key);
  if (!blob) return NextResponse.json({ error: 'Could not read stored file.' }, { status: 500 });
  const buffer = Buffer.from(await blob.arrayBuffer());
  const outcome = await extractFile(buffer, file.mime_type);
  if (!outcome.ok) return NextResponse.json({ error: `Extraction failed: ${outcome.error}` }, { status: 422 });

  return NextResponse.json({
    sheets: outcome.extraction.tables.map((t) => ({
      sheetName: t.sheetName,
      headers: t.headers,
      columnTypes: t.columnTypes,
      rowCount: t.rows.length,
    })),
    warnings: outcome.extraction.warnings,
  });
}
