// ─── R1 Presentation Studio 4.0: Raw ZIP Binary Security & Offline Payload Audit ───
// Pre-scans raw `.r1pt` ZIP central directory and local file headers BEFORE
// JSZip parses or overwrites colliding entries. Catches exact duplicate paths,
// case collisions, LFH/CDH spoofing, encrypted entries, symlinks, malformed EOCD,
// Zip-Slip traversal, Zip-Bombs, embedded executables, and remote URLs.

import {
  R1PT_THEME_CSS_PATH,
  validatePackageDirectoryPath,
  validatePackageEntryPath,
  type R1ptResourceLimits,
} from './package-contract';

const EOCD_SIG = 0x06054b50;
const CDH_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;

const UTF8_DECODER = new TextDecoder('utf-8', { fatal: false });

export type RawZipAuditFailureCode =
  | 'malformed_zip'
  | 'encrypted_entry'
  | 'symlink_forbidden'
  | 'zip_slip'
  | 'duplicate_entry'
  | 'case_collision'
  | 'too_many_entries'
  | 'zip_bomb';

export type RawZipAuditResult =
  | {
      ok: true;
      filePaths: readonly string[];
      declaredTotalUncompressedBytes: number;
    }
  | {
      ok: false;
      code: RawZipAuditFailureCode;
      error: string;
    };

function readU16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readU32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function findEocdOffset(bytes: Uint8Array): number {
  const minOffset = Math.max(0, bytes.length - 22 - 65_535);
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (readU32LE(bytes, i) === EOCD_SIG) {
      const commentLen = readU16LE(bytes, i + 20);
      if (i + 22 + commentLen === bytes.length) {
        return i;
      }
    }
  }
  return -1;
}

/**
 * Inspect the raw ZIP End-of-Central-Directory, Central Directory Headers, and
 * corresponding Local File Headers before passing bytes to JSZip.
 */
