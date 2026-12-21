'use strict';

/**
 * R1 Presentation Studio 4.0 — Native Desktop `.r1pt` Handler
 *
 * Isolates Windows/macOS/Linux native `.r1pt` dialogs, Explorer launch
 * arguments, `open-file` events, and atomic binary I/O inside Electron main.
 * Never returns host filesystem paths to the renderer process and rejects
 * non-`.r1pt` extensions, symlinks, UNC paths, oversized files, and non-ZIP
 * byte payloads before any archive parsing occurs.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const R1PT_EXTENSION = '.r1pt';
const R1PT_MIME_TYPE = 'application/vnd.r1.presentation+zip';
const MAX_DESKTOP_R1PT_BYTES = 150 * 1024 * 1024;
const R1PT_DIALOG_FILTERS = [
  { name: 'R1 Presentation Package (.r1pt)', extensions: ['r1pt'] },
];

function toUint8Array(raw) {
  if (raw instanceof Uint8Array) {
    return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  }
  if (raw instanceof ArrayBuffer) {
    return new Uint8Array(raw);
  }
  if (ArrayBuffer.isView(raw)) {
    return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  }
  return null;
}

function hasZipMagic(bytes) {
  const view = toUint8Array(bytes);
  if (!view || view.byteLength < 4) return false;
  if (view[0] !== 0x50 || view[1] !== 0x4b) return false;
  return (view[2] === 0x03 && view[3] === 0x04) || (view[2] === 0x05 && view[3] === 0x06);
}

function hasRawZipTraversal(bytes) {
  const view = toUint8Array(bytes);
  if (!view || view.byteLength < 22) return 'Archive is too small to be a valid ZIP file.';
  const dv = new DataView(view.buffer, view.byteOffset, view.byteLength);
  const decoder = new TextDecoder('utf-8');
  const check = (name) => {
    const clean = name.endsWith('/') ? name.slice(0, -1) : name;
    if (!clean) return null;
    if (
      clean.includes('\0') ||
      clean.includes('\\') ||
      clean.startsWith('/') ||
      /^[a-zA-Z]:/.test(clean) ||
      clean.split('/').some((seg) => seg === '..' || seg === '.')
    ) {
      return `Path traversal or unsafe ZIP entry detected: ${JSON.stringify(name)}`;
    }
    return null;
  };
  if (dv.getUint32(0, true) === 0x04034b50 && view.byteLength >= 30) {
    const nameLen = dv.getUint16(26, true);
    if (30 + nameLen <= view.byteLength) {
      const bad = check(decoder.decode(view.subarray(30, 30 + nameLen)));
      if (bad) return bad;
    }
  }
  let eocd = -1;
  for (let i = view.byteLength - 22; i >= Math.max(0, view.byteLength - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) return 'Missing ZIP End of Central Directory record.';
  const cdOffset = dv.getUint32(eocd + 16, true);
  const cdSize = dv.getUint32(eocd + 12, true);
  let pos = cdOffset;
  const cdEnd = Math.min(view.byteLength, cdOffset + cdSize);
  while (pos + 46 <= cdEnd) {
    if (dv.getUint32(pos, true) !== 0x02014b50) break;
    const nameLen = dv.getUint16(pos + 28, true);
    const extraLen = dv.getUint16(pos + 30, true);
    const commentLen = dv.getUint16(pos + 32, true);
    const start = pos + 46;
    const end = start + nameLen;
    if (end > view.byteLength) break;
    const bad = check(decoder.decode(view.subarray(start, end)));
    if (bad) return bad;
    pos = end + extraLen + commentLen;
  }
  return null;
}

function sanitizeR1ptFilename(rawName) {
  const base = typeof rawName === 'string' ? path.basename(rawName.trim()) : '';
  const withoutExt = base.toLowerCase().endsWith(R1PT_EXTENSION)
    ? base.slice(0, -R1PT_EXTENSION.length)
    : base;
  const cleaned = withoutExt
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '_')
    .replace(/^\.+|\.+$/g, '')
    .trim()
    .slice(0, 120);
  const stem = cleaned || 'presentation';
  return `${stem}${R1PT_EXTENSION}`;
}

function isDisallowedPath(candidatePath) {
  if (typeof candidatePath !== 'string' || !candidatePath.trim()) return true;
  if (candidatePath.includes('\0')) return true;
  if (candidatePath.startsWith('\\\\') || candidatePath.startsWith('//')) return true;
  return false;
}

function validateExistingR1ptPath(candidatePath, maxBytes = MAX_DESKTOP_R1PT_BYTES) {
  if (isDisallowedPath(candidatePath)) {
    return { ok: false, code: 'invalid_path', error: 'Invalid or disallowed .r1pt file path.' };
  }
  if (path.extname(candidatePath).toLowerCase() !== R1PT_EXTENSION) {
    return {
      ok: false,
      code: 'invalid_extension',
      error: 'Only .r1pt presentation package files are supported.',
    };
  }

  const resolvedPath = path.resolve(candidatePath);
  let lst;
  try {
    lst = fs.lstatSync(resolvedPath);
  } catch (err) {
    return {
      ok: false,
      code: 'file_not_found',
      error: err && err.code === 'ENOENT' ? 'The selected .r1pt file could not be found.' : 'Cannot inspect .r1pt file.',
    };
  }

  if (lst.isSymbolicLink()) {
    return {
      ok: false,
      code: 'symlink_forbidden',
      error: 'Symbolic link .r1pt targets are forbidden for security reasons.',
    };
  }
  if (!lst.isFile()) {
    return {
      ok: false,
      code: 'not_a_file',
      error: 'Selected .r1pt target is not a regular file.',
    };
  }
  if (lst.size < 22) {
    return {
      ok: false,
      code: 'malformed_file',
      error: 'File is too small to be a valid .r1pt ZIP archive.',
    };
  }
  if (lst.size > maxBytes) {
    return {
      ok: false,
      code: 'file_too_large',
      error: `File size (${lst.size} bytes) exceeds Desktop limit (${maxBytes} bytes).`,
    };
  }

  const header = Buffer.alloc(4);
  let fd;
  try {
    fd = fs.openSync(resolvedPath, 'r');
    const bytesRead = fs.readSync(fd, header, 0, 4, 0);
    if (bytesRead < 4 || !hasZipMagic(header)) {
      return {
        ok: false,
        code: 'not_a_zip',
        error: 'File header does not match a valid .r1pt ZIP package.',
      };
    }
  } catch (err) {
    return {
      ok: false,
      code: 'read_error',
      error: `Failed reading .r1pt header: ${err && err.message ? err.message : 'unknown error'}`,
    };
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch { /* ignore */ }
    }
  }

  return {
    ok: true,
    resolvedPath,
    fileName: path.basename(resolvedPath),
    byteLength: lst.size,
  };
}

