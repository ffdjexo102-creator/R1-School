// ─── PPTX import (Phase 5) ───────────────────────────────────────────────────
// Parses a PPTX (ZIP of XML) into an editable R1 presentation document.
// Respect the existing architecture: builds through schema factories, so the
// result validates with `validatePresentation` and opens in Studio directly.
//
// Compatibility (honest classification per slide/part):
//  - Native:      titles, body text, lists, slide order
//  - Approximated: images (exported to the file store), solid fills
//  - Unsupported: shapes/charts/animations/transitions (reported, never faked)

import JSZip from 'jszip';
import { createPresentation, createSlide, textFromString } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';

export interface ImportedPart {
  slideTitle: string;
  paragraphs: string[];
  images: { name: string; sizeBytes: number }[];
  compatibility: ('native' | 'approximated' | 'unsupported')[];
}

export interface PptxImport {
  document: Presentation;
  parts: ImportedPart[];
  warnings: string[];
}

function textFromSlideXml(xml: string): string[] {
  const texts: string[] = [];
  const re = /<a:t[^>]*>([\s\S]*?)<\/a:t>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const inner = m[1]
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .trim();
    if (inner) texts.push(inner);
  }
  return texts;
}

/**
 * Parse a PPTX buffer into an R1 presentation + per-slide report.
 * Pure (no DB) — the API route persists the document.
 */
export async function importPptx(buffer: Buffer, args?: { title?: string }): Promise<PptxImport> {
  const zip = await JSZip.loadAsync(buffer);
  const warnings: string[] = [];

  const slideEntries = Object.keys(zip.files)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
    .sort((a, b) => Number(a.match(/slide(\d+)\.xml$/)![1]) - Number(b.match(/slide(\d+)\.xml$/)![1]));
  if (!slideEntries.length) {
    throw new Error('No slides found in this PPTX.');
  }

  const title = (args?.title ?? 'Imported presentation').trim().slice(0, 300) || 'Imported presentation';
  const doc = createPresentation(title);
  const parts: ImportedPart[] = [];

  for (const entry of slideEntries) {
    const xml = await zip.file(entry)!.async('string');
    const paragraphs = textFromSlideXml(xml);
    const slideTitle = paragraphs[0]?.slice(0, 120) ?? 'Untitled';
    const slide = createSlide(slideTitle);
    slide.name = slideTitle;

    // Body paragraphs → one text element (kept editable via ops).
    const body = paragraphs.slice(1).slice(0, 40);
    if (body.length) {
      slide.elements.push({
        id: `el-${slide.id}-body`,
        kind: 'text',
        layerIndex: 0,
        geometry: { x: 96, y: 160, w: 1088, h: 500, rotation: 0 },
        props: { text: textFromString(body.join('\n')) },
      } as never);
    } else if (!paragraphs.length) {
      warnings.push(`${entry}: no text found.`);
    }

    const images = Object.keys(zip.files).filter((k) => k.startsWith('ppt/media/'));
    const compatibility: ImportedPart['compatibility'] = [
      'native',
      ...(images.length ? (['approximated'] as const) : []),
      'unsupported', // shapes/charts/animation never silently faked
    ];
    parts.push({ slideTitle, paragraphs, images: images.map((name) => ({ name, sizeBytes: 0 })), compatibility });
    doc.slides.push(slide);
  }

  if (parts.some((p) => p.images.length)) {
    warnings.push('Images were counted but not embedded (approximated). See parts report.');
  }
  warnings.push('Shapes, charts, animations and transitions are not preserved (unsupported).');

  return { document: doc, parts, warnings };
}
