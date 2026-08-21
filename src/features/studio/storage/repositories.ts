/**
 * R1 Studio — IndexedDB storage layer (idb v7).
 *
 * LOCAL-FIRST: this is the source of truth for project source code. Nothing
 * here talks to the network. The database lives entirely on the user's
 * device; a project created on one browser does not appear on another.
 *
 * Schema v1:
 *   projects  (keyPath 'id')            — ProjectMeta
 *   files     (keyPath ['projectId','path'], index 'by-project')
 *   assets    (keyPath ['projectId','path'], index 'by-project')
 *   settings  (keyPath 'key')           — workspace UI state per user
 *
 * The preview service worker reads the `files` store directly (read-only,
 * opened without a version argument) — keep names/shape in sync with
 * public contract documented in docs/R1_STUDIO.md.
 */

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  ProjectMeta,
  RepoResult,
  SearchHit,
  StudioAssetMeta,
  StudioFile,
  StudioFileMeta,
} from '@/features/studio/types';
import { basename, dirname, extOf, joinPath, validateProjectPath } from '@/features/studio/storage/path-utils';
import type {
  AssetRepository,
  FileRepository,
  ProjectRepository,
  WorkspaceRepository,
  WorkspaceState,
} from '@/features/studio/storage/repository-types';

export const STUDIO_DB_NAME = 'r1-studio';
export const STUDIO_DB_VERSION = 1;

export const STORE_PROJECTS = 'projects';
export const STORE_FILES = 'files';
export const STORE_ASSETS = 'assets';
export const STORE_SETTINGS = 'settings';

interface StudioDB extends DBSchema {
  projects: {
    key: string;
    value: ProjectMeta;
    indexes: { 'by-updated': number };
  };
  files: {
    key: [string, string];
    value: StudioFile;
    indexes: { 'by-project': string };
  };
  assets: {
    key: [string, string];
    value: {
      projectId: string;
      path: string;
      bytes: ArrayBuffer;
      mimeType: string;
      createdAt: number;
      updatedAt: number;
    };
    indexes: { 'by-project': string };
  };
  settings: {
    key: string;
    value: { key: string; value: unknown };
  };
}

type StudioDatabase = IDBPDatabase<StudioDB>;

let dbPromise: Promise<StudioDatabase> | null = null;

/** Thrown when IndexedDB is unavailable (private mode, blocked storage…). */
export class StorageUnavailableError extends Error {
  constructor(cause: unknown) {
    super(
      'Local storage is unavailable. R1 Studio stores projects in your browser (IndexedDB), which appears to be blocked or full. Check site settings/private mode and retry.'
    );
    this.name = 'StorageUnavailableError';
    this.cause = cause;
  }
}

function openStudioDb(): Promise<StudioDatabase> {
  if (!dbPromise) {
    dbPromise = openDB<StudioDB>(STUDIO_DB_NAME, STUDIO_DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
          const projects = db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
          projects.createIndex('by-updated', 'updatedAt');
        }
        if (!db.objectStoreNames.contains(STORE_FILES)) {
          const files = db.createObjectStore(STORE_FILES, { keyPath: ['projectId', 'path'] });
          files.createIndex('by-project', 'projectId');
        }
        if (!db.objectStoreNames.contains(STORE_ASSETS)) {
          const assets = db.createObjectStore(STORE_ASSETS, { keyPath: ['projectId', 'path'] });
          assets.createIndex('by-project', 'projectId');
        }
        if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
          db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
        }
      },
      blocked() {
        // Another tab holds an older connection open. The promise stays
        // pending; the UI shows its loading state until resolved.
      },
      blocking() {
        // This tab is blocking an upgrade elsewhere — close so the other
        // tab can proceed; next navigation reopens the new schema.
        dbPromise = null;
      },
    }).catch((err) => {
      dbPromise = null;
      throw new StorageUnavailableError(err);
    });
  }
  return dbPromise;
}

