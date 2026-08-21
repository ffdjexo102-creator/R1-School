/**
 * R1 Studio — filesystem operation planning.
 *
 * Pure functions that turn Explorer intents (drag & drop, rename, delete)
 * into validated repository batches BEFORE any I/O happens. Keeping these
 * decisions pure makes the dangerous paths (folder moves, self-nesting,
 * collisions) unit-testable without a DOM or IndexedDB.
 *
 * Path rules come exclusively from lib/studio/path-safety — never re-implemented.
 */

import { basename, dirname, validateProjectPath } from '@/lib/studio/path-safety';

// ─── Name validation ─────────────────────────────────────────────────────────

/** Characters that are invalid in a single path segment on major platforms. */
const INVALID_NAME_CHARS = /[<>:"|?*\u0000-\u001f]/;
/** Reserved Windows device names, case-insensitive. */
const RESERVED_NAMES = new Set([
  'con', 'prn', 'aux', 'nul',
  'com1', 'com2', 'com3', 'com4', 'com5', 'com6', 'com7', 'com8', 'com9',
  'lpt1', 'lpt2', 'lpt3', 'lpt4', 'lpt5', 'lpt6', 'lpt7', 'lpt8', 'lpt9',
]);

export type NameValidation =
  | { ok: true; value: string }
  | { ok: false; error: string };

/** Validate a single new file/folder name (one segment, not a path). */
export function validateNewName(raw: string): NameValidation {
  const name = raw.trim().replace(/^\/+|\/+$/g, '');
  if (!name) return { ok: false, error: 'A name is required.' };
  if (name.includes('/')) return { ok: false, error: 'The name cannot contain slashes.' };
  if (name === '.' || name === '..') {
    return { ok: false, error: 'This name is reserved.' };
  }
  if (name.includes('\\')) return { ok: false, error: 'Backslashes are not allowed.' };
  if (INVALID_NAME_CHARS.test(name)) {
    return { ok: false, error: 'The name contains characters that are not allowed.' };
  }
  if (RESERVED_NAMES.has(name.toLowerCase())) {
    return { ok: false, error: `"${name}" is a reserved device name.` };
  }
  if (name.length > 96) return { ok: false, error: 'The name is too long (max 96 characters).' };
  if (name.endsWith('.')) return { ok: false, error: 'The name cannot end with a dot.' };
  return { ok: true, value: name };
}

// ─── Move planning ───────────────────────────────────────────────────────────

export interface PlannedMove {
  from: string;
  to: string;
}

export type MovePlan =
  | { ok: true; moves: PlannedMove[]; movedFolderTo: string | null }
  | { ok: false; error: string };

export function isFolderMarker(path: string): boolean {
  return path.endsWith('/.keep');
}

/** The folder a tree node represents (marker path → folder path; file → parent dir). */
export function containerDirOf(path: string): string {
  if (isFolderMarker(path)) return path.slice(0, -'/.keep'.length);
  return dirname(path);
}

/**
 * Plan moving one Explorer entry (file OR folder) into a target folder.
 *
 * @param entryPath   The tree node path ('src' folder arrives as 'src/.keep').
 * @param targetDir   Destination folder ('' = project root).
 * @param allFilePaths Every file path in the project (to expand folders).
 */
export function planMove(
  entryPath: string,
  targetDir: string,
  allFilePaths: readonly string[]
): MovePlan {
  // The project root is the empty string — valid as a destination, never a source.
  let targetValue = '';
  if (targetDir !== '') {
    const target = validateProjectPath(targetDir);
    if (!target.ok) return { ok: false, error: target.value };
    targetValue = target.value;
  }

  // ── Folder move ──────────────────────────────────────────────────────────
  if (isFolderMarker(entryPath)) {
    const fromDir = entryPath.slice(0, -'/.keep'.length);
    const name = basename(fromDir);

    if (targetValue === fromDir) {
      return { ok: false, error: 'The folder is already there.' };
    }
    // Self-nesting: cannot drop a folder into itself or any descendant.
    if (targetValue.startsWith(`${fromDir}/`)) {
      return { ok: false, error: 'A folder cannot be moved inside itself.' };
    }

    const toDir = targetValue ? `${targetValue}/${name}` : name;
    const prefix = `${fromDir}/`;

    const moves: PlannedMove[] = [];
    // Marker first so empty folders survive the move.
    moves.push({ from: entryPath, to: `${toDir}/.keep` });
    for (const p of allFilePaths) {
      if (p !== entryPath && p.startsWith(prefix)) {
        moves.push({ from: p, to: `${toDir}/${p.slice(prefix.length)}` });
      }
    }
    return { ok: true, moves, movedFolderTo: toDir };
  }

  // ── File move ────────────────────────────────────────────────────────────
  const check = validateProjectPath(entryPath);
  if (!check.ok) return { ok: false, error: check.value };

  const name = basename(check.value);
  if (name === '.keep') return { ok: false, error: 'System files cannot be moved.' };

  const currentDir = dirname(check.value);
  if (currentDir === targetValue) {
    return { ok: false, error: 'The file is already in that folder.' };
  }

  const to = targetValue ? `${targetValue}/${name}` : name;
  return { ok: true, moves: [{ from: check.value, to }], movedFolderTo: null };
}

// ─── Dirty-close policy ──────────────────────────────────────────────────────

/** Which tabs block a destructive action because they hold unsaved work? */
export function dirtyConflicts(
  tabs: ReadonlyArray<{ path: string; content: string; savedContent: string }>,
  affectedPaths: readonly string[]
): string[] {
  const set = new Set(affectedPaths);
  return tabs
    .filter((t) => t.content !== t.savedContent && set.has(t.path))
    .map((t) => t.path);
}

/** Repoint open-tab bookkeeping after a batch move. */
export function repointTabPath(
  tabPath: string,
  moves: ReadonlyArray<PlannedMove>
): string | null {
  for (const m of moves) {
    if (tabPath === m.from) return m.to;
    if (tabPath.startsWith(`${m.from}/`)) return `${m.to}/${tabPath.slice(m.from.length + 1)}`;
  }
  return null;
}