function readValidatedR1ptFile(candidatePath, maxBytes = MAX_DESKTOP_R1PT_BYTES) {
  const check = validateExistingR1ptPath(candidatePath, maxBytes);
  if (!check.ok) return check;

  try {
    const raw = fs.readFileSync(check.resolvedPath);
    if (raw.byteLength < 22 || raw.byteLength > maxBytes || !hasZipMagic(raw)) {
      return {
        ok: false,
        code: 'not_a_zip',
        error: 'Read .r1pt payload failed size or ZIP signature checks.',
      };
    }
    const traversalErr = hasRawZipTraversal(raw);
    if (traversalErr) {
      return {
        ok: false,
        code: 'zip_traversal',
        error: traversalErr,
      };
    }
    return {
      ok: true,
      fileName: check.fileName,
      byteLength: raw.byteLength,
      bytes: new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength),
    };
  } catch (err) {
    return {
      ok: false,
      code: 'read_error',
      error: `Unable to read .r1pt file: ${err && err.message ? err.message : 'unknown error'}`,
    };
  }
}

function writeValidatedR1ptFile(targetPath, rawBytes, maxBytes = MAX_DESKTOP_R1PT_BYTES) {
  if (isDisallowedPath(targetPath)) {
    return { ok: false, code: 'invalid_path', error: 'Target .r1pt save path is invalid.' };
  }
  if (path.extname(targetPath).toLowerCase() !== R1PT_EXTENSION) {
    return {
      ok: false,
      code: 'invalid_extension',
      error: 'Saved presentation files must use the .r1pt extension.',
    };
  }

  const view = toUint8Array(rawBytes);
  if (!view || view.byteLength < 22) {
    return {
      ok: false,
      code: 'invalid_payload',
      error: 'Export payload is empty or too small to be a valid .r1pt package.',
    };
  }
  if (view.byteLength > maxBytes) {
    return {
      ok: false,
      code: 'file_too_large',
      error: `Export payload (${view.byteLength} bytes) exceeds Desktop limit (${maxBytes} bytes).`,
    };
  }
  if (!hasZipMagic(view)) {
    return {
      ok: false,
      code: 'not_a_zip',
      error: 'Refusing to write non-ZIP payload as .r1pt.',
    };
  }
  const traversalErr = hasRawZipTraversal(view);
  if (traversalErr) {
    return {
      ok: false,
      code: 'zip_traversal',
      error: traversalErr,
    };
  }

  const resolvedPath = path.resolve(targetPath);
  try {
    const existing = fs.lstatSync(resolvedPath);
    if (existing.isSymbolicLink() || existing.isDirectory()) {
      return {
        ok: false,
        code: 'invalid_target',
        error: 'Refusing to overwrite a symlink or directory.',
      };
    }
  } catch (err) {
    if (!err || err.code !== 'ENOENT') {
      return { ok: false, code: 'write_error', error: 'Cannot inspect save target path.' };
    }
  }

  const dir = path.dirname(resolvedPath);
  const tmpName = `.r1pt-save-${process.pid}-${crypto.randomBytes(6).toString('hex')}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(tmpPath, Buffer.from(view.buffer, view.byteOffset, view.byteLength));
    fs.renameSync(tmpPath, resolvedPath);
    return {
      ok: true,
      fileName: path.basename(resolvedPath),
      byteLength: view.byteLength,
    };
  } catch (err) {
    try { fs.unlinkSync(tmpPath); } catch { /* ignore */ }
    return {
      ok: false,
      code: 'write_error',
      error: `Failed writing .r1pt package: ${err && err.message ? err.message : 'unknown error'}`,
    };
  }
}

function extractR1ptPathFromArgv(argv, maxBytes = MAX_DESKTOP_R1PT_BYTES) {
  if (!Array.isArray(argv)) return null;
  for (const arg of argv) {
    if (typeof arg !== 'string') continue;
    const trimmed = arg.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('-')) continue;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) continue;
    if (!trimmed.toLowerCase().endsWith(R1PT_EXTENSION)) continue;
    const check = validateExistingR1ptPath(trimmed, maxBytes);
    if (check.ok) {
      return check.resolvedPath;
    }
  }
  return null;
}

function createR1ptNativeController(deps) {
  const maxBytes = deps?.maxBytes || MAX_DESKTOP_R1PT_BYTES;
  let pendingFilePath = null;

  function stagePendingFile(filePath) {
    const check = validateExistingR1ptPath(filePath, maxBytes);
    if (!check.ok) {
      return { ok: false, code: check.code, error: check.error };
    }
    pendingFilePath = check.resolvedPath;
    return { ok: true, fileName: check.fileName, byteLength: check.byteLength };
  }

  function consumePendingFile() {
    if (!pendingFilePath) {
      return { ok: false, code: 'no_pending_file', error: 'No pending .r1pt file.' };
    }
    const target = pendingFilePath;
    pendingFilePath = null;
    return readValidatedR1ptFile(target, maxBytes);
  }

  function peekPendingFileName() {
    return pendingFilePath ? path.basename(pendingFilePath) : null;
  }

  async function pickExistingR1ptPath() {
    const dialog = deps?.dialog;
    if (!dialog || typeof dialog.showOpenDialog !== 'function') {
      return { ok: false, code: 'dialog_unavailable', error: 'Native file dialog is unavailable.' };
    }
    const win = typeof deps.getWindow === 'function' ? deps.getWindow() : undefined;
    const defaultPath = typeof deps.getDefaultDir === 'function' ? deps.getDefaultDir() : undefined;
    const res = await dialog.showOpenDialog(win || undefined, {
      title: 'Open R1 Presentation (.r1pt)',
      ...(defaultPath ? { defaultPath } : {}),
      filters: R1PT_DIALOG_FILTERS,
      properties: ['openFile'],
    });
    if (!res || res.canceled || !Array.isArray(res.filePaths) || res.filePaths.length === 0) {
      return { ok: false, canceled: true, code: 'canceled', error: 'File selection canceled.' };
    }
    return { ok: true, filePath: res.filePaths[0] };
  }

  async function openViaDialog() {
    const picked = await pickExistingR1ptPath();
    if (!picked.ok) return picked;
    return readValidatedR1ptFile(picked.filePath, maxBytes);
  }

  async function openAndStageViaMenu() {
    const picked = await pickExistingR1ptPath();
    if (!picked.ok) return picked;
    return stagePendingFile(picked.filePath);
  }

  async function saveViaDialog(suggestedName, rawBytes) {
    const view = toUint8Array(rawBytes);
    if (!view || view.byteLength < 22) {
      return {
        ok: false,
        code: 'invalid_payload',
        error: 'Cannot export an empty or malformed .r1pt payload.',
      };
    }
    if (view.byteLength > maxBytes) {
      return {
        ok: false,
        code: 'file_too_large',
        error: `Export payload (${view.byteLength} bytes) exceeds Desktop limit (${maxBytes} bytes).`,
      };
    }
    if (!hasZipMagic(view)) {
      return {
        ok: false,
        code: 'not_a_zip',
        error: 'Export payload is not a valid ZIP archive.',
      };
    }

    const dialog = deps?.dialog;
    if (!dialog || typeof dialog.showSaveDialog !== 'function') {
      return { ok: false, code: 'dialog_unavailable', error: 'Native save dialog is unavailable.' };
    }

    const safeFile = sanitizeR1ptFilename(suggestedName);
    const baseDir = typeof deps.getDefaultDir === 'function' ? deps.getDefaultDir() : '';
    const defaultPath = baseDir ? path.join(baseDir, safeFile) : safeFile;
    const win = typeof deps.getWindow === 'function' ? deps.getWindow() : undefined;

    const res = await dialog.showSaveDialog(win || undefined, {
      title: 'Export R1 Presentation (.r1pt)',
      defaultPath,
      filters: R1PT_DIALOG_FILTERS,
    });
    if (!res || res.canceled || !res.filePath) {
      return { ok: false, canceled: true, code: 'canceled', error: 'Export save canceled.' };
    }

    const chosenPath = res.filePath.toLowerCase().endsWith(R1PT_EXTENSION)
      ? res.filePath
      : `${res.filePath}${R1PT_EXTENSION}`;
    return writeValidatedR1ptFile(chosenPath, view, maxBytes);
  }

  return {
    stagePendingFile,
    consumePendingFile,
    peekPendingFileName,
    openViaDialog,
    openAndStageViaMenu,
    saveViaDialog,
  };
}

module.exports = {
  R1PT_EXTENSION,
  R1PT_MIME_TYPE,
  MAX_DESKTOP_R1PT_BYTES,
  R1PT_DIALOG_FILTERS,
  hasZipMagic,
  hasRawZipTraversal,
  sanitizeR1ptFilename,
  validateExistingR1ptPath,
  readValidatedR1ptFile,
  writeValidatedR1ptFile,
  extractR1ptPathFromArgv,
  createR1ptNativeController,
};
