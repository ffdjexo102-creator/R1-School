// ─── R1 Image Inspection & MIME Normalization ────────────────────────────────
// Pure, zero-dependency binary header inspection and MIME normalization shared
// across Presentation Studio, Presentation Generator, and R1 File System routes.
// Safe to import in both browser and Node.js runtimes.

export type CanonicalRasterMime = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
export type RasterImageExtension = 'png' | 'jpg' | 'webp' | 'gif';

export const RASTER_EXTENSION_BY_MIME: Record<CanonicalRasterMime, RasterImageExtension> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const GENERIC_BINARY_MIMES = new Set([
  '',
  'application/octet-stream',
  'binary/octet-stream',
  'application/unknown',
  'unknown',
]);

const IMAGE_MIME_ALIASES: Record<string, string> = {
  'image/png': 'image/png',
  'image/x-png': 'image/png',
  'application/png': 'image/png',
  'application/x-png': 'image/png',
  'image/apng': 'image/png',
  'image/jpeg': 'image/jpeg',
  'image/jpg': 'image/jpeg',
  'image/pjpeg': 'image/jpeg',
  'image/jfif': 'image/jpeg',
  'image/webp': 'image/webp',
  'image/x-webp': 'image/webp',
  'image/gif': 'image/gif',
  'image/x-gif': 'image/gif',
};

const RASTER_EXT_TO_MIME: Record<string, CanonicalRasterMime> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jpe: 'image/jpeg',
  jfif: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

const MIME_LABEL: Record<CanonicalRasterMime, string> = {
  'image/png': 'PNG',
  'image/jpeg': 'JPEG',
  'image/webp': 'WebP',
  'image/gif': 'GIF',
};

function readExtension(filename?: string): string {
  if (!filename) return '';
  const clean = filename.split(/[\\/]/).pop() ?? filename;
  const dot = clean.lastIndexOf('.');
  if (dot < 0 || dot === clean.length - 1) return '';
  return clean.slice(dot + 1).trim().toLowerCase();
}

function readAscii(bytes: Uint8Array, start: number, end: number): string {
  let out = '';
  for (let i = start; i < end && i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function u16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function u16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function u24LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

function u32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function u32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

/**
 * Normalize browser/OS image MIME quirks (e.g. `image/x-png`, `image/jpg`,
 * `image/pjpeg`, parameters like `image/png; charset=utf-8`, or empty /
 * `application/octet-stream` inferred from the filename extension).
 */
export function normalizeImageMime(rawMime: string, filename?: string): string {
  const base = (rawMime ?? '').split(';')[0].trim().toLowerCase();
  if (base && IMAGE_MIME_ALIASES[base]) {
    return IMAGE_MIME_ALIASES[base];
  }
  if (GENERIC_BINARY_MIMES.has(base)) {
    const ext = readExtension(filename);
    if (ext && RASTER_EXT_TO_MIME[ext]) {
      return RASTER_EXT_TO_MIME[ext];
    }
    return '';
  }
  return base;
}

/** True when filename ends with a supported raster image extension. */
export function isSupportedImageExtension(filename: string, allowGif = true): boolean {
  const ext = readExtension(filename);
  const mapped = RASTER_EXT_TO_MIME[ext];
  if (!mapped) return false;
  if (!allowGif && mapped === 'image/gif') return false;
  return true;
}

/** Cross-realm safe multipart file/blob check for Next.js FormData entries. */
export function isUploadBlobLike(value: unknown): value is Blob & { name?: string } {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { arrayBuffer?: unknown; size?: unknown };
  return typeof candidate.arrayBuffer === 'function' && typeof candidate.size === 'number';
}

export type RasterImageInspection =
  | {
      ok: true;
      mimeType: CanonicalRasterMime;
      extension: RasterImageExtension;
      width: number;
      height: number;
    }
  | {
      ok: false;
      reason: 'empty' | 'unsupported' | 'corrupted';
      error: string;
    };

function isCanonicalRasterMime(mime: string): mime is CanonicalRasterMime {
  return (
    mime === 'image/png' ||
    mime === 'image/jpeg' ||
    mime === 'image/webp' ||
    mime === 'image/gif'
  );
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function hasPrefix(bytes: Uint8Array, prefix: number[]): boolean {
  if (bytes.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (bytes[i] !== prefix[i]) return false;
  }
  return true;
}

function inspectPng(bytes: Uint8Array): RasterImageInspection {
  if (bytes.length < 24 || !hasPrefix(bytes, PNG_SIG)) {
    return { ok: false, reason: 'corrupted', error: 'Corrupted or incomplete PNG image.' };
  }
  const ihdrLen = u32BE(bytes, 8);
  const ihdrType = readAscii(bytes, 12, 16);
  if (ihdrLen !== 13 || ihdrType !== 'IHDR') {
    return { ok: false, reason: 'corrupted', error: 'Corrupted PNG header (invalid IHDR chunk).' };
  }
  const width = u32BE(bytes, 16);
  const height = u32BE(bytes, 20);
  if (width <= 0 || height <= 0 || width > 65_535 || height > 65_535) {
    return { ok: false, reason: 'corrupted', error: 'Corrupted PNG dimensions.' };
  }
  return { ok: true, mimeType: 'image/png', extension: 'png', width, height };
}

function isJpegSofMarker(marker: number): boolean {
  // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15 (excludes DHT 0xC4, JPG 0xC8, DAC 0xCC)
  return (
    (marker >= 0xc0 && marker <= 0xc3) ||
    (marker >= 0xc5 && marker <= 0xc7) ||
    (marker >= 0xc9 && marker <= 0xcb) ||
    (marker >= 0xcd && marker <= 0xcf)
  );
}

function inspectJpeg(bytes: Uint8Array): RasterImageInspection {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    return { ok: false, reason: 'corrupted', error: 'Corrupted or incomplete JPEG image.' };
  }

  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) {
      return { ok: false, reason: 'corrupted', error: 'Corrupted JPEG marker stream.' };
    }
    while (i < bytes.length && bytes[i] === 0xff) {
      i += 1;
    }
    if (i >= bytes.length) {
      return { ok: false, reason: 'corrupted', error: 'Truncated JPEG marker.' };
    }
    const marker = bytes[i++];
    if (marker === 0x00) {
      return { ok: false, reason: 'corrupted', error: 'Corrupted JPEG marker sequence.' };
    }
    // Standalone markers with no length field.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (marker === 0xd9) {
      break;
    }
    if (i + 2 > bytes.length) {
      return { ok: false, reason: 'corrupted', error: 'Truncated JPEG segment header.' };
    }
    const segLen = u16BE(bytes, i);
    if (segLen < 2 || i + segLen > bytes.length) {
      return { ok: false, reason: 'corrupted', error: 'Truncated JPEG segment payload.' };
    }
    if (isJpegSofMarker(marker)) {
      if (segLen < 8 || i + 7 >= bytes.length) {
        return { ok: false, reason: 'corrupted', error: 'Truncated JPEG frame header.' };
      }
      const height = u16BE(bytes, i + 3);
      const width = u16BE(bytes, i + 5);
      if (width <= 0 || height <= 0) {
        return { ok: false, reason: 'corrupted', error: 'Corrupted JPEG dimensions.' };
      }
      return { ok: true, mimeType: 'image/jpeg', extension: 'jpg', width, height };
    }
    if (marker === 0xda) {
      // Start of Scan reached without an SOF frame header.
      break;
    }
    i += segLen;
  }

  return { ok: false, reason: 'corrupted', error: 'Corrupted or incomplete JPEG image.' };
}

