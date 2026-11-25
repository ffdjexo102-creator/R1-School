// ─── PDF extractor (pdf-parse) ───────────────────────────────────────────────
// Per-page text with page-number provenance. Scanned/image PDFs yield little
// text — surfaced as a warning, never an exception.

import type { Extraction } from './types';

export async function extractPdf(buffer: Buffer): Promise<Extraction> {
  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  const result = await parser.getText();

  const warnings: string[] = [];
  const blocks: { text: string; section: string | null; page: number }[] = [];
  const pages: { text?: string; num?: number }[] = (result.pages as any[]) ?? [];

  if (pages.length) {
    for (const p of pages) {
      const text = (p.text ?? '').trim();
      const num = typeof p.num === 'number' ? p.num : null;
      if (text) {
        blocks.push({ text, section: null, page: num ?? blocks.length + 1 });
      }
    }
  } else {
    const text = (result.text ?? '').trim();
    if (text) blocks.push({ text, section: null, page: 1 });
  }

  if (!blocks.length) {
    warnings.push('No extractable text found. Scanned/image PDF?');
  }

  return {
    blocks,
    tables: [],
    images: 0,
    sheets: [],
    warnings,
    metadata: {
      pages: pages.length || 1,
      characters: result.text?.length ?? 0,
    },
  };
}
