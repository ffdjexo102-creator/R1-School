// ─── SVG extractor ───────────────────────────────────────────────────────────
// Extracts accessible text: <title>, <desc>, <text> elements. Never renders
// SVG (no rasterization) — text metadata only.

import type { Extraction } from './types';

export function extractSvg(buffer: Buffer): Extraction {
  const xml = buffer.toString('utf8');
  const warnings: string[] = [];
  const blocks: { text: string; section: string | null }[] = [];

  const grab = (tag: string): string[] => {
    const out: string[] = [];
    const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'gi');
    let m: RegExpExecArray | null;
    while ((m = re.exec(xml)) !== null) {
      const inner = m[1].replace(/<[^>]+>/g, '').trim();
      if (inner) out.push(inner);
    }
    return out;
  };

  for (const t of grab('title')) blocks.push({ text: t, section: 'Title' });
  for (const d of grab('desc')) blocks.push({ text: d, section: 'Description' });
  const texts = grab('text');
  if (texts.length) blocks.push({ text: texts.join('\n'), section: 'Text' });
  if (!blocks.length) warnings.push('SVG contained no extractable text.');

  return {
    blocks,
    tables: [],
    images: 0,
    sheets: [],
    warnings,
    metadata: { textNodes: texts.length },
  };
}
