// ─── XLSX extractor (SheetJS) ────────────────────────────────────────────────
// Lists worksheets, reads tables with typed cells, detects column types,
// surfaces missing values as null. Range selection lands with Phase 6.

import * as XLSX from 'xlsx';
import type { Extraction, SheetTable } from './types';
import { detectColumnTypes } from './csv';

export function extractXlsx(buffer: Buffer): Extraction {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const warnings: string[] = [];
  const tables: SheetTable[] = [];
  const blocks: { text: string; section: string | null }[] = [];

  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    const aoa: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true });
    const rows = aoa.filter((r) => Array.isArray(r) && r.some((c) => c !== null && String(c).trim() !== ''));
    if (rows.length === 0) {
      warnings.push(`Sheet "${name}" is empty.`);
      continue;
    }
    const headers = rows[0].map((h, i) => (h == null || String(h).trim() === '' ? `Column ${i + 1}` : String(h)));
    const body = rows.slice(1).map((r) =>
      headers.map((_, i) => {
        const v = r[i];
        if (v == null || v === '') return null;
        if (typeof v === 'number' || typeof v === 'boolean') return v as number | boolean;
        if (v instanceof Date) return v.toISOString();
        return String(v);
      })
    );
    tables.push({ sheetName: name, headers, rows: body, columnTypes: detectColumnTypes(body) });
    const preview = [
      `Sheet: ${name}`,
      `Columns: ${headers.join(', ')}`,
      ...body.slice(0, 200).map((r) => r.map((c) => (c == null ? '' : String(c))).join(', ')),
    ];
    blocks.push({ text: preview.join('\n'), section: name });
  }

  if (!tables.length) warnings.push('Workbook contained no readable sheets.');
  return {
    blocks,
    tables,
    images: 0,
    sheets: workbook.SheetNames,
    warnings,
    metadata: { rowCount: tables.reduce((n, t) => n + t.rows.length, 0) },
  };
}