async function withDb<T>(fn: (db: StudioDatabase) => Promise<T>): Promise<T> {
  const db = await openStudioDb();
  return fn(db);
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function toMeta(file: StudioFile): StudioFileMeta {
  return {
    projectId: file.projectId,
    path: file.path,
    size: file.content.length,
    updatedAt: file.updatedAt,
  };
}

function checkPath(path: string): RepoResult<string> {
  const check = validateProjectPath(path);
  return check.ok ? { ok: true, value: check.value } : { ok: false, error: check.value, code: 'invalid-path' };
}

function now(): number {
  return Date.now();
}

// ─── Projects ────────────────────────────────────────────────────────────────

const STARTER_FILES: Array<{ path: string; content: string }> = [
  {
    path: 'index.html',
    content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>My Website</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <main class="hero">
    <h1>Hello from R1 Studio 👋</h1>
    <p>Edit files on the left, ask the AI agent on the right, hit Publish when ready.</p>
    <button id="cta">Click me</button>
  </main>
  <script src="script.js"></script>
</body>
</html>
`,
  },
  {
    path: 'style.css',
    content: `:root {
  --accent: #2563eb;
}

* { box-sizing: border-box; }

body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  font-family: system-ui, -apple-system, sans-serif;
  background: #0f172a;
  color: #e2e8f0;
}

.hero {
  text-align: center;
  padding: 3rem;
}

button {
  margin-top: 1rem;
  padding: 0.75rem 1.5rem;
  border: none;
  border-radius: 0.75rem;
  background: var(--accent);
  color: white;
  font-size: 1rem;
  cursor: pointer;
}
`,
  },
  {
    path: 'script.js',
    content: `const cta = document.getElementById('cta');
let clicks = 0;

cta.addEventListener('click', () => {
  clicks += 1;
  cta.textContent = clicks === 1 ? 'Clicked once!' : \`Clicked \${clicks} times!\`;
  console.log('Button clicked', { clicks });
});
`,
  },
];

class IdbProjectRepository implements ProjectRepository {
  async listProjects(): Promise<ProjectMeta[]> {
    return withDb(async (db) => {
      const all = await db.getAll(STORE_PROJECTS);
      return all.sort((a, b) => b.updatedAt - a.updatedAt);
    });
  }

  async getProject(id: string): Promise<ProjectMeta | null> {
    return withDb(async (db) => (await db.get(STORE_PROJECTS, id)) ?? null);
  }

  async createProject(input: {
    name: string;
    description?: string;
    template?: 'blank' | 'starter';
  }): Promise<RepoResult<ProjectMeta>> {
    const name = input.name.trim();
    if (!name || name.length > 80) {
      return { ok: false, error: 'Project name must be 1–80 characters.' };
    }
    const id = generateProjectId();
    const ts = now();
    const project: ProjectMeta = {
      id,
      name,
      type: 'web',
      description: input.description?.trim() || undefined,
      createdAt: ts,
      updatedAt: ts,
    };

    try {
      await withDb(async (db) => {
        const tx = db.transaction([STORE_PROJECTS, STORE_FILES], 'readwrite');
        await tx.objectStore(STORE_PROJECTS).put(project);
        const files = tx.objectStore(STORE_FILES);
        const seed =
          input.template === 'blank'
            ? [{ path: 'index.html', content: '' }]
            : STARTER_FILES;
        for (const f of seed) {
          await files.put({
            projectId: id,
            path: f.path,
            content: f.content,
            createdAt: ts,
            updatedAt: ts,
          });
        }
        await tx.done;
      });
      return { ok: true, value: project };
    } catch (err) {
      if (err instanceof StorageUnavailableError) throw err;
      return { ok: false, error: 'Could not create the project.', code: 'io' };
    }
  }

  async updateProject(id: string, patch: Partial<Pick<ProjectMeta, 'name' | 'description'>>): Promise<RepoResult<ProjectMeta>> {
    try {
      return await withDb(async (db) => {
        const existing = await db.get(STORE_PROJECTS, id);
        if (!existing) return { ok: false, error: 'Project not found.', code: 'not-found' };
        const updated: ProjectMeta = {
          ...existing,
          ...patch,
          name: patch.name !== undefined ? patch.name.trim().slice(0, 80) || existing.name : existing.name,
          updatedAt: now(),
        };
        await db.put(STORE_PROJECTS, updated);
        return { ok: true, value: updated };
      });
    } catch (err) {
      if (err instanceof StorageUnavailableError) throw err;
      return { ok: false, error: 'Could not update the project.', code: 'io' };
    }
  }

  async deleteProject(id: string): Promise<boolean> {
    try {
      return await withDb(async (db) => {
        const existed = (await db.getKey(STORE_PROJECTS, id)) !== undefined;
        if (!existed) return false;
        const tx = db.transaction([STORE_PROJECTS, STORE_FILES, STORE_ASSETS], 'readwrite');
        await tx.objectStore(STORE_PROJECTS).delete(id);
        for (const store of [STORE_FILES, STORE_ASSETS] as const) {
          const index = tx.objectStore(store).index('by-project');
          let cursor = await index.openCursor(IDBKeyRange.only(id));
          while (cursor) {
            await cursor.delete();
            cursor = await cursor.continue();
          }
        }
        await tx.done;
        return true;
      });
    } catch (err) {
      if (err instanceof StorageUnavailableError) throw err;
      return false;
    }
  }
}

/** Collision-resistant client-side project id. */
export function generateProjectId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

// ─── Files ───────────────────────────────────────────────────────────────────

class IdbFileRepository implements FileRepository {
  async listFiles(projectId: string): Promise<StudioFileMeta[]> {
    return withDb(async (db) => {
      const files = await db.getAllFromIndex(STORE_FILES, 'by-project', projectId);
      return files.map(toMeta).sort((a, b) => a.path.localeCompare(b.path));
    });
  }

  async readFile(projectId: string, path: string): Promise<StudioFile | null> {
    const check = checkPath(path);
    if (!check.ok) return null;
    return withDb(async (db) => (await db.get(STORE_FILES, [projectId, check.value])) ?? null);
  }

  async createFile(projectId: string, path: string, content = ''): Promise<RepoResult<StudioFile>> {
    const checked = checkPath(path);
    if (!checked.ok) return checked;
    const pathValue = checked.value;

    try {
      return await withDb(async (db) => {
        const existing = await db.getKey(STORE_FILES, [projectId, pathValue]);
        if (existing !== undefined) {
          return { ok: false, error: `"${pathValue}" already exists.`, code: 'exists' as const };
        }
        const ts = now();
        const file: StudioFile = { projectId, path: pathValue, content, createdAt: ts, updatedAt: ts };
        await db.put(STORE_FILES, file);
        await touchProject(db, projectId);
        return { ok: true, value: file };
      });
    } catch (err) {
      if (err instanceof StorageUnavailableError) throw err;
      return { ok: false, error: 'Could not create the file.', code: 'io' };
    }
  }

  async writeFile(projectId: string, path: string, content: string): Promise<RepoResult<StudioFile>> {
    const checked = checkPath(path);
    if (!checked.ok) return checked;
    const pathValue = checked.value;

    try {
      return await withDb(async (db) => {
        const ts = now();
        const existing = await db.get(STORE_FILES, [projectId, pathValue]);
        const file: StudioFile = existing
          ? { ...existing, content, updatedAt: ts }
          : { projectId, path: pathValue, content, createdAt: ts, updatedAt: ts };
        await db.put(STORE_FILES, file);
        await touchProject(db, projectId);
        return { ok: true, value: file };
      });
    } catch (err) {
      if (err instanceof StorageUnavailableError) throw err;
      return { ok: false, error: 'Could not save the file.', code: 'io' };
    }
  }

  async deleteFile(projectId: string, path: string): Promise<boolean> {
    const checked = checkPath(path);
    if (!checked.ok) return false;
    try {
      return await withDb(async (db) => {
        const had = (await db.getKey(STORE_FILES, [projectId, checked.value])) !== undefined;
        if (had) {
          await db.delete(STORE_FILES, [projectId, checked.value]);
          await touchProject(db, projectId);
        }
        return had;
      });
    } catch (err) {
      if (err instanceof StorageUnavailableError) throw err;
      return false;
    }
  }

  async renameFile(projectId: string, path: string, newPath: string): Promise<RepoResult<StudioFile>> {
    const from = checkPath(path);
    if (!from.ok) return from;
    const to = checkPath(newPath);
    if (!to.ok) return to;

    try {
      return await withDb(async (db) => {
        const existing = await db.get(STORE_FILES, [projectId, from.value]);
        if (!existing) return { ok: false, error: `"${from.value}" was not found.`, code: 'not-found' as const };
        if (from.value === to.value) return { ok: true, value: existing };
        const clash = await db.getKey(STORE_FILES, [projectId, to.value]);
        if (clash !== undefined) {
          return { ok: false, error: `"${to.value}" already exists.`, code: 'exists' as const };
        }
        const moved: StudioFile = { ...existing, path: to.value, updatedAt: now() };
        const tx = db.transaction(STORE_FILES, 'readwrite');
        await tx.store.delete([projectId, from.value]);
        await tx.store.put(moved);
        await tx.done;
        await touchProject(db, projectId);
        return { ok: true, value: moved };
      });
    } catch (err) {
      if (err instanceof StorageUnavailableError) throw err;
      return { ok: false, error: 'Could not rename the file.', code: 'io' };
    }
  }

  async duplicateFile(projectId: string, path: string): Promise<RepoResult<StudioFile>> {
    const base = basename(path);
    const dot = base.lastIndexOf('.');
    const stem = dot > 0 ? base.slice(0, dot) : base;
    const ext = dot > 0 ? base.slice(dot) : '';
    let candidate = joinPath(dirname(path), `${stem}-copy${ext}`);
    for (let i = 2; i < 100; i += 1) {
      const exists = await this.readFile(projectId, candidate);
      if (!exists) break;
      candidate = joinPath(dirname(path), `${stem}-copy-${i}${ext}`);
    }
    const source = await this.readFile(projectId, path);
    if (!source) return { ok: false, error: `"${path}" was not found.`, code: 'not-found' };
    return this.createFile(projectId, candidate, source.content);
  }

  async moveFiles(
    projectId: string,
    moves: Array<{ from: string; to: string }>
  ): Promise<RepoResult<{ moved: number }>> {
    if (moves.length === 0) return { ok: true, value: { moved: 0 } };

    // Validate + normalize every path BEFORE touching the store so a bad
    // batch can never leave the tree half-moved.
    const plan: Array<{ from: string; to: string }> = [];
    for (const move of moves) {
      const from = checkPath(move.from);
      if (!from.ok) return from;
      const to = checkPath(move.to);
      if (!to.ok) return to;
      if (from.value === to.value) continue; // no-op moves are skipped
      plan.push({ from: from.value, to: to.value });
    }
    if (plan.length === 0) return { ok: true, value: { moved: 0 } };

    /** Sentinel thrown inside the transaction; mapped back to a RepoResult. */
    class MoveFailure extends Error {
      constructor(
        public readonly code: 'not-found' | 'exists',
        message: string
      ) {
        super(message);
      }
    }

    try {
      const moved = await withDb(async (db) => {
        const tx = db.transaction(STORE_FILES, 'readwrite');
        const store = tx.objectStore(STORE_FILES);
        try {
          // Pre-flight inside the transaction: sources must exist, targets must not.
          for (const m of plan) {
            // eslint-disable-next-line no-await-in-loop
            const source = await store.get([projectId, m.from]);
            if (!source) throw new MoveFailure('not-found', `"${m.from}" was not found.`);
            // eslint-disable-next-line no-await-in-loop
            const clash = await store.getKey([projectId, m.to]);
            if (clash !== undefined) throw new MoveFailure('exists', `"${m.to}" already exists.`);
          }
          let count = 0;
          for (const m of plan) {
            // eslint-disable-next-line no-await-in-loop
            const source = await store.get([projectId, m.from]);
            if (!source) continue;
            // eslint-disable-next-line no-await-in-loop
            await store.delete([projectId, m.from]);
            // eslint-disable-next-line no-await-in-loop
            await store.put({ ...source, path: m.to, updatedAt: now() }, [projectId, m.to]);
            count += 1;
          }
          await tx.done;
          await touchProject(db, projectId);
          return count;
        } catch (err) {
          try {
            tx.abort();
          } catch {
            /* already aborted */
          }
          throw err;
        } finally {
          // Swallow the expected AbortError rejection of tx.done after abort.
          void tx.done.catch(() => undefined);
        }
      });
      return { ok: true, value: { moved } };
    } catch (err) {
      if (err instanceof StorageUnavailableError) throw err;
      if (err instanceof MoveFailure) {
        return { ok: false, error: err.message, code: err.code };
      }
      return { ok: false, error: 'Could not move the file(s).', code: 'io' };
    }
  }

  async searchFiles(
    projectId: string,
    query: string,
    opts?: { maxHitsPerFile?: number; maxTotalHits?: number }
  ): Promise<SearchHit[]> {
    const needle = query.toLowerCase();
    if (!needle) return [];
    const perFile = opts?.maxHitsPerFile ?? 20;
    const totalCap = opts?.maxTotalHits ?? 200;
    const hits: SearchHit[] = [];

    const metas = await this.listFiles(projectId);
    for (const meta of metas) {
      if (hits.length >= totalCap) break;
      const file = await this.readFile(projectId, meta.path);
      if (!file) continue;
      const lines = file.content.split('\n');
      let fileHits = 0;
      for (let i = 0; i < lines.length && fileHits < perFile && hits.length < totalCap; i += 1) {
        if (lines[i].toLowerCase().includes(needle)) {
          hits.push({ path: meta.path, line: i + 1, text: lines[i].slice(0, 240) });
          fileHits += 1;
        }
      }
    }
    return hits;
  }
}

async function touchProject(db: StudioDatabase, projectId: string): Promise<void> {
  const project = await db.get(STORE_PROJECTS, projectId);
  if (project) {
    await db.put(STORE_PROJECTS, { ...project, updatedAt: now() });
  }
}

// ─── Assets ──────────────────────────────────────────────────────────────────

class IdbAssetRepository implements AssetRepository {
  async listAssets(projectId: string): Promise<StudioAssetMeta[]> {
    return withDb(async (db) => {
      const rows = await db.getAllFromIndex(STORE_ASSETS, 'by-project', projectId);
      return rows
        .map((r) => ({
          projectId: r.projectId,
          path: r.path,
          size: r.bytes.byteLength,
          mimeType: r.mimeType,
          updatedAt: r.updatedAt,
        }))
        .sort((a, b) => a.path.localeCompare(b.path));
    });
  }

  async writeAsset(projectId: string, path: string, bytes: ArrayBuffer, mimeType: string): Promise<RepoResult<StudioAssetMeta>> {
    const checked = checkPath(path);
    if (!checked.ok) return checked;
    try {
      const ts = now();
      await withDb(async (db) => {
        await db.put(STORE_ASSETS, {
          projectId,
          path: checked.value,
          bytes,
          mimeType,
          createdAt: ts,
          updatedAt: ts,
        });
        await touchProject(db, projectId);
      });
      return {
        ok: true,
        value: { projectId, path: checked.value, size: bytes.byteLength, mimeType, updatedAt: ts },
      };
    } catch (err) {
      if (err instanceof StorageUnavailableError) throw err;
      return { ok: false, error: 'Could not store the asset.', code: 'io' };
    }
  }

  async readAsset(projectId: string, path: string): Promise<{ bytes: ArrayBuffer; mimeType: string } | null> {
    const checked = checkPath(path);
    if (!checked.ok) return null;
    return withDb(async (db) => {
      const row = await db.get(STORE_ASSETS, [projectId, checked.value]);
      return row ? { bytes: row.bytes, mimeType: row.mimeType } : null;
    });
  }

  async deleteAsset(projectId: string, path: string): Promise<boolean> {
    const checked = checkPath(path);
    if (!checked.ok) return false;
    return withDb(async (db) => {
      const had = (await db.getKey(STORE_ASSETS, [projectId, checked.value])) !== undefined;
      if (had) await db.delete(STORE_ASSETS, [projectId, checked.value]);
      return had;
    });
  }
}

// ─── Workspace state ─────────────────────────────────────────────────────────

class IdbWorkspaceRepository implements WorkspaceRepository {
  private keyFor(userId: string): string {
    return `workspace:${userId}`;
  }

  async load(userId: string): Promise<WorkspaceState | null> {
    try {
      return await withDb(async (db) => {
        const row = await db.get(STORE_SETTINGS, this.keyFor(userId));
        return (row?.value as WorkspaceState | undefined) ?? null;
      });
    } catch {
      return null;
    }
  }

  async save(userId: string, state: WorkspaceState): Promise<void> {
    try {
      await withDb(async (db) => {
        await db.put(STORE_SETTINGS, { key: this.keyFor(userId), value: state });
      });
    } catch {
      /* workspace persistence is best-effort */
    }
  }
}

// ─── Singletons ──────────────────────────────────────────────────────────────

export const idbProjectRepository = new IdbProjectRepository();
export const idbFileRepository = new IdbFileRepository();
export const idbAssetRepository = new IdbAssetRepository();
export const idbWorkspaceRepository = new IdbWorkspaceRepository();

/** Extension helper used by the publish flow (kept near storage). */
export function languageLabel(path: string): string {
  const ext = extOf(path);
  return ext ? ext.toUpperCase() : 'FILE';
}
