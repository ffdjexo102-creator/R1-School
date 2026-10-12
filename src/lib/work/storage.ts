// ─── Work Mode storage layer — server-only, Supabase only ───────────────────
// Supabase is the single backend storage platform:
//   * PostgreSQL (work_files) holds metadata AND small text contents inline.
//   * Supabase Storage bucket 'work-files' holds larger/binary objects.
// A file lives in exactly ONE place, chosen by type/size — never duplicated.
//
// The bucket is private with no public/authenticated storage policies, so
// ONLY the service role can touch objects — and the service client is used
// here exclusively, AFTER Work authorization (resolveProject) has passed.
// Browsers never talk to Supabase Storage directly and never see keys.

import { createServiceSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import type { WorkProject } from '@/lib/work/authz';

export const WORK_BUCKET = 'work-files';

/** Default per-project quota (bytes). Override with R1_WORK_PROJECT_QUOTA_BYTES. */
export const DEFAULT_PROJECT_QUOTA_BYTES = 512 * 1024 * 1024;

/** Inline text limit; larger/binary content becomes a Storage object. */
export const INLINE_MAX_BYTES = 256 * 1024;

/** Absolute per-file cap for object uploads. */
export const OBJECT_MAX_BYTES = 10 * 1024 * 1024;

export class StorageUnavailableError extends Error {
  readonly code = 'storage_unavailable';
  constructor(message = 'File storage is temporarily unavailable.') {
    super(message);
  }
}

export class QuotaExceededError extends Error {
  readonly code = 'storage_quota_exceeded';
  constructor(message = 'Project storage quota exceeded.') {
    super(message);
  }
}

export type StorageBackend = 'inline' | 'object';

export interface StoredFileRef {
  id: string;
  path: string;
  content: string;
  storage_backend: StorageBackend | string;
  storage_key: string | null;
}

export interface StorageProvider {
  readonly name: 'supabase';
  readContent(project: WorkProject, file: StoredFileRef): Promise<string>;
  writeContent(
    project: WorkProject,
    file: { id: string; path: string },
    content: string,
    opts: { mime: string }
  ): Promise<{ backend: StorageBackend; storageKey: string | null }>;
  deleteContent(project: WorkProject, file: { storage_backend: string; storage_key: string | null }): Promise<void>;
}

/** Deterministic namespaced object key. Segments are sanitized so even a
 *  programming error upstream can never escape the project prefix. */
export function objectKeyFor(projectId: string, fileId: string): string {
  const clean = (seg: string): string => seg.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) || 'x';
  return `projects/${clean(projectId)}/files/${clean(fileId)}`;
}

function projectQuotaBytes(): number {
  const raw = Number(process.env.R1_WORK_PROJECT_QUOTA_BYTES);
  if (Number.isFinite(raw) && raw > 0) return Math.floor(raw);
  return DEFAULT_PROJECT_QUOTA_BYTES;
}

function serviceStorage() {
  const service = createServiceSupabaseClient();
  return service.storage.from(WORK_BUCKET);
}

function isInline(mime: string, byteLength: number): boolean {
  if (byteLength > INLINE_MAX_BYTES) return false;
  if (mime.startsWith('text/')) return true;
  return ['application/json', 'image/svg+xml'].includes(mime);
}

/** Pure placement decision (unit-tested): inline text vs Storage object. */
export function chooseBackend(mime: string, byteLength: number): StorageBackend {
  return isInline(mime, byteLength) ? 'inline' : 'object';
}

