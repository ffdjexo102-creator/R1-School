// ─── DOCX extractor (mammoth) ────────────────────────────────────────────────
// Extracts headings (as sections), paragraphs, tables, and embedded-image
// count. Original bytes stay in the file store untouched.

import type { Extraction, SheetTable } from './types';
import { detectColumnTypes } from './csv';

interface DocxParts {
  text: string;
  html: string;
}

async function mammothParts(buffer: Buffer): Promise<DocxParts> {
  const mammothMod = await import('mammoth');
  const mammoth = mammothMod.default ?? mammothMod;
  const [raw, html] = await Promise.all([
    mammoth.extractRawText({ buffer }),
    mammoth.convertToHtml({ buffer }),
  ]);
  return { text: raw.value, html: html.value };
}

function sectionsFromHtml(html: string): { text: string; section: string | null }[] {
  const blocks: { text: string; section: string | null }[] = [];
  let current: string | null = null;
  let lines: string[] = [];

  const flush = () => {
    const joined = lines.join('\n').trim();
    if (joined) blocks.push({ text: joined, section: current });
    lines = [];
  };

  const re = /<(h[1-6]|p|li|tr)[^>]*>([\s\S]*?)<\/\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const tag = m[1].toLowerCase();
    const inner = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!inner) continue;
    if (/^h[1-6]$/.test(tag)) {
      flush();
      current = inner;
      lines.push(inner);
    } else if (tag === 'tr') {
      lines.push(inner);
    } else {
      lines.push(inner);
    }
  }
  flush();
  return blocks;
}

function tablesFromHtml(html: string): SheetTable[] {
  const tables: SheetTable[] = [];
  const re = /<table[^>]*>([\s\S]*?)<\/table>/gi;
  let m: RegExpExecArray | null;
  let idx = 0;
  while ((m = re.exec(html)) !== null) {
    const rows: string[][] = [];
    const trRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let tr: RegExpExecArray | null;
    while ((tr = trRe.exec(m[1])) !== null) {
      const cells: string[] = [];
      const tdRe = /<(th|td)[^>]*>([\s\S]*?)<\/\1>/gi;
      let td: RegExpExecArray | null;
      while ((td = tdRe.exec(tr[1])) !== null) {
        cells.push(td[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
      }
      if (cells.length) rows.push(cells);
    }
    if (rows.length) {
      const headers = rows[0];
      const body = rows.slice(1).map((r) => headers.map((_, i) => (r[i] ?? '') || null));
      tables.push({
        sheetName: `Table ${++idx}`,
        headers,
        rows: body,
        columnTypes: detectColumnTypes(body),
      });
    }
  }
  return tables;
}

export async function extractDocx(buffer: Buffer): Promise<Extraction> {
  const { text, html } = await mammothParts(buffer);
  const warnings: string[] = [];
  if (!text.trim()) warnings.push('DOCX contained no extractable text.');

  const blocks = sectionsFromHtml(html);
  if (!blocks.length && text.trim()) {
    blocks.push({ text: text.trim(), section: null });
  }
  const tables = tablesFromHtml(html);
  const images = (html.match(/<img\b/g) ?? []).length;

  return {
    blocks,
    tables,
    images,
    sheets: [],
    warnings,
    metadata: { characters: text.length, paragraphs: blocks.length },
  };
}
