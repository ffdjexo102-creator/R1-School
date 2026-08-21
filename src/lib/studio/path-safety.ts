/**
 * R1 Studio — shared path safety rules.
 *
 * Pure module (no imports) usable from client code, server routes and the
 * preview service worker contract. Every layer that accepts a project path
 * (AI tools, publish endpoint, storage) validates through these helpers so
 * the rules exist in exactly one place.
 */

/** Maximum length of one path segment. */
export const MAX_SEGMENT_LENGTH = 96;
/** Maximum depth of a project-relative path. */
export const MAX_PATH_DEPTH = 12;

export interface PathValidation {
  ok: boolean;
  /** Normalized path when ok, otherwise a human-readable reason. */
  value: string;
}

/**
 * Validate + normalize a project-relative path.
 * Rules: forward slashes, no leading/trailing slash, no empty or `.`/`..`
 * segments, no backslashes, no control characters, bounded length/depth.
 */
export function validateProjectPath(input: string): PathValidation {
  if (typeof input !== 'string' || input.length === 0) {
    return { ok: false, value: 'Path is required.' };
  }
  if (input.length > 512) {
    return { ok: false, value: 'Path is too long (max 512 characters).' };
  }
  if (input.includes('\\')) {
    return { ok: false, value: 'Backslashes are not allowed in paths.' };
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(input)) {
    return { ok: false, value: 'Control characters are not allowed in paths.' };
  }

  const segments = input.split('/');
  if (segments.length > MAX_PATH_DEPTH) {
    return { ok: false, value: `Path is too deep (max ${MAX_PATH_DEPTH} levels).` };
  }

  const normalized: string[] = [];
  for (const segment of segments) {
    if (segment.length === 0 || segment === '.') continue; // tolerate ./ and //
    if (segment === '..') {
      return { ok: false, value: 'Path traversal ("..") is not allowed.' };
    }
    if (segment.length > MAX_SEGMENT_LENGTH) {
      return { ok: false, value: `Segment "${segment.slice(0, 24)}…" is too long.` };
    }
    normalized.push(segment);
  }

  if (normalized.length === 0) {
    return { ok: false, value: 'Path is required.' };
  }
  return { ok: true, value: normalized.join('/') };
}

/** Normalized directory part of a path ('' for root-level files). */
export function dirname(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx === -1 ? '' : path.slice(0, idx);
}

/** Last segment of a path. */
export function basename(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx === -1 ? path : path.slice(idx + 1);
}

/** Lowercased extension without the dot ('' when none). */
export function extOf(path: string): string {
  const base = basename(path);
  const idx = base.lastIndexOf('.');
  return idx <= 0 ? '' : base.slice(idx + 1).toLowerCase();
}

/** Join two project-relative paths. */
export function joinPath(dir: string, name: string): string {
  if (!dir) return name;
  return `${dir}/${name}`;
}
