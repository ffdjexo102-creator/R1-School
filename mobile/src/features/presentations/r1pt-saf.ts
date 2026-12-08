/**
 * R1 Presentation Studio 4.0 — Android Storage Access Framework (SAF) Adapter
 *
 * Implements `.r1pt` import and export using Android's system document picker
 * and SAF directory chooser (`expo-document-picker` + `expo-file-system` v58)
 * with zero legacy storage permissions (`READ_EXTERNAL_STORAGE`).
 */

import * as DocumentPicker from 'expo-document-picker';
import { Directory, File } from 'expo-file-system';
import { MOBILE_R1PT_LIMITS, R1PT_MIME_TYPE } from './r1pt-mobile-package';

export type MobileSafImportResult =
  | {
      readonly ok: true;
      readonly fileName: string;
      readonly uri: string;
      readonly byteLength: number;
      readonly bytes: Uint8Array;
    }
  | {
      readonly ok: false;
      readonly canceled?: boolean;
      readonly code: string;
      readonly error: string;
    };

export type MobileSafExportResult =
  | {
      readonly ok: true;
      readonly fileName: string;
      readonly uri: string;
      readonly byteLength: number;
    }
  | {
      readonly ok: false;
      readonly canceled?: boolean;
      readonly code: string;
      readonly error: string;
    };

export function hasMobileZipMagic(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;
  return (bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06);
}

export function sanitizeMobileR1ptFilename(rawName: string): string {
  const base = rawName.trim().split(/[/\\]/).pop() ?? '';
  const withoutExt = base.toLowerCase().endsWith('.r1pt') ? base.slice(0, -5) : base;
  const cleaned = withoutExt
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '_')
    .replace(/^\.+|\.+$/g, '')
    .trim()
    .slice(0, 100);
  return `${cleaned || 'presentation'}.r1pt`;
}

function isCancellationError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: unknown; message?: unknown };
  const msg = String(e.message ?? '').toLowerCase();
  const code = String(e.code ?? '').toLowerCase();
  return code === 'err_canceled' || msg.includes('cancel');
}

function filenameFromUri(uri: string): string {
  try {
    const decoded = decodeURIComponent(uri);
    const tail = decoded.split(/[/:]/).pop() ?? '';
    return tail || 'presentation.r1pt';
  } catch {
    return 'presentation.r1pt';
  }
}

export async function readR1ptFromContentUri(
  uri: string,
  hintFileName?: string,
): Promise<MobileSafImportResult> {
  if (!uri || typeof uri !== 'string') {
    return { ok: false, code: 'invalid_uri', error: 'Empty or invalid content URI.' };
  }
  const trimmedUri = uri.trim();
  if (!/^(?:content:|file:)/i.test(trimmedUri)) {
    return {
      ok: false,
      code: 'unsupported_uri_scheme',
      error: 'Only local Android content:// or file:// URIs are allowed offline.',
    };
  }

  try {
    const fileHandle = new File(trimmedUri);
    const bytes = await fileHandle.bytes();
    if (bytes.byteLength < 22) {
      return {
        ok: false,
        code: 'not_a_zip',
        error: 'Selected file is too small to be a valid .r1pt archive.',
      };
    }
    if (bytes.byteLength > MOBILE_R1PT_LIMITS.maxCompressedBytes) {
      return {
        ok: false,
        code: 'archive_too_large',
        error: `Selected archive (${bytes.byteLength} bytes) exceeds 75 MiB mobile limit.`,
      };
    }
    if (!hasMobileZipMagic(bytes)) {
      return {
        ok: false,
        code: 'not_a_zip',
        error: 'Selected file does not have a valid .r1pt ZIP signature.',
      };
    }

    const fileName = hintFileName && hintFileName.trim() ? hintFileName.trim() : filenameFromUri(trimmedUri);
    return {
      ok: true,
      fileName,
      uri: trimmedUri,
      byteLength: bytes.byteLength,
      bytes,
    };
  } catch (err) {
    return {
      ok: false,
      code: 'saf_read_error',
      error: err instanceof Error ? err.message : 'Unable to read content URI.',
    };
  }
}

/**
 * Pick and read a `.r1pt` file using the system Document Picker (Android SAF),
 * requiring zero broad storage permissions.
 */
