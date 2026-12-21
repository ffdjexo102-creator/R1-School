import { PosixAssetPathSchema, ZipSecurityError } from '@r1/contracts';

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB per image (Spec §4.6)
export const MAX_PACKAGE_BYTES = 50 * 1024 * 1024; // 50 MB total uncompressed (Spec §4.6)
export const MAX_FILE_COUNT = 256;
export const MAX_COMPRESSION_RATIO = 100; // ZIP-bomb protection

const IMAGE_EXT_RE = /\.(?:webp|avif|png|jpe?g|gif|svg)$/i;

export interface ZipEntryMetadata {
  path: string;
  uncompressedBytes: number;
  compressedBytes?: number;
}

export interface ZipGuardOptions {
  maxImageBytes?: number;
  maxPackageBytes?: number;
  maxFileCount?: number;
  maxCompressionRatio?: number;
}

/**
 * Validates archive entries BEFORE extraction/parsing to prevent:
 * - Path traversal, absolute paths, Windows backslashes, drive letters, URLs
 * - Duplicate archive entries
 * - Oversized images (>2 MB), oversized packages (>50 MB), excessive file count
 * - High compression ratios (ZIP bombs)
 */
export function validateZipEntries(
  entries: ZipEntryMetadata[],
  options: ZipGuardOptions = {},
): void {
  const maxImageBytes = options.maxImageBytes ?? MAX_IMAGE_BYTES;
  const maxPackageBytes = options.maxPackageBytes ?? MAX_PACKAGE_BYTES;
  const maxFileCount = options.maxFileCount ?? MAX_FILE_COUNT;
  const maxCompressionRatio = options.maxCompressionRatio ?? MAX_COMPRESSION_RATIO;

  if (entries.length === 0) {
    throw new ZipSecurityError('Archive is empty');
  }
  if (entries.length > maxFileCount) {
    throw new ZipSecurityError(`Archive exceeds max file count (${entries.length} > ${maxFileCount})`);
  }

  const seen = new Set<string>();
  let totalUncompressed = 0;

  for (const entry of entries) {
    const parsedPath = PosixAssetPathSchema.safeParse(entry.path);
    if (!parsedPath.success) {
      throw new ZipSecurityError(`Invalid archive entry path: ${JSON.stringify(entry.path)}`, {
        path: entry.path,
        issues: parsedPath.error.issues,
      });
    }

    const normalizedKey = entry.path.toLowerCase();
    if (seen.has(normalizedKey)) {
      throw new ZipSecurityError(`Duplicate archive entry path: ${entry.path}`, { path: entry.path });
    }
    seen.add(normalizedKey);

    if (entry.uncompressedBytes < 0 || !Number.isFinite(entry.uncompressedBytes)) {
      throw new ZipSecurityError(`Invalid entry size for ${entry.path}`, { path: entry.path });
    }

    if (IMAGE_EXT_RE.test(entry.path) && entry.uncompressedBytes > maxImageBytes) {
      throw new ZipSecurityError(
        `Image asset exceeds 2 MB limit (${entry.path}: ${entry.uncompressedBytes} bytes)`,
        { path: entry.path, bytes: entry.uncompressedBytes, limit: maxImageBytes },
      );
    }

    totalUncompressed += entry.uncompressedBytes;
    if (totalUncompressed > maxPackageBytes) {
      throw new ZipSecurityError(
        `Archive exceeds 50 MB uncompressed limit (${totalUncompressed} > ${maxPackageBytes})`,
        { totalUncompressed, limit: maxPackageBytes },
      );
    }

    if (entry.compressedBytes !== undefined && entry.compressedBytes > 0) {
      const ratio = entry.uncompressedBytes / entry.compressedBytes;
      if (entry.uncompressedBytes > 1024 * 64 && ratio > maxCompressionRatio) {
        throw new ZipSecurityError(
          `Potential ZIP bomb detected in ${entry.path} (ratio ${ratio.toFixed(1)}x > ${maxCompressionRatio}x)`,
          { path: entry.path, ratio, limit: maxCompressionRatio },
        );
      }
    }
  }
}
