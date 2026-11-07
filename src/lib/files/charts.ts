// ─── Data sources & charts (Phase 6) ─────────────────────────────────────────
// Excel/CSV → chart-data. Pure resolver used by the API and (later) the agent
// `create_chart` tool. Charts stay as native R1 elements; the source
// reference is preserved on the payload for data refresh.

import type { SheetTable } from './extractors/types';
import { detectColumnTypes } from './extractors/csv';

export type ChartType = 'bar' | 'line' | 'pie' | 'donut' | 'area';

export const CHART_TYPES: ChartType[] = ['bar', 'line', 'pie', 'donut', 'area'];

export interface ChartSource {
  fileId: string;
  sheetName: string;
  /** Column index for category labels (first column default). */
  labelColumn: number;
  /** Column indexes of the numeric series to plot. */
  valueColumns: number[];
  /** Inclusive row window over the table body (0-based). */
  rowStart?: number;
  rowEnd?: number;
  /** Stacked rendering (bar/area). */
  stacked?: boolean;
}

export interface ChartData {
  labels: string[];
  series: { name: string; values: (number | null)[] }[];
  stacked: boolean;
  source: ChartSource;
}

function error(message: string): { ok: false; error: string } {
  return { ok: false, error: message };
}

/** Validate a source against a table. Missing values are allowed (null). */
export function validateChartSource(table: SheetTable, source: ChartSource): { ok: boolean; error?: string } {
  if (source.labelColumn < 0 || source.labelColumn >= table.headers.length) {
    return error(`Label column ${source.labelColumn} is out of range (0–${table.headers.length - 1}).`);
  }
  if (!source.valueColumns.length) return error('At least one value column is required.');
  for (const c of source.valueColumns) {
    if (c < 0 || c >= table.headers.length) return error(`Value column ${c} is out of range.`);
    if (c === source.labelColumn) return error('Value columns must differ from the label column.');
    if (table.columnTypes[c] !== 'number') {
      return error(`Column "${table.headers[c]}" is ${table.columnTypes[c]}, not numeric — pick a numeric column.`);
    }
  }
  return { ok: true };
}

/** Apply a row window to a table body. */
export function applyRange(
  rows: SheetTable['rows'],
  rowStart?: number,
  rowEnd?: number
): SheetTable['rows'] {
  const start = Math.max(0, rowStart ?? 0);
  const end = rowEnd == null ? rows.length : Math.min(rows.length, rowEnd + 1);
  return rows.slice(start, end);
}

/** Resolve a source → chart-data. Missing values become null (gaps render). */
export function resolveChartData(table: SheetTable, source: ChartSource, chartType: ChartType): { ok: true; data: ChartData } | { ok: false; error: string } {
  if (!CHART_TYPES.includes(chartType)) return error(`Unsupported chart type "${chartType}".`);
  const validation = validateChartSource(table, source);
  if (!validation.ok) return error(validation.error!);

  const rows = applyRange(table.rows, source.rowStart, source.rowEnd);
  if (!rows.length) return error('Range contains no rows.');

  const labels = rows.map((r) => (r[source.labelColumn] == null ? '' : String(r[source.labelColumn])));
  const series = source.valueColumns.map((c) => ({
    name: table.headers[c],
    values: rows.map((r) => (typeof r[c] === 'number' ? (r[c] as number) : null)),
  }));
  if (chartType === 'pie' || chartType === 'donut') {
    if (series.length !== 1) return error('Pie/donut charts need exactly one series.');
    if (series[0].values.some((v) => v != null && v < 0)) return error('Pie/donut values cannot be negative.');
  }

  return { ok: true, data: { labels, series, stacked: !!source.stacked, source } };
}

/**
 * Scatter points: pairs (xColumn, yColumn) per series. X must be numeric.
 * Rendered by the client from these resolved points.
 */
export function resolveScatterPoints(
  table: SheetTable,
  xColumn: number,
  yColumn: number
): { ok: true; points: { x: number; y: number; label?: string }[] } | { ok: false; error: string } {
  if (xColumn < 0 || xColumn >= table.headers.length || yColumn < 0 || yColumn >= table.headers.length) {
    return error('Scatter columns out of range.');
  }
  if (table.columnTypes[xColumn] !== 'number' || table.columnTypes[yColumn] !== 'number') {
    return error('Scatter needs two numeric columns.');
  }
  const points = table.rows.flatMap((r) => {
    const x = r[xColumn];
    const y = r[yColumn];
    if (typeof x !== 'number' || typeof y !== 'number') return [];
    return [{ x, y, label: r[0] != null ? String(r[0]) : undefined }];
  });
  if (!points.length) return error('No complete numeric pairs in range.');
  return { ok: true, points };
}

/** Re-detect types after a refresh (values may have changed). */
export function refreshedTypes(table: SheetTable): SheetTable['columnTypes'] {
  return detectColumnTypes(table.rows);
}

/**
 * Emit schema-valid chartData from a resolved source (Phase 6).
 * ChartData requires finite numbers, so missing values become 0 and their
 * indexes are reported as `gaps` (the data-source reference keeps provenance:
 * the server re-reads the range on refresh).
 */
export function toChartElementData(data: ChartData): {
  chartData: { labels: string[]; series: { name: string; values: number[] }[] };
  gaps: { series: string; label: string; index: number }[];
} {
  const gaps: { series: string; label: string; index: number }[] = [];
  const series = data.series.map((s) => ({
    name: s.name,
    values: s.values.map((v, i) => {
      if (v == null) {
        gaps.push({ series: s.name, label: data.labels[i] ?? '', index: i });
        return 0;
      }
      return v;
    }),
  }));
  return { chartData: { labels: data.labels, series }, gaps };
}
