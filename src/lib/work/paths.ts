// ─── Work Mode path rules — pure, unit-tested ───────────────────────────────
// Every project path is normalized and validated server-side before any
// storage operation. The client-supplied path is never trusted.

export const MAX_PATH_LENGTH = 500;
export const MAX_PATH_DEPTH = 12;
export const MAX_FILE_BYTES = 256 * 1024;

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export function normalizeWorkPath(input: unknown): string {
  const raw = String(input ?? '').replace(/\\/g, '/').trim();
  const collapsed = raw.replace(/\/{2,}/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
  return collapsed;
}

export function validateWorkPath(input: unknown): { ok: true; path: string } | { ok: false; error: string } {
  const path = normalizeWorkPath(input);
  if (!path) return { ok: false, error: 'Path is required.' };
  if (path.length > MAX_PATH_LENGTH) return { ok: false, error: 'Path is too long.' };
  if (CONTROL_CHARS.test(path)) return { ok: false, error: 'Path contains invalid characters.' };
  const segments = path.split('/');
  if (segments.length > MAX_PATH_DEPTH) return { ok: false, error: 'Path is nested too deeply.' };
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') {
      return { ok: false, error: 'Path traversal is not allowed.' };
    }
  }
  return { ok: true, path };
}

export function dirname(path: string): string {
  const i = path.lastIndexOf('/');
  return i === -1 ? '' : path.slice(0, i);
}

export function basename(path: string): string {
  const i = path.lastIndexOf('/');
  return i === -1 ? path : path.slice(i + 1);
}

export function isWithinDir(filePath: string, dir: string): boolean {
  if (!dir) return true;
  return filePath === dir || filePath.startsWith(`${dir}/`);
}

const MIME_BY_EXT: Record<string, string> = {
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  json: 'application/json',
  md: 'text/markdown',
  txt: 'text/plain',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  ico: 'image/x-icon',
};

export function mimeForPath(path: string): string {
  const ext = basename(path).split('.').pop()?.toLowerCase() ?? '';
  return MIME_BY_EXT[ext] ?? 'text/plain';
}

/** Browser-previewable as text (editable in Work Mode). */
export function isEditableText(path: string): boolean {
  const ext = basename(path).split('.').pop()?.toLowerCase() ?? '';
  return ['html', 'htm', 'css', 'js', 'mjs', 'json', 'md', 'txt', 'svg'].includes(ext) || !basename(path).includes('.');
}
