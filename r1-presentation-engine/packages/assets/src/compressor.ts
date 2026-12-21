import sharp from 'sharp';
import type { AssetMimeType } from '@r1/contracts';
import { MAX_IMAGE_BYTES, sanitizeSvg } from '@r1/security';
import { assertPackagedAssetSize, type DetectedImageFormat } from './magic-bytes';

export interface CompressOptions {
  targetFormat?: 'webp' | 'avif';
  maxWidth?: number;
  quality?: number;
  maxBytes?: number;
}

export interface CompressedAssetResult {
  bytes: Uint8Array;
  mimeType: AssetMimeType;
  extension: 'webp' | 'avif' | 'svg';
}

/**
 * Compresses raster images to WebP (default) or AVIF via `sharp`, stepping down quality
 * if needed to stay strictly within the 2 MB packaged asset ceiling.
 * Sanitizes SVGs via `@r1/security` without rasterizing.
 */
export async function compressImageAsset(
  rawBytes: Uint8Array,
  format: DetectedImageFormat,
  options: CompressOptions = {},
): Promise<CompressedAssetResult> {
  const maxBytes = options.maxBytes ?? MAX_IMAGE_BYTES;

  if (format === 'svg') {
    const rawSvg = Buffer.from(rawBytes).toString('utf8');
    const sanitized = sanitizeSvg(rawSvg);
    const out = new Uint8Array(Buffer.from(sanitized.sanitizedSvg, 'utf8'));
    assertPackagedAssetSize(out, maxBytes);
    return {
      bytes: out,
      mimeType: 'image/svg+xml',
      extension: 'svg',
    };
  }

  const targetFormat = options.targetFormat ?? 'webp';
  const maxWidth = options.maxWidth ?? 1920;
  const startQuality = options.quality ?? 82;
  const qualitySteps = [startQuality, 70, 58, 45];

  let lastOutput: Uint8Array | null = null;
  for (const quality of qualitySteps) {
    const pipeline = sharp(rawBytes).resize({
      width: maxWidth,
      withoutEnlargement: true,
    });
    const encoded =
      targetFormat === 'avif'
        ? await pipeline.avif({ quality }).toBuffer()
        : await pipeline.webp({ quality }).toBuffer();
    lastOutput = new Uint8Array(encoded);
    if (lastOutput.byteLength <= maxBytes) {
      return {
        bytes: lastOutput,
        mimeType: targetFormat === 'avif' ? 'image/avif' : 'image/webp',
        extension: targetFormat,
      };
    }
  }

  assertPackagedAssetSize(lastOutput ?? rawBytes, maxBytes);
  return {
    bytes: lastOutput!,
    mimeType: targetFormat === 'avif' ? 'image/avif' : 'image/webp',
    extension: targetFormat,
  };
}