export function inspectRawZipArchive(
  bytes: Uint8Array,
  limits: R1ptResourceLimits,
): RawZipAuditResult {
  if (bytes.byteLength < 22) {
    return { ok: false, code: 'malformed_zip', error: 'ZIP archive is truncated (< 22 bytes).' };
  }

  const eocdOffset = findEocdOffset(bytes);
  if (eocdOffset < 0) {
    return {
      ok: false,
      code: 'malformed_zip',
      error: 'Corrupted ZIP container: valid End of Central Directory record not found.',
    };
  }

  const diskNum = readU16LE(bytes, eocdOffset + 4);
  const cdDiskNum = readU16LE(bytes, eocdOffset + 6);
  const entriesOnDisk = readU16LE(bytes, eocdOffset + 8);
  const totalEntries = readU16LE(bytes, eocdOffset + 10);
  const cdSize = readU32LE(bytes, eocdOffset + 12);
  const cdOffset = readU32LE(bytes, eocdOffset + 16);

  if (diskNum !== 0 || cdDiskNum !== 0 || entriesOnDisk !== totalEntries) {
    return {
      ok: false,
      code: 'malformed_zip',
      error: 'Multi-disk or mismatched ZIP central directory headers are not supported.',
    };
  }

  if (totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    return {
      ok: false,
      code: 'malformed_zip',
      error: 'ZIP64 overflow records exceed allowed .r1pt resource bounds.',
    };
  }

  if (cdOffset + cdSize > eocdOffset) {
    return {
      ok: false,
      code: 'malformed_zip',
      error: 'ZIP Central Directory extends beyond End of Central Directory.',
    };
  }

  const seenExact = new Set<string>();
  const seenLower = new Set<string>();
  const filePaths: string[] = [];
  let declaredTotalUncompressed = 0;
  let cursor = cdOffset;

  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > cdOffset + cdSize) {
      return {
        ok: false,
        code: 'malformed_zip',
        error: `Truncated Central Directory header at entry #${i}.`,
      };
    }
    if (readU32LE(bytes, cursor) !== CDH_SIG) {
      return {
        ok: false,
        code: 'malformed_zip',
        error: `Invalid Central Directory signature at entry #${i}.`,
      };
    }

    const flags = readU16LE(bytes, cursor + 8);
    if ((flags & 0x0001) !== 0) {
      return {
        ok: false,
        code: 'encrypted_entry',
        error: 'Encrypted ZIP entries are forbidden in .r1pt packages.',
      };
    }

    const compressionMethod = readU16LE(bytes, cursor + 10);
    if (compressionMethod !== 0 && compressionMethod !== 8) {
      return {
        ok: false,
        code: 'malformed_zip',
        error: `Unsupported ZIP compression method (${compressionMethod}) at entry #${i}.`,
      };
    }

    const compressedSize = readU32LE(bytes, cursor + 20);
    const uncompressedSize = readU32LE(bytes, cursor + 24);
    const nameLen = readU16LE(bytes, cursor + 28);
    const extraLen = readU16LE(bytes, cursor + 30);
    const commentLen = readU16LE(bytes, cursor + 32);
    const externalAttr = readU32LE(bytes, cursor + 38);
    const localHeaderOffset = readU32LE(bytes, cursor + 42);

    const nextCursor = cursor + 46 + nameLen + extraLen + commentLen;
    if (nextCursor > cdOffset + cdSize) {
      return {
        ok: false,
        code: 'malformed_zip',
        error: `Central Directory entry #${i} exceeds declared central directory bounds.`,
      };
    }

    const rawName = UTF8_DECODER.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));

    // Symlink check via upper 16 bits of POSIX external file attributes
    const posixMode = (externalAttr >>> 16) & 0xffff;
    if ((posixMode & 0o170000) === 0o120000) {
      return {
        ok: false,
        code: 'symlink_forbidden',
        error: `Symbolic link entries are forbidden in .r1pt packages ("${rawName}").`,
      };
    }

    // Validate matching Local File Header
    if (localHeaderOffset + 30 > cdOffset) {
      return {
        ok: false,
        code: 'malformed_zip',
        error: `Local File Header for "${rawName}" points outside archive bounds.`,
      };
    }
    if (readU32LE(bytes, localHeaderOffset) !== LFH_SIG) {
      return {
        ok: false,
        code: 'malformed_zip',
        error: `Invalid Local File Header signature for "${rawName}".`,
      };
    }
    const lfhNameLen = readU16LE(bytes, localHeaderOffset + 26);
    const lfhExtraLen = readU16LE(bytes, localHeaderOffset + 28);
    const lfhDataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
    if (lfhDataStart + compressedSize > cdOffset) {
      return {
        ok: false,
        code: 'malformed_zip',
        error: `Local file payload for "${rawName}" overruns Central Directory offset.`,
      };
    }
    const lfhName = UTF8_DECODER.decode(
      bytes.subarray(localHeaderOffset + 30, localHeaderOffset + 30 + lfhNameLen),
    );
    if (lfhName !== rawName) {
      return {
        ok: false,
        code: 'malformed_zip',
        error: `ZIP header filename mismatch between Local ("${lfhName}") and Central Directory ("${rawName}").`,
      };
    }

    if (rawName.endsWith('/')) {
      const dirCheck = validatePackageDirectoryPath(rawName);
      if (!dirCheck.ok) {
        return { ok: false, code: 'zip_slip', error: dirCheck.error };
      }
      cursor = nextCursor;
      continue;
    }

    const pathCheck = validatePackageEntryPath(rawName);
    if (!pathCheck.ok) {
      return { ok: false, code: 'zip_slip', error: pathCheck.error };
    }

    if (seenExact.has(rawName)) {
      return {
        ok: false,
        code: 'duplicate_entry',
        error: `Duplicate ZIP entry detected: "${rawName}".`,
      };
    }
    const lower = rawName.toLowerCase();
    if (seenLower.has(lower)) {
      return {
        ok: false,
        code: 'case_collision',
        error: `Case-insensitive duplicate archive path detected: "${rawName}".`,
      };
    }
    seenExact.add(rawName);
    seenLower.add(lower);
    filePaths.push(rawName);

    if (filePaths.length > limits.maxEntryCount) {
      return {
        ok: false,
        code: 'too_many_entries',
        error: `Archive contains more than ${limits.maxEntryCount} file entries.`,
      };
    }

    if (
      uncompressedSize > limits.maxSingleEntryBytes ||
      declaredTotalUncompressed + uncompressedSize > limits.maxUncompressedBytes
    ) {
      return {
        ok: false,
        code: 'zip_bomb',
        error: `Entry "${rawName}" declared uncompressed size (${uncompressedSize}) exceeds limit.`,
      };
    }
    if (
      uncompressedSize > 16 * 1024 &&
      compressedSize > 0 &&
      uncompressedSize / compressedSize > limits.maxCompressionRatio
    ) {
      return {
        ok: false,
        code: 'zip_bomb',
        error: `Entry "${rawName}" compression ratio (${Math.round(uncompressedSize / compressedSize)}:1) exceeds ${limits.maxCompressionRatio}:1 limit.`,
      };
    }
    declaredTotalUncompressed += uncompressedSize;
    cursor = nextCursor;
  }

  if (cursor !== cdOffset + cdSize) {
    return {
      ok: false,
      code: 'malformed_zip',
      error: 'ZIP Central Directory size does not match parsed entry boundaries.',
    };
  }

  return {
    ok: true,
    filePaths,
    declaredTotalUncompressedBytes: declaredTotalUncompressed,
  };
}

