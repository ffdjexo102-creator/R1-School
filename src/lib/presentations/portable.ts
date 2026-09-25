// ─── R1 Presentation Studio: canonical document portability (M5) ─────────────
// `.r1presentation` is a plain JSON dump of the canonical PresentationState —
// never a second source of truth. Import therefore re-runs the SAME two gates
// the server and the editor use (parsePresentation → validatePresentation),
// so a file can only replace the document if it would have been accepted as
// live state. Nothing here executes, fetches, or renders file content.

import { migratePresentation, readSchemaVersion } from './schema';
import type { Presentation } from './schema';
import { validatePresentation } from './validator';

export const MAX_PORTABLE_BYTES = 2_000_000;
export const PORTABLE_EXTENSION = '.r1presentation.json';

export type PortableResult =
  | { ok: true; doc: Presentation; title: string }
  | { ok: false; error: string };

/**
 * Accepts a parsed JSON value and returns a fully validated canonical document.
 * Rejects: non-objects, foreign JSON, structurally invalid documents, and
 * documents that violate presentation invariants (duplicate ids, unknown
 * component kinds, out-of-canvas geometry, ...).
 */
export function parsePortableDocument(raw: unknown): PortableResult {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Not a presentation document.' };
  }
  const candidate = raw as Record<string, unknown>;
  // A .r1presentation file is a PresentationState dump. Anything without the
  // marker keys is a different JSON file that happens to share the extension.
  try {
    readSchemaVersion(raw);
  } catch (e) {
    return { ok: false, error: `Invalid document: ${e instanceof Error ? e.message : 'unreadable'}`.slice(0, 300) };
  }
  if (!Array.isArray(candidate.slides)) {
    return { ok: false, error: 'Not an R1 presentation document.' };
  }
  let doc: Presentation;
  try {
    // M7: older formats are migrated forward; newer formats are refused.
    doc = migratePresentation(raw);
  } catch (e) {
    const reason = e instanceof Error ? e.message : 'unreadable';
    return { ok: false, error: `Invalid document: ${reason}`.slice(0, 300) };
  }
  const check = validatePresentation(doc);
  if (!check.valid) {
    const first = check.issues[0];
    return { ok: false, error: `Invalid document: ${first ? `${first.path} ${first.message}` : 'unknown'}` };
  }
  return { ok: true, doc, title: doc.title || 'Presentation' };
}

/** Format version an imported file claims, for UI messaging. */
export function portableFormatVersion(file: unknown): number | null {
  try {
    return readSchemaVersion(file);
  } catch {
    return null;
  }
}

/** Reads a user-picked file and applies the same gates. Browser only. */
export async function loadPortableFile(file: File): Promise<PortableResult> {
  if (file.size > MAX_PORTABLE_BYTES) {
    return { ok: false, error: 'File is too large (max 2 MB).' };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    return { ok: false, error: 'File is not valid JSON.' };
  }
  return parsePortableDocument(raw);
}

/** Filename used by both the M4 exporter and M5 importer. */
export function portableFilename(title: string): string {
  const safe = (title || 'presentation')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'presentation';
  return `${safe}${PORTABLE_EXTENSION}`;
}
