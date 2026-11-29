// ─── Plain text & Markdown extractor ─────────────────────────────────────────
// Parses UTF-8 text and Markdown files into structured heading sections and
// pipe-delimited Markdown tables, capped to MAX_TEXT_EXTRACTION_CHARS.

import type { SourceBlock } from '../chunking';
import { MAX_TEXT_EXTRACTION_CHARS } from '../validation';
import { detectColumnTypes } from './csv';
import type { Extraction, SheetTable } from './types';

function parseMarkdownTables(lines: string[]): SheetTable[] {
  const tables: SheetTable[] = [];
  let idx = 0;

  const splitRow = (line: string) =>
    line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());

  const isSeparator = (line: string) =>
    /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line);

  for (let i = 0; i < lines.length - 1; i += 1) {
    const headerLine = lines[i];
    const sepLine = lines[i + 1];
    if (!headerLine.includes('|') || !isSeparator(sepLine)) continue;

    const headers = splitRow(headerLine);
    if (headers.length < 2) continue;

    const rows: (string | number | boolean | null)[][] = [];
    let j = i + 2;
    while (j < lines.length && lines[j].includes('|') && lines[j].trim().length > 0) {
      const row = splitRow(lines[j]);
      rows.push(
        headers.map((_, colIdx) => {
          const raw = row[colIdx] ?? '';
          if (raw === '') return null;
          if (/^-?\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
          return raw;
        }),
      );
      j += 1;
    }

    if (rows.length > 0) {
      idx += 1;
      tables.push({
        sheetName: `Markdown Table ${idx}`,
        headers: headers.map((h, k) => h || `Column ${k + 1}`),
        rows,
        columnTypes: detectColumnTypes(rows),
      });
    }
    i = j - 1;
  }

  return tables;
}

export function extractTextFile(buffer: Buffer, mime: string): Extraction {
  const warnings: string[] = [];
  let raw = buffer.toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

  if (raw.length > MAX_TEXT_EXTRACTION_CHARS) {
    raw = raw.slice(0, MAX_TEXT_EXTRACTION_CHARS);
    warnings.push(`Text exceeded ${MAX_TEXT_EXTRACTION_CHARS.toLocaleString()} character cap and was truncated.`);
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      blocks: [],
      tables: [],
      images: 0,
      sheets: [],
      warnings: ['Text file contained no readable content.'],
      metadata: { characters: 0 },
    };
  }

  const lines = trimmed.split('\n');
  const isMarkdown = mime === 'text/markdown' || /^#{1,3}\s+\S/m.test(trimmed);
  const blocks: SourceBlock[] = [];
  let tables: SheetTable[] = [];

  if (isMarkdown) {
    tables = parseMarkdownTables(lines);
    let currentSection: string | null = null;
    let buf: string[] = [];

    const flush = () => {
      const joined = buf.join('\n').trim();
      if (joined) blocks.push({ text: joined, page: null, section: currentSection });
      buf = [];
    };

    for (const line of lines) {
      const heading = /^#{1,4}\s+(.+?)\s*#*$/.exec(line);
      if (heading) {
        flush();
        currentSection = heading[1].trim().slice(0, 140);
        buf.push(currentSection);
      } else {
        buf.push(line);
      }
    }
    flush();
  } else {
    const paragraphs = trimmed.split(/\n{2,}/);
    let current = '';
    for (const p of paragraphs) {
      const clean = p.trim();
      if (!clean) continue;
      if ((current + '\n\n' + clean).length > 1600 && current) {
        blocks.push({ text: current, page: null, section: null });
        current = clean;
      } else {
        current = current ? `${current}\n\n${clean}` : clean;
      }
    }
    if (current) blocks.push({ text: current, page: null, section: null });
  }

  return {
    blocks,
    tables,
    images: 0,
    sheets: [],
    warnings,
    metadata: { characters: trimmed.length, sections: blocks.length },
  };
}