// ─── Executable & Offline Network Payload Safety Scanner ─────────────────────

function hasExecutableBinaryMagic(bytes: Uint8Array): string | null {
  if (bytes.byteLength < 2) return null;
  if (bytes[0] === 0x4d && bytes[1] === 0x5a) return 'Windows PE/MZ executable';
  if (bytes.byteLength >= 4) {
    if (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) {
      return 'ELF executable';
    }
    if (
      (bytes[0] === 0xfe && bytes[1] === 0xed && bytes[2] === 0xfa && (bytes[3] === 0xce || bytes[3] === 0xcf)) ||
      ((bytes[0] === 0xce || bytes[0] === 0xcf) && bytes[1] === 0xfa && bytes[2] === 0xed && bytes[3] === 0xfe) ||
      (bytes[0] === 0xca && bytes[1] === 0xfe && bytes[2] === 0xba && bytes[3] === 0xbe)
    ) {
      return 'Mach-O executable';
    }
    if (bytes[0] === 0x23 && bytes[1] === 0x21) {
      return 'Shell/script shebang payload';
    }
  }
  return null;
}

const REMOTE_CSS_OR_SCENE_RE =
  /(?:@import\b|\bhttps?:\/\/|\/\/[a-z0-9.-]+\.[a-z]{2,}|\bfetch\s*\(|\bXMLHttpRequest\b)/i;

/**
 * Validate that a packaged entry contains no native executable payloads and
 * (for CSS/scene/player artifacts) zero external network references or imports.
 */
export function scanOfflinePayloadSafety(
  entryPath: string,
  bytes: Uint8Array,
  role: string,
): { ok: true } | { ok: false; error: string } {
  const execKind = hasExecutableBinaryMagic(bytes);
  if (execKind) {
    return {
      ok: false,
      error: `Entry "${entryPath}" appears to contain a forbidden executable binary (${execKind}).`,
    };
  }

  if (
    entryPath === R1PT_THEME_CSS_PATH ||
    entryPath.endsWith('.css') ||
    role === 'scene' ||
    role === 'player'
  ) {
    const text = UTF8_DECODER.decode(bytes);
    if (REMOTE_CSS_OR_SCENE_RE.test(text)) {
      return {
        ok: false,
        error: `Offline package entry "${entryPath}" contains forbidden external network URL, @import, or network call.`,
      };
    }
  }

  return { ok: true };
}
