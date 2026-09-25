// ─── R1 Presentation Studio: browser persistence client (M1) ─────────────────
// Server rows (Supabase) + local IndexedDB drafts (idb). Autosave is debounced;
// every keystroke never hits the network.

import { openDB } from 'idb';
import type { Presentation } from './schema';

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

export async function savePresentationRemote(id: string, doc: Presentation): Promise<void> {
  const res = await fetch(`/api/presentations/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ document: doc, title: doc.title }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Could not save presentation.');
  }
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

export async function restoreVersion(id: string, versionId: string): Promise<{ document: Presentation; fromVersion: number }> {
  const res = await fetch(`/api/presentations/${id}/versions/${versionId}/restore`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Could not restore version.');
  return { document: data.document as Presentation, fromVersion: Number(data.restored?.fromVersion ?? 0) };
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

/** M9: delete a saved checkpoint. */
export async function deleteVersion(id: string, versionId: string): Promise<void> {
  const res = await fetch(`/api/presentations/${id}/versions/${versionId}`, { method: 'DELETE' });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Could not delete version.');
  }
}
