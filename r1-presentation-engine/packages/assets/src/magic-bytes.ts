import { R1EngineError } from '@r1/contracts';
import { MAX_IMAGE_BYTES } from '@r1/security';

export const MAX_RAW_DOWNLOAD_BYTES = 10 * 1024 * 1024; // 10 MB download ceiling before compression

export type DetectedImageFormat = 'jpeg' | 'png' | 'webp' | 'avif' | 'svg';

/**
 * Validates binary magic bytes strictly — never trusts HTTP Content-Type or extensions.
 * Rejects executables (MZ/ELF), HTML/JS payloads, and unknown binary formats.
 */
export function sniffImageMagicBytes(bytes: Uint8Array): DetectedImageFormat {
  if (bytes.byteLength === 0) {
    throw new R1EngineError('ASSET_RESOLUTION_ERROR', 'Asset buffer is empty');
  }
  if (bytes.byteLength > MAX_RAW_DOWNLOAD_BYTES) {
    throw new R1EngineError(
      'ASSET_RESOLUTION_ERROR',
      `Raw image exceeds ${MAX_RAW_DOWNLOAD_BYTES} byte download ceiling`,
      { bytes: bytes.byteLength, limit: MAX_RAW_DOWNLOAD_BYTES },
    );
  }

  // Reject executable signatures immediately (MZ = PE/EXE, \x7FELF = ELF)
  if (bytes.byteLength >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a) {
    throw new R1EngineError('ASSET_RESOLUTION_ERROR', 'Executable payload (PE/MZ) rejected');
  }
  if (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x7f &&
    bytes[1] === 0x45 &&
    bytes[2] === 0x4c &&
    bytes[3] === 0x46
  ) {
    throw new R1EngineError('ASSET_RESOLUTION_ERROR', 'Executable payload (ELF) rejected');
  }

  // JPEG: FF D8 FF
  if (bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }

  // WebP: RIFF????WEBP
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }

  // AVIF: ????ftypavif or ftypavis
  if (bytes.byteLength >= 12) {
    const ftyp = String.fromCharCode(
      bytes[4] ?? 0,
      bytes[5] ?? 0,
      bytes[6] ?? 0,
      bytes[7] ?? 0,
      bytes[8] ?? 0,
      bytes[9] ?? 0,
      bytes[10] ?? 0,
      bytes[11] ?? 0,
    );
    if (ftyp === 'ftypavif' || ftyp === 'ftypavis') {
      return 'avif';
    }
  }

  // SVG: allow optional UTF-8 BOM + whitespace + <?xml ...?> prolog before <svg
  const head = Buffer.from(bytes.subarray(0, Math.min(512, bytes.byteLength)))
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .trimStart();

  if (/^(?:<!doctype\s+html|<html|<script|<body)/i.test(head)) {
    throw new R1EngineError('ASSET_RESOLUTION_ERROR', 'HTML/script payload disguised as image rejected');
  }
  if (/^(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(head)) {
    return 'svg';
  }

  throw new R1EngineError('ASSET_RESOLUTION_ERROR', 'Unrecognized or invalid image magic bytes');
}

export function assertPackagedAssetSize(bytes: Uint8Array, limit = MAX_IMAGE_BYTES): void {
  if (bytes.byteLength > limit) {
    throw new R1EngineError(
      'ASSET_RESOLUTION_ERROR',
      `Packaged asset exceeds ${limit} byte limit (${bytes.byteLength} bytes)`,
      { bytes: bytes.byteLength, limit },
    );
  }
}
