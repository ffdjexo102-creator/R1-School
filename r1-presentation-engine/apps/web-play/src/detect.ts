import JSZip from 'jszip';
import { ZipSecurityError } from '@r1/contracts';

export type R1ptArchiveFormat =
  | { kind: 'engine-v3.2.1'; schemaVersion: string; title?: string }
  | { kind: 'legacy-studio'; version?: string }
  | { kind: 'unsupported'; reason: string; version?: string }
  | { kind: 'corrupt'; reason: string };

/**
 * Pure browser-safe (DataView + TextDecoder) raw ZIP traversal guard.
 * Executes BEFORE `JSZip.loadAsync` so JSZip can never silently strip `../`.
 */
export function assertNoRawZipTraversalBrowser(zipBytes: Uint8Array): void {
  if (zipBytes.byteLength < 22) {
    throw new ZipSecurityError('Archive is too small to be a valid ZIP file');
  }
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const decoder = new TextDecoder('utf-8');

  const checkName = (rawName: string) => {
    const clean = rawName.endsWith('/') ? rawName.slice(0, -1) : rawName;
    if (!clean) return;
    if (
      clean.includes('\0') ||
      clean.includes('\\') ||
      clean.startsWith('/') ||
      /^[a-zA-Z]:/.test(clean) ||
      clean.split('/').some((seg) => seg === '..' || seg === '.')
    ) {
      throw new ZipSecurityError(`Path traversal or unsafe ZIP entry detected: ${JSON.stringify(rawName)}`, {
        path: rawName,
      });
    }
  };

  // Verify ZIP local header magic
  if (view.getUint32(0, true) === 0x04034b50 && zipBytes.byteLength >= 30) {
    const nameLen = view.getUint16(26, true);
    if (30 + nameLen <= zipBytes.byteLength) {
      checkName(decoder.decode(zipBytes.subarray(30, 30 + nameLen)));
    }
  }

  // Locate End of Central Directory (EOCD)
  let eocd = -1;
  for (let i = zipBytes.byteLength - 22; i >= Math.max(0, zipBytes.byteLength - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) {
    throw new ZipSecurityError('Missing ZIP End of Central Directory record');
  }

  const cdOffset = view.getUint32(eocd + 16, true);
  const cdSize = view.getUint32(eocd + 12, true);
  let pos = cdOffset;
  const cdEnd = Math.min(zipBytes.byteLength, cdOffset + cdSize);

  while (pos + 46 <= cdEnd) {
    if (view.getUint32(pos, true) !== 0x02014b50) break;
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const start = pos + 46;
    const end = start + nameLen;
    if (end > zipBytes.byteLength) break;
    checkName(decoder.decode(zipBytes.subarray(start, end)));
    pos = end + extraLen + commentLen;
  }
}

function hasZipMagic(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 4) return false;
  return (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
  );
}

/**
 * Schema-version detector routing `.r1pt` packages cleanly without ever mutating bytes:
 *   - `'engine-v3.2.1'`: Engine v3.x (`schemaVersion: "3.x.x"`, `deck.json`, `tokens.json`)
 *   - `'legacy-studio'`: Studio 4.0 v4 / v3 packages (`presentation.json` or `packageVersion`/`formatVersion`)
 *   - `'unsupported'`: incompatible major version (e.g. `4.0.0` engine schema)
 *   - `'corrupt'`: non-ZIP, raw path traversal, malformed JSON, or missing manifest
 */
export async function detectR1ptArchiveFormat(bytes: Uint8Array): Promise<R1ptArchiveFormat> {
  if (!hasZipMagic(bytes)) {
    return { kind: 'corrupt', reason: 'File is not a valid ZIP/.r1pt archive.' };
  }

  try {
    assertNoRawZipTraversalBrowser(bytes);
  } catch (err) {
    return {
      kind: 'corrupt',
      reason: err instanceof Error ? err.message : 'Unsafe ZIP archive structure.',
    };
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch (err) {
    return {
      kind: 'corrupt',
      reason: `Malformed ZIP archive: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const names = new Set(Object.keys(zip.files).filter((k) => !zip.files[k]?.dir));
  const manifestEntry = zip.file('manifest.json');
  if (!manifestEntry) {
    if (names.has('presentation.json')) {
      return { kind: 'legacy-studio' };
    }
    return { kind: 'corrupt', reason: 'Package is missing manifest.json.' };
  }

  let rawManifest: Record<string, unknown>;
  try {
    const parsed = JSON.parse(await manifestEntry.async('text')) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { kind: 'corrupt', reason: 'manifest.json must be a JSON object.' };
    }
    rawManifest = parsed as Record<string, unknown>;
  } catch {
    return { kind: 'corrupt', reason: 'manifest.json is not valid JSON.' };
  }

  // Engine v3.2.1 detection: `schemaVersion` + `deck.json` + `tokens.json`
  if (typeof rawManifest.schemaVersion === 'string') {
    const match = /^(\d+)\.\d+\.\d+$/.exec(rawManifest.schemaVersion);
    if (!match) {
      return {
        kind: 'unsupported',
        reason: `Unrecognized schemaVersion "${rawManifest.schemaVersion}".`,
        version: rawManifest.schemaVersion,
      };
    }
    const major = Number(match[1]);
    if (major === 3 && names.has('deck.json') && names.has('tokens.json')) {
      return {
        kind: 'engine-v3.2.1',
        schemaVersion: rawManifest.schemaVersion,
        title: typeof rawManifest.title === 'string' ? rawManifest.title : undefined,
      };
    }
    if (major !== 3 && !names.has('presentation.json')) {
      return {
        kind: 'unsupported',
        reason: `Unsupported R1 Presentation Engine major version "${rawManifest.schemaVersion}".`,
        version: rawManifest.schemaVersion,
      };
    }
  }

  // Studio 4.0 legacy v4/v3 format detection
  if (
    names.has('presentation.json') ||
    typeof rawManifest.formatVersion === 'string' ||
    typeof rawManifest.packageVersion === 'string' ||
    rawManifest.format === 'r1pt'
  ) {
    const ver =
      typeof rawManifest.packageVersion === 'string'
        ? rawManifest.packageVersion
        : typeof rawManifest.formatVersion === 'string'
          ? rawManifest.formatVersion
          : undefined;
    return { kind: 'legacy-studio', version: ver };
  }

  return {
    kind: 'unsupported',
    reason: 'Archive does not match R1 Engine v3.2.1 or legacy Studio .r1pt formats.',
  };
}
