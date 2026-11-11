// ─── R1 Presentation Studio: browser persistence client (M1) ─────────────────
// Server rows (Supabase) + local IndexedDB drafts (idb). Autosave is debounced;
// every keystroke never hits the network.

import { openDB } from 'idb';
import type { Presentation } from './schema';
import type { QualityReport } from './quality-contract';
import { fingerprint } from './fingerprint';

const DB_NAME = 'r1-presentations';
const STORE = 'drafts';

async function db() {
  return openDB(DB_NAME, 1, {
    upgrade(d) {
      if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE);
    },
  });
}

export async function saveLocalDraft(id: string, doc: Presentation): Promise<void> {
  try {
    const d = await db();
    await d.put(STORE, { doc, savedAt: Date.now() }, id);
  } catch {
    // Private mode / quota — server autosave still works.
  }
}

export async function loadLocalDraft(id: string): Promise<Presentation | null> {
  try {
    const d = await db();
    const row = (await d.get(STORE, id)) as { doc: Presentation } | undefined;
    return row?.doc ?? null;
  } catch {
    return null;
  }
}

export async function clearLocalDraft(id: string): Promise<void> {
  try {
    const d = await db();
    await d.delete(STORE, id);
  } catch { /* noop */ }
}

export interface PresentationRow {
  id: string;
  title: string;
  version: number;
  updated_at: string;
  created_at: string;
}

export async function listPresentations(): Promise<PresentationRow[]> {
  const res = await fetch('/api/presentations');
  if (!res.ok) throw new Error('Could not list presentations.');
  const data = await res.json();
  return data.presentations ?? [];
}

export async function createPresentationRemote(title: string): Promise<PresentationRow> {
  const res = await fetch('/api/presentations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  if (!res.ok) throw new Error('Could not create presentation.');
  const data = await res.json();
  return data.presentation;
}

export async function loadPresentationRemote(id: string): Promise<{ id: string; title: string; document: Presentation; version: number }> {
  const res = await fetch(`/api/presentations/${id}`);
  if (!res.ok) throw new Error('Could not load presentation.');
  const data = await res.json();
  return {
    id: data.presentation.id,
    title: data.presentation.title,
    document: data.presentation.document as Presentation,
    version: data.presentation.version,
  };
}

/**
 * The server refused the write because the row moved underneath it (409
 * `stale_version`). Nothing was overwritten; `currentVersion`/`currentDocument`
 * are the state to merge against (see mergePresentationDocuments) before
 * retrying with a fresh compare-and-swap.
 */
export class PresentationSaveConflictError extends Error {
  readonly code = 'stale_version' as const;
  readonly currentVersion: number;
  readonly currentDocument: Presentation;

  constructor(currentVersion: number, currentDocument: Presentation, message?: string) {
    super(message ?? 'This presentation changed on the server while you were editing.');
    this.name = 'PresentationSaveConflictError';
    this.currentVersion = currentVersion;
    this.currentDocument = currentDocument;
  }
}

export interface SavePresentationResult {
  /** Row version after the write (or the current version when `unchanged`). */
  version: number;
  /** True when the server already held this exact document — no version bump. */
  unchanged: boolean;
}

/**
 * Persist a document with optimistic concurrency. Pass `expectedVersion` (the
 * canonical version this copy descends from) so the server can refuse a stale
 * write with a `PresentationSaveConflictError` instead of overwriting newer
 * work; without it the server still writes atomically (last-write-wins).
 */
export async function savePresentationRemote(
  id: string,
  doc: Presentation,
  opts?: { expectedVersion?: number },
): Promise<SavePresentationResult> {
  const res = await fetch(`/api/presentations/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      document: doc,
      title: doc.title,
      ...(opts?.expectedVersion ? { expectedVersion: opts.expectedVersion } : {}),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 409 && data?.code === 'stale_version' && data?.current) {
    throw new PresentationSaveConflictError(
      Number(data.currentVersion ?? data.current?.version ?? 0),
      data.current.document as Presentation,
    );
  }
  if (!res.ok) throw new Error(data.error || 'Could not save presentation.');
  return {
    version: Number(data.presentation?.version ?? 0),
    unchanged: data.unchanged === true,
  };
}

export async function snapshotVersion(id: string, label: string): Promise<void> {
  await fetch(`/api/presentations/${id}/versions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ label }),
  }).catch(() => {});
}

export interface VersionRow {
  id: string;
  version: number;
  label: string;
  created_at: string;
}

export async function listVersions(id: string): Promise<VersionRow[]> {
  const res = await fetch(`/api/presentations/${id}/versions`);
  if (!res.ok) throw new Error('Could not load version history.');
  const data = await res.json();
  return data.versions ?? [];
}