const supabaseProvider: StorageProvider = {
  name: 'supabase',

  async readContent(project, file) {
    if (file.storage_backend !== 'object' || !file.storage_key) return file.content;
    const expectedPrefix = `projects/${project.id}/`;
    if (!file.storage_key.startsWith(expectedPrefix)) {
      throw new StorageUnavailableError('File storage reference is invalid.');
    }
    let objects;
    try {
      objects = serviceStorage();
    } catch {
      throw new StorageUnavailableError();
    }
    const { data, error } = await objects.download(file.storage_key);
    if (error || !data) throw new StorageUnavailableError();
    return await data.text().catch(() => {
      throw new StorageUnavailableError();
    });
  },

  async writeContent(project, file, content, opts) {
    const byteLength = Buffer.byteLength(content, 'utf8');
    if (byteLength > OBJECT_MAX_BYTES) {
      throw new QuotaExceededError('File exceeds the 10 MB per-file limit.');
    }
    if (isInline(opts.mime, byteLength)) {
      return { backend: 'inline', storageKey: null };
    }
    let objects;
    try {
      objects = serviceStorage();
    } catch {
      throw new StorageUnavailableError();
    }
    const key = objectKeyFor(project.id, file.id);
    const { error } = await objects.upload(key, content, {
      contentType: `${opts.mime}; charset=utf-8`,
      upsert: true,
    });
    if (error) {
      if (/quota|exceeded|limit/i.test(error.message ?? '')) {
        throw new QuotaExceededError();
      }
      throw new StorageUnavailableError();
    }
    return { backend: 'object', storageKey: key };
  },

  async deleteContent(project, file) {
    if (file.storage_backend !== 'object' || !file.storage_key) return;
    const expectedPrefix = `projects/${project.id}/`;
    if (!file.storage_key.startsWith(expectedPrefix)) return;
    try {
      const objects = serviceStorage();
      await objects.remove([file.storage_key]).catch(() => null);
    } catch {
      // Best-effort: metadata deletion still removes user access.
    }
  },
};

/**
 * D3: strict project-wide object cleanup for project deletion.
 * Call ONLY after resolveProject owner check passed (route does this).
 * - Source keys come from work_files rows (DB truth) — caller passes them.
 * - Prefix-guarded: only `projects/<id>/` keys touched, never cross-project.
 * - Missing objects tolerated: Supabase remove() is idempotent; empty → no-op.
 * - Strict errors: remove() failure THROWS (StorageUnavailableError), so the
 *   caller must abort the DB delete and report honestly — never claim success
 *   when objects remain. Idempotent: retry after partial failure removes rest.
 */
export async function deleteProjectObjects(
  project: WorkProject,
  storageKeys: Array<string | null | undefined>
): Promise<{ attempted: number }> {
  const expectedPrefix = `projects/${project.id}/`;
  const keys = Array.from(
    new Set((storageKeys ?? []).filter((k): k is string => typeof k === 'string' && k.startsWith(expectedPrefix)))
  );
  if (keys.length === 0) return { attempted: 0 };
  let objects;
  try {
    objects = serviceStorage();
  } catch {
    throw new StorageUnavailableError('Project storage cleanup failed.');
  }
  const { error } = await objects.remove(keys);
  if (error) throw new StorageUnavailableError('Project storage cleanup failed.');
  return { attempted: keys.length };
}

/** Sum of stored bytes for quota accounting (metadata only — cheap). */
export async function projectUsageBytes(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  projectId: string
): Promise<number> {
  const { data } = await supabase.from('work_files').select('size_bytes').eq('project_id', projectId);
  return ((data ?? []) as { size_bytes?: number }[]).reduce(
    (sum, r) => sum + (typeof r.size_bytes === 'number' ? r.size_bytes : 0),
    0
  );
}

export async function checkQuota(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  projectId: string,
  deltaBytes: number
): Promise<void> {
  if (deltaBytes <= 0) return;
  const used = await projectUsageBytes(supabase, projectId).catch(() => 0);
  if (used + deltaBytes > projectQuotaBytes()) {
    throw new QuotaExceededError();
  }
}

/** Single Supabase-backed provider — no external configuration required. */
export async function projectStorage(_project: WorkProject): Promise<StorageProvider> {
  void _project;
  return supabaseProvider;
}

export function serverFileClient() {
  return createServerSupabaseClient();
}