function inspectWebp(bytes: Uint8Array): RasterImageInspection {
  if (
    bytes.length < 20 ||
    readAscii(bytes, 0, 4) !== 'RIFF' ||
    readAscii(bytes, 8, 12) !== 'WEBP'
  ) {
    return { ok: false, reason: 'corrupted', error: 'Corrupted or incomplete WebP image.' };
  }

  const riffSize = u32LE(bytes, 4);
  if (riffSize < 12) {
    return { ok: false, reason: 'corrupted', error: 'Corrupted WebP RIFF container.' };
  }

  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const fourcc = readAscii(bytes, offset, offset + 4);
    const chunkSize = u32LE(bytes, offset + 4);
    const payload = offset + 8;
    if (chunkSize === 0 || payload + chunkSize > bytes.length) {
      return { ok: false, reason: 'corrupted', error: 'Truncated WebP chunk.' };
    }

    if (fourcc === 'VP8X') {
      if (chunkSize < 10 || payload + 10 > bytes.length) {
        return { ok: false, reason: 'corrupted', error: 'Corrupted WebP VP8X header.' };
      }
      const width = 1 + u24LE(bytes, payload + 4);
      const height = 1 + u24LE(bytes, payload + 7);
      if (width <= 0 || height <= 0) {
        return { ok: false, reason: 'corrupted', error: 'Corrupted WebP dimensions.' };
      }
      return { ok: true, mimeType: 'image/webp', extension: 'webp', width, height };
    }

    if (fourcc === 'VP8 ') {
      if (chunkSize < 10 || payload + 10 > bytes.length) {
        return { ok: false, reason: 'corrupted', error: 'Corrupted WebP VP8 bitstream.' };
      }
      const isKeyframe = (bytes[payload] & 1) === 0;
      const syncOk =
        bytes[payload + 3] === 0x9d &&
        bytes[payload + 4] === 0x01 &&
        bytes[payload + 5] === 0x2a;
      if (!isKeyframe || !syncOk) {
        return { ok: false, reason: 'corrupted', error: 'Corrupted WebP VP8 frame header.' };
      }
      const width = u16LE(bytes, payload + 6) & 0x3fff;
      const height = u16LE(bytes, payload + 8) & 0x3fff;
      if (width <= 0 || height <= 0) {
        return { ok: false, reason: 'corrupted', error: 'Corrupted WebP dimensions.' };
      }
      return { ok: true, mimeType: 'image/webp', extension: 'webp', width, height };
    }

    if (fourcc === 'VP8L') {
      if (chunkSize < 5 || payload + 5 > bytes.length || bytes[payload] !== 0x2f) {
        return { ok: false, reason: 'corrupted', error: 'Corrupted WebP VP8L lossless header.' };
      }
      const bits = u32LE(bytes, payload + 1);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      return { ok: true, mimeType: 'image/webp', extension: 'webp', width, height };
    }

    offset = payload + chunkSize + (chunkSize & 1);
  }

  return { ok: false, reason: 'corrupted', error: 'Corrupted or incomplete WebP image.' };
}

