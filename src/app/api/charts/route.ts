import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { R1_FILE_BUCKET } from '@/lib/files/types';
import { extractFile } from '@/lib/files/extractors';
import { resolveChartData, resolveScatterPoints, type ChartSource, type ChartType } from '@/lib/files/charts';

export const runtime = 'nodejs';

async function loadTable(fileId: string, userId: string, utils: { supabase: any; service: any }) {
  const { supabase, service } = utils;
  const { data: file } = await supabase
    .from('r1_files')
    .select('*')
    .eq('id', fileId)
    .eq('owner_id', userId)
    .is('deleted_at', null)
    .maybeSingle();
  if (!file) return { file: null, tables: [] as never[], error: 'Not found.' as const };
  const { data: blob } = await service.storage.from(R1_FILE_BUCKET).download(file.object_key);
  if (!blob) return { file, tables: [] as never[], error: 'Could not read stored file.' as const };
  const buffer = Buffer.from(await blob.arrayBuffer());
  const outcome = await extractFile(buffer, file.mime_type);
  if (!outcome.ok) return { file, tables: [] as never[], error: `Extraction failed: ${outcome.error}` as const };
  return { file, tables: outcome.extraction.tables };
}

/**
 * POST /api/charts  { fileId, sheetName?, chartType, source }
 * Resolve a spreadsheet source into chart-data for insertion as a reusable
 * chart element. The source reference is echoed for refresh.
 */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'r1-charts', limit: 30, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const fileId = typeof body?.fileId === 'string' ? body.fileId.trim() : '';
  const chartType = body?.chartType as ChartType | 'scatter' | undefined;
  const source = body?.source as ChartSource | undefined;
  if (!fileId || !chartType || !source?.fileId) {
    return NextResponse.json({ error: 'fileId, chartType, and source are required.' }, { status: 400 });
  }

  const supabase = createServerSupabaseClient();
  const service = createServiceSupabaseClient();
  const { tables, error: loadErr } = await loadTable(fileId, auth.user.id, { supabase, service });
  if (loadErr) return NextResponse.json({ error: loadErr }, { status: loadErr === 'Not found.' ? 404 : 500 });
  const table = tables.find((t: any) => t.sheetName === (source.sheetName || body?.sheetName)) ?? tables[0];
  if (!table) return NextResponse.json({ error: 'No readable tables in this file.' }, { status: 422 });

  const chart: ChartSource = { ...source, fileId, sheetName: table.sheetName };
  if (chartType === 'scatter') {
    const r = resolveScatterPoints(table, chart.valueColumns[0] ?? 0, chart.valueColumns[1] ?? 1);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 422 });
    // Schema-clean scatter: X = series[0], Y = series[1], metadata.scatter.
    return NextResponse.json({
      chartType: 'scatter',
      chartData: {
        labels: r.points.map((p) => p.label ?? ''),
        series: [
          { name: 'X', values: r.points.map((p) => p.x) },
          { name: 'Y', values: r.points.map((p) => p.y) },
        ],
      },
      metadata: { scatter: true },
      points: r.points,
      source: chart,
    });
  }
  const r = resolveChartData(table, chart, chartType);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 422 });
  const { toChartElementData } = await import('@/lib/files/charts');
  const emit = toChartElementData(r.data);

  // Record the data-source reference against the file (auditable).
  await supabase.from('r1_file_references').insert({
    file_id: fileId,
    application: 'presentation-generator',
    application_ref_id: `chart:${chartType}:${table.sheetName}`,
    purpose: 'chart data source',
    created_by: auth.user.id,
  });

  return NextResponse.json({
    chartType,
    chartData: emit.chartData,
    stacked: r.data.stacked,
    scatter: false,
    gaps: emit.gaps,
    metadata: { stacked: r.data.stacked },
    source: chart,
    rowCount: r.data.labels.length,
  });
}