export async function importR1ptViaSaf(): Promise<MobileSafImportResult> {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: [R1PT_MIME_TYPE, 'application/zip', 'application/octet-stream', '*/*'],
      copyToCacheDirectory: true,
      multiple: false,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return { ok: false, canceled: true, code: 'canceled', error: 'Document picker canceled.' };
    }

    const asset = result.assets[0];
    if (
      typeof asset.size === 'number' &&
      asset.size > MOBILE_R1PT_LIMITS.maxCompressedBytes
    ) {
      return {
        ok: false,
        code: 'archive_too_large',
        error: `Selected archive (${asset.size} bytes) exceeds 75 MiB mobile limit.`,
      };
    }

    // Reject obvious non-.r1pt extensions only if filename has an explicit unrelated extension
    const lowerName = (asset.name || '').toLowerCase();
    if (lowerName && lowerName.includes('.') && !lowerName.endsWith('.r1pt') && !lowerName.endsWith('.zip')) {
      return {
        ok: false,
        code: 'invalid_extension',
        error: `Expected a .r1pt presentation file (got "${asset.name}").`,
      };
    }

    let bytes: Uint8Array;
    if (asset.uri) {
      const fileHandle = new File(asset.uri);
      bytes = await fileHandle.bytes();
    } else if (asset.file && typeof asset.file.arrayBuffer === 'function') {
      bytes = new Uint8Array(await asset.file.arrayBuffer());
    } else {
      return { ok: false, code: 'invalid_uri', error: 'Picked document had no readable URI.' };
    }

    if (bytes.byteLength < 22) {
      return { ok: false, code: 'not_a_zip', error: 'Selected file is too small to be a .r1pt package.' };
    }
    if (bytes.byteLength > MOBILE_R1PT_LIMITS.maxCompressedBytes) {
      return {
        ok: false,
        code: 'archive_too_large',
        error: `Selected archive (${bytes.byteLength} bytes) exceeds 75 MiB mobile limit.`,
      };
    }
    if (!hasMobileZipMagic(bytes)) {
      return { ok: false, code: 'not_a_zip', error: 'Selected file is not a valid .r1pt ZIP package.' };
    }

    return {
      ok: true,
      fileName: asset.name || filenameFromUri(asset.uri),
      uri: asset.uri,
      byteLength: bytes.byteLength,
      bytes,
    };
  } catch (err) {
    if (isCancellationError(err)) {
      return { ok: false, canceled: true, code: 'canceled', error: 'Document picker canceled.' };
    }
    return {
      ok: false,
      code: 'saf_import_error',
      error: err instanceof Error ? err.message : 'Android SAF import failed.',
    };
  }
}

/**
 * Prompt the user to choose a destination folder via Android SAF and write a
 * validated `.r1pt` archive into it cleanly.
 */
export async function exportR1ptViaSaf(
  suggestedName: string,
  bytes: Uint8Array,
): Promise<MobileSafExportResult> {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 22) {
    return {
      ok: false,
      code: 'invalid_payload',
      error: 'Export payload is empty or malformed.',
    };
  }
  if (bytes.byteLength > MOBILE_R1PT_LIMITS.maxCompressedBytes) {
    return {
      ok: false,
      code: 'archive_too_large',
      error: `Archive (${bytes.byteLength} bytes) exceeds 75 MiB mobile limit.`,
    };
  }
  if (!hasMobileZipMagic(bytes)) {
    return {
      ok: false,
      code: 'not_a_zip',
      error: 'Refusing to export non-ZIP payload as .r1pt.',
    };
  }

  const safeName = sanitizeMobileR1ptFilename(suggestedName);
  try {
    const dir = await Directory.pickDirectoryAsync();
    if (!dir || !dir.uri) {
      return { ok: false, canceled: true, code: 'canceled', error: 'Folder picker canceled.' };
    }
    const created = dir.createFile(safeName, R1PT_MIME_TYPE);
    created.write(bytes);
    return {
      ok: true,
      fileName: safeName,
      uri: created.uri,
      byteLength: bytes.byteLength,
    };
  } catch (err) {
    if (isCancellationError(err)) {
      return { ok: false, canceled: true, code: 'canceled', error: 'Folder picker canceled.' };
    }
    return {
      ok: false,
      code: 'saf_export_error',
      error: err instanceof Error ? err.message : 'Android SAF export failed.',
    };
  }
}
