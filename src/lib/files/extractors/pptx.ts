// ─── PPTX extractor (JSZip + OOXML slide/table/notes parsing) ───────────────
// Extracts slide titles, structured body paragraphs, tables (<a:tbl>), speaker
// notes (ppt/notesSlides/notesSlideN.xml), and embedded media count with
// per-slide provenance so decks generated from PowerPoint source files stay
// faithful to the source facts and structure.

import JSZip from 'jszip';
import type { SourceBlock } from '../chunking';
import { MAX_TEXT_EXTRACTION_CHARS } from '../validation';
import { detectColumnTypes } from './csv';
import type { Extraction, SheetTable } from './types';

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number.parseInt(n, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function paragraphLinesFromXml(xml: string): string[] {
  const lines: string[] = [];
  const pRe = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = pRe.exec(xml)) !== null) {
    const tRe = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g;
    const parts: string[] = [];
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRe.exec(pMatch[1])) !== null) {
      const clean = decodeXmlEntities(tMatch[1]).replace(/\s+/g, ' ').trim();
      if (clean) parts.push(clean);
    }
    const line = parts.join(' ').trim();
    if (line) lines.push(line);
  }
  return lines;
}

function tablesFromSlideXml(xml: string, slideNumber: number, slideLabel: string): SheetTable[] {
  const tables: SheetTable[] = [];
  const tblRe = /<a:tbl\b[^>]*>([\s\S]*?)<\/a:tbl>/g;
  let tblMatch: RegExpExecArray | null;
  let tableIdx = 0;
  while ((tblMatch = tblRe.exec(xml)) !== null) {
    const rows: string[][] = [];
    const trRe = /<a:tr\b[^>]*>([\s\S]*?)<\/a:tr>/g;
    let trMatch: RegExpExecArray | null;
    while ((trMatch = trRe.exec(tblMatch[1])) !== null) {
      const cells: string[] = [];
      const tcRe = /<a:tc\b[^>]*>([\s\S]*?)<\/a:tc>/g;
      let tcMatch: RegExpExecArray | null;
      while ((tcMatch = tcRe.exec(trMatch[1])) !== null) {
        const cellText = paragraphLinesFromXml(tcMatch[1]).join(' ').trim();
        cells.push(cellText);
      }
      if (cells.some((c) => c.length > 0)) {
        rows.push(cells);
      }
    }
    if (rows.length >= 2) {
      tableIdx += 1;
      const headers = rows[0].map((h, i) => h || `Column ${i + 1}`);
      const body = rows.slice(1).map((r) => headers.map((_, i) => (r[i] ?? '') || null));
      tables.push({
        sheetName: `${slideLabel || `Slide ${slideNumber}`} · Table ${tableIdx}`,
        headers,
        rows: body,
        columnTypes: detectColumnTypes(body),
      });
    }
  }
  return tables;
}

export async function extractPptx(buffer: Buffer): Promise<Extraction> {
  const zip = await JSZip.loadAsync(buffer);
  const warnings: string[] = [];
  const blocks: SourceBlock[] = [];
  const tables: SheetTable[] = [];

  const slideEntries = Object.keys(zip.files)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
    .sort((a, b) => Number(a.match(/slide(\d+)\.xml$/)![1]) - Number(b.match(/slide(\d+)\.xml$/)![1]));

  if (slideEntries.length === 0) {
    return {
      blocks: [],
      tables: [],
      images: 0,
      sheets: [],
      warnings: ['PPTX contained no slides.'],
      metadata: { slideCount: 0 },
    };
  }

  let totalChars = 0;
  let truncated = false;

  for (const entry of slideEntries) {
    const slideNumber = Number(entry.match(/slide(\d+)\.xml$/)![1]);
    const xml = await zip.file(entry)!.async('string');

    // Look for an explicit title shape first, then fall back to the first text line.
    const titleSpMatch = /<p:sp\b[^>]*>[\s\S]*?<p:ph\b[^>]*type=["'](?:title|ctrTitle)["'][\s\S]*?<\/p:sp>/i.exec(xml);
    const titleLines = titleSpMatch ? paragraphLinesFromXml(titleSpMatch[0]) : [];
    const allLines = paragraphLinesFromXml(xml);
    const section = (titleLines[0] || allLines[0] || `Slide ${slideNumber}`).slice(0, 140);

    // Strip table runs from paragraph text when tables exist separately so facts are clean.
    const xmlWithoutTables = xml.replace(/<a:tbl\b[\s\S]*?<\/a:tbl>/g, '');
    const bodyLines = paragraphLinesFromXml(xmlWithoutTables);
    const slideTables = tablesFromSlideXml(xml, slideNumber, section);
    tables.push(...slideTables);

    const bodyText = bodyLines.join('\n').trim();
    if (bodyText && !truncated) {
      const remaining = MAX_TEXT_EXTRACTION_CHARS - totalChars;
      if (remaining <= 0) {
        truncated = true;
      } else {
        const piece = bodyText.slice(0, remaining);
        blocks.push({ text: piece, page: slideNumber, section });
        totalChars += piece.length;
        if (piece.length < bodyText.length) truncated = true;
      }
    }

    // Speaker notes associated with slide N (check rels first, fall back to same-numbered notesSlide).
    let notesPath: string | null = null;
    const relsEntry = `ppt/slides/_rels/slide${slideNumber}.xml.rels`;
    const relsFile = zip.file(relsEntry);
    if (relsFile) {
      const relsXml = await relsFile.async('string');
      const m = /Target=["']\.\.\/notesSlides\/(notesSlide\d+\.xml)["']/i.exec(relsXml);
      if (m) notesPath = `ppt/notesSlides/${m[1]}`;
    }
    if (!notesPath) {
      const direct = `ppt/notesSlides/notesSlide${slideNumber}.xml`;
      if (zip.file(direct)) notesPath = direct;
    }
    if (notesPath && !truncated) {
      const notesFile = zip.file(notesPath);
      if (notesFile) {
        const notesXml = await notesFile.async('string');
        const notesLines = paragraphLinesFromXml(notesXml).filter((l) => !/^\d+$/.test(l));
        const notesText = notesLines.join('\n').trim();
        if (notesText) {
          const remaining = MAX_TEXT_EXTRACTION_CHARS - totalChars;
          if (remaining > 0) {
            const piece = notesText.slice(0, remaining);
            blocks.push({
              text: piece,
              page: slideNumber,
              section: `${section} (Speaker Notes)`,
            });
            totalChars += piece.length;
            if (piece.length < notesText.length) truncated = true;
          } else {
            truncated = true;
          }
        }
      }
    }
  }

  if (truncated) {
    warnings.push(`PPTX text exceeded ${MAX_TEXT_EXTRACTION_CHARS.toLocaleString()} character cap and was truncated.`);
  }
  if (blocks.length === 0 && tables.length === 0) {
    warnings.push('PPTX contained no extractable text or tables.');
  }

  const images = Object.keys(zip.files).filter((k) => k.startsWith('ppt/media/') && !zip.files[k].dir).length;

  return {
    blocks,
    tables,
    images,
    sheets: [],
    warnings,
    metadata: { slideCount: slideEntries.length, characters: totalChars },
  };
}
