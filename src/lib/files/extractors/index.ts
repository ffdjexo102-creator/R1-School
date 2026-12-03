// ─── R1 File System: extraction dispatcher ───────────────────────────────────
// One entry point: buffer + MIME → Extraction. Unknown/unimplemented types
// return a failed status (never an exception bubble to the route).

import { extractCsv } from './csv';
import { extractSvg } from './svg';
import { extractTextFile } from './text';
import type { Extraction } from './types';
import { inspectRasterImage, normalizeImageMime } from '../image-magic';

export type ExtractionOutcome =
  | { ok: true; extraction: Extraction }
  | { ok: false; error: string };

async function imageMetadata(buffer: Buffer, mime: string): Promise<ExtractionOutcome> {
  const inspected = inspectRasterImage(buffer, { mimeType: mime, allowGif: false });
  if (!inspected.ok) {
    return { ok: false, error: inspected.error };
  }
  return {
    ok: true,
    extraction: {
      blocks: [{ text: `${inspected.width}×${inspected.height}`, section: 'Metadata' }],
      tables: [],
      images: 1,
      sheets: [],
      warnings: [],
      metadata: {
        width: inspected.width,
        height: inspected.height,
        mimeType: inspected.mimeType,
      },
    },
  };
}

function mediaMetadata(mime: string): Extraction {
  return {
    blocks: [{ text: mime, section: 'Metadata' }],
    tables: [],
    images: 0,
    sheets: [],
    warnings: [],
    metadata: { mime },
  };
}

export async function extractFile(buffer: Buffer, mime: string): Promise<ExtractionOutcome> {
  try {
    const normalizedMime = normalizeImageMime(mime) || mime.split(';')[0].trim().toLowerCase();
    switch (normalizedMime) {
      case 'text/csv':
        return { ok: true, extraction: extractCsv(buffer) };
      case 'text/plain':
      case 'text/markdown':
        return { ok: true, extraction: extractTextFile(buffer, normalizedMime) };
      case 'image/svg+xml':
        return { ok: true, extraction: extractSvg(buffer) };
      case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': {
        const { extractDocx } = await import('./docx');
        return { ok: true, extraction: await extractDocx(buffer) };
      }
      case 'application/vnd.openxmlformats-officedocument.presentationml.presentation': {
        const { extractPptx } = await import('./pptx');
        return { ok: true, extraction: await extractPptx(buffer) };
      }
      case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': {
        const { extractXlsx } = await import('./xlsx');
        return { ok: true, extraction: extractXlsx(buffer) };
      }
      case 'application/pdf': {
        const { extractPdf } = await import('./pdf');
        return { ok: true, extraction: await extractPdf(buffer) };
      }
      case 'image/png':
      case 'image/jpeg':
      case 'image/webp':
        return await imageMetadata(buffer, normalizedMime);
      case 'video/mp4':
      case 'video/webm':
      case 'audio/mpeg':
      case 'audio/wav':
        return { ok: true, extraction: mediaMetadata(normalizedMime) };
      default:
        return { ok: false, error: `No extractor for ${mime}.` };
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Extraction failed.' };
  }
}
