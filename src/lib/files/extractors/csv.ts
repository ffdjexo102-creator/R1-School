// ─── CSV extractor ───────────────────────────────────────────────────────────
// Real RFC-4180-ish parser (handles quoted fields, embedded commas/newlines).
// No external dependency.

import type { Extraction, SheetTable } from './types';

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      cell = '';
      if (ch === '\r' && text[i + 1] === '\n') i++;
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

function coerce(cell: string): number | string | boolean | null {
  const t = cell.trim();
  if (t === '') return null;
  if (/^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(t)) {
    const n = Number(t);
    if (Number.isFinite(n)) return n;
  }
  if (t === 'true' || t === 'false') return t === 'true';
  return t;
}

export function detectColumnTypes(rows: (number | string | boolean | null)[][]): SheetTable['columnTypes'] {
  const width = rows[0]?.length ?? 0;
  const types: SheetTable['columnTypes'] = [];
  for (let c = 0; c < width; c++) {
    let seen: 'number' | 'string' | 'boolean' | null = null;
    let mixed = false;
    for (const row of rows) {
      const v = row[c];
      if (v == null) continue;
      const t = typeof v === 'number' ? 'number' : typeof v === 'boolean' ? 'boolean' : 'string';
      if (!seen) seen = t;
      else if (seen !== t) mixed = true;
    }
    types.push(mixed || seen === 'string' ? 'string' : seen ?? 'missing');
  }
  return types;
}

export function extractCsv(buffer: Buffer): Extraction {
  const raw: SheetTable[] = testParse(buffer);
  const warnings: string[] = [];
  if (raw.length === 0) warnings.push('CSV contained no rows.');
  const blocks = raw.flatMap((sheet) => {
    const lines: string[] = [];
    lines.push(`Sheet: ${sheet.sheetName}`);
    lines.push(`Columns: ${sheet.headers.join(', ')}`);
    for (const row of sheet.rows.slice(0, 200)) {
      lines.push(row.map((c) => (c == null ? '' : String(c))).join(', '));
    }
    return [{ text: lines.join('\n'), section: sheet.sheetName }];
  });
  return {
    blocks,
    tables: raw,
    images: 0,
    sheets: raw.map((s) => s.sheetName),
    warnings,
    metadata: { rows: raw.reduce((n, s) => n + s.rows.length, 0) },
  };
}

function testParse(buffer: Buffer): SheetTable[] {
  const text = buffer.toString('utf8');
  const grid = parseCsv(text);
  if (grid.length === 0) return [];
  const headers = grid[0].map((h, i) => h.trim() || `Column ${i + 1}`);
  const body = grid.slice(1).map((r) => headers.map((_, i) => coerce(r[i] ?? '')));
  return [
    {
      sheetName: 'Sheet1',
      headers,
      rows: body,
      columnTypes: detectColumnTypes(body),
    },
  ];
}