function inspectGif(bytes: Uint8Array, allowGif: boolean): RasterImageInspection {
  if (!allowGif) {
    return {
      ok: false,
      reason: 'unsupported',
      error: 'GIF images are not supported here. Use PNG, JPEG, or WebP.',
    };
  }
  if (bytes.length < 10) {
    return { ok: false, reason: 'corrupted', error: 'Corrupted or incomplete GIF image.' };
  }
  const width = u16LE(bytes, 6);
  const height = u16LE(bytes, 8);
  if (width <= 0 || height <= 0) {
    return { ok: false, reason: 'corrupted', error: 'Corrupted GIF dimensions.' };
  }
  return { ok: true, mimeType: 'image/gif', extension: 'gif', width, height };
}

/**
 * Inspect uploaded bytes against actual image magic headers (PNG, JPEG, WebP,
 * and optionally GIF). Normalizes browser/OS MIME quirks by validating the real
 * image structure rather than trusting client-declared `file.type`.
 */
export function inspectRasterImage(
  bytes: Uint8Array,
  options?: { filename?: string; mimeType?: string; allowGif?: boolean },
): RasterImageInspection {
  if (!bytes || bytes.byteLength === 0) {
    return { ok: false, reason: 'empty', error: 'Image file is empty.' };
  }

  const allowGif = options?.allowGif ?? true;

  // 1. Sniff real magic bytes first — valid PNG/JPEG/WebP succeeds even if the
  //    client reported `""`, `application/octet-stream`, `image/x-png`,
  //    `image/jpg`, or saved a PNG under `.jpg`.
  if (hasPrefix(bytes, [0x89, 0x50, 0x4e, 0x47])) {
    return inspectPng(bytes);
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    return inspectJpeg(bytes);
  }
  if (bytes.length >= 4 && readAscii(bytes, 0, 4) === 'RIFF') {
    if (bytes.length >= 12 && readAscii(bytes, 8, 12) === 'WEBP') {
      return inspectWebp(bytes);
    }
    // Partial RIFF/WEBP or non-WebP RIFF (e.g., WAV/AVI) — check if claimed WebP.
    const claimed = normalizeImageMime(options?.mimeType ?? '', options?.filename);
    if (claimed === 'image/webp' || readExtension(options?.filename) === 'webp') {
      return { ok: false, reason: 'corrupted', error: 'Corrupted or incomplete WebP image.' };
    }
    return {
      ok: false,
      reason: 'unsupported',
      error: allowGif
        ? 'Only PNG, JPEG, WebP, or GIF images are allowed.'
        : 'Only PNG, JPEG, or WebP images are supported.',
    };
  }
  const gifSig = bytes.length >= 6 ? readAscii(bytes, 0, 6) : '';
  if (gifSig === 'GIF87a' || gifSig === 'GIF89a') {
    return inspectGif(bytes, allowGif);
  }
  if (bytes.length >= 4 && readAscii(bytes, 0, 4) === 'GIF8') {
    return allowGif
      ? { ok: false, reason: 'corrupted', error: 'Corrupted or incomplete GIF image.' }
      : { ok: false, reason: 'unsupported', error: 'GIF images are not supported here. Use PNG, JPEG, or WebP.' };
  }

  // 2. Bytes did not match any supported raster header: distinguish a
  //    corrupted/spoofed raster claim from a genuinely unsupported file type.
  const normalizedMime = normalizeImageMime(options?.mimeType ?? '', options?.filename);
  const extMime = RASTER_EXT_TO_MIME[readExtension(options?.filename)];

  if (!allowGif && (normalizedMime === 'image/gif' || extMime === 'image/gif')) {
    return {
      ok: false,
      reason: 'unsupported',
      error: 'GIF images are not supported here. Use PNG, JPEG, or WebP.',
    };
  }

  const claimedRaster: CanonicalRasterMime | null = isCanonicalRasterMime(normalizedMime)
    ? normalizedMime
    : extMime ?? null;

  if (claimedRaster && (allowGif || claimedRaster !== 'image/gif')) {
    return {
      ok: false,
      reason: 'corrupted',
      error: `File does not contain valid ${MIME_LABEL[claimedRaster]} image data.`,
    };
  }

  return {
    ok: false,
    reason: 'unsupported',
    error: allowGif
      ? 'Only PNG, JPEG, WebP, or GIF images are allowed.'
      : 'Only PNG, JPEG, or WebP images are supported.',
  };
}
