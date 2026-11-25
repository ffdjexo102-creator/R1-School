// ─── R1 File System: extraction dispatcher ───────────────────────────────────
// One entry point: buffer + MIME → Extraction. Unknown/unimplemented types
// return a failed status (never an exception bubble to the route).

import { extractCsv } from './csv';
import { extractSvg } from './svg';
import type { Extraction } from './types';

export type ExtractionOutcome =
  | { ok: true; extraction: Extraction }
  | { ok: false; error: string };

async function imageMetadata(buffer: Buffer, mime: string): Promise<Extraction> {
  const warnings: string[] = [];
  let width: number | null = null;
  let height: number | null = null;

  if (mime === 'image/png' && buffer.length >= 24 && buffer[0] === 0x89) {
    width = buffer.readUInt32BE(16);
    height = buffer.readUInt32BE(20);
  } else if (mime === 'image/jpeg') {
    // Scan for SOF0/SOF2 markers.
    let i = 2;
    while (i < buffer.length - 9) {
      if (buffer[i] !== 0xff) { i++; continue; }
      const marker = buffer[i + 1];
      if (marker >= 0xc0 && marker <= 0xc2) {
        height = buffer.readUInt16BE(i + 5);
        width = buffer.readUInt16BE(i + 7);
        break;
      }
      if (marker === 0xd8 || marker === 0x01) { i += 2; continue; }
      const len = buffer.readUInt16BE(i + 2);
      i += 2 + len;
    }
    if (width == null) warnings.push('JPEG dimensions could not be determined.');
  }

  return {
    blocks: [{ text: width && height ? `${width}×${height}` : 'Image', section: 'Metadata' }],
    tables: [],
    images: 1,
    sheets: [],
    warnings,
    metadata: { width, height },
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
    switch (mime) {
      case 'text/csv':
        return { ok: true, extraction: extractCsv(buffer) };
      case 'image/svg+xml':
        return { ok: true, extraction: extractSvg(buffer) };
      case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': {
        const { extractDocx } = await import('./docx');
        return { ok: true, extraction: await extractDocx(buffer) };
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
        return { ok: true, extraction: await imageMetadata(buffer, mime) };
      case 'video/mp4':
      case 'video/webm':
      case 'audio/mpeg':
      case 'audio/wav':
        return { ok: true, extraction: mediaMetadata(mime) };
      default:
        return { ok: false, error: `No extractor for ${mime}.` };
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Extraction failed.' };
  }
}