export async function restoreVersion(id: string, versionId: string): Promise<{ document: Presentation; fromVersion: number; version: number }> {
  const res = await fetch(`/api/presentations/${id}/versions/${versionId}/restore`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Could not restore version.');
  return {
    document: data.document as Presentation,
    fromVersion: Number(data.restored?.fromVersion ?? 0),
    // Row version the restore produced — the new canonical version to adopt.
    version: Number(data.restored?.version ?? 0),
  };
}

/** M9: rename a saved checkpoint. */
export async function renameVersion(id: string, versionId: string, label: string): Promise<VersionRow> {
  const res = await fetch(`/api/presentations/${id}/versions/${versionId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ label }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Could not rename version.');
  return data.version as VersionRow;
}

/**
 * Attach final rendered-verification evidence to the checkpoint the AI commit
 * produced. The fingerprint is computed from the exact document the browser
 * measured; the server recomputes it and refuses a mismatch. Nothing is
 * persisted when the report is not final.
 */
export async function attachVersionQuality(
  id: string,
  version: number,
  doc: Presentation,
  report: QualityReport,
): Promise<{ attached: boolean }> {
  const res = await fetch(`/api/presentations/${id}/versions`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ version, documentFingerprint: fingerprint(doc), quality: report }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Could not attach verification.');
  return { attached: data.attached === true };
}

/** Read back a checkpoint's persisted report (null for older checkpoints). */
export async function readVersionQuality(id: string, version: number): Promise<QualityReport | null> {
  const res = await fetch(`/api/presentations/${id}/versions?version=${encodeURIComponent(String(version))}`, {
    method: 'GET',
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => ({}));
  return (data.quality ?? null) as QualityReport | null;
}

export type SharedRole = 'view' | 'comment' | 'edit';

export interface SharedPresentation {
  id: string;
  title: string;
  document: Presentation;
  version: number;
  role: SharedRole;
}

/** Load a link-shared deck. Works without login: the token is the credential. */
export async function loadSharedPresentation(token: string): Promise<SharedPresentation> {
  const res = await fetch(`/api/shared/${encodeURIComponent(token)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'This link is invalid or no longer shared.');
  return {
    id: data.presentation.id,
    title: data.presentation.title,
    document: data.presentation.document as Presentation,
    version: data.presentation.version,
    role: data.role as SharedRole,
  };
}

/** Save a link-shared deck (server enforces the edit role). */
export async function saveSharedPresentation(token: string, doc: Presentation): Promise<number> {
  const res = await fetch(`/api/shared/${encodeURIComponent(token)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ document: doc, title: doc.title }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Could not save shared presentation.');
  return Number(data.presentation?.version ?? 0);
}

export interface DeckCommentRow {
  id: string;
  slideId?: string;
  author: string;
  body: string;
  createdAt?: string;
}

export async function listSharedComments(token: string): Promise<{ comments: DeckCommentRow[]; role: SharedRole }> {
  const res = await fetch(`/api/shared/${encodeURIComponent(token)}/comments`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Could not load comments.');
  return { comments: data.comments ?? [], role: data.role as SharedRole };
}

export async function postSharedComment(
  token: string,
  input: { body: string; author: string; slideId?: string },
): Promise<DeckCommentRow> {
  const res = await fetch(`/api/shared/${encodeURIComponent(token)}/comments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Could not post comment.');
  return data.comment as DeckCommentRow;
}

export interface ShareState {
  visibility: 'private' | 'link';
  /** 'private' = never shared, 'active' = the link works, 'revoked' = it died. */
  status: 'private' | 'active' | 'revoked';
  linkRole: SharedRole;
  /** Plaintext secret - OWNER ONLY, never present in a public payload. */
  token: string | null;
  /** Canonical public URL - OWNER ONLY. */
  url: string | null;
  updatedAt: string;
  revokedAt: string;
}

export async function getShareState(id: string): Promise<ShareState> {
  const res = await fetch(`/api/presentations/${id}/share`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Could not load sharing settings.');
  return data.sharing as ShareState;
}

export async function setShareState(
  id: string,
  input: { visibility: 'private' | 'link'; linkRole?: SharedRole; regenerate?: boolean },
): Promise<ShareState> {
  const res = await fetch(`/api/presentations/${id}/share`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Could not update sharing settings.');
  return data.sharing as ShareState;
}

export async function deleteDeckComment(id: string, commentId: string): Promise<void> {
  const res = await fetch(`/api/presentations/${id}/comments/${encodeURIComponent(commentId)}`, { method: 'DELETE' });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Could not delete comment.');
  }
}

/** M9: delete a saved checkpoint. */
export async function deleteVersion(id: string, versionId: string): Promise<void> {
  const res = await fetch(`/api/presentations/${id}/versions/${versionId}`, { method: 'DELETE' });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Could not delete version.');
  }
}
