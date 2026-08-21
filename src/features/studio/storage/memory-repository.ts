/**
 * R1 Studio — in-memory repository implementation.
 *
 * Implements the exact same contracts as the IndexedDB layer so tests (and
 * any future alternative backend) exercise identical semantics: path
 * validation, create-vs-write conflict rules, rename clashes, duplicate
 * naming, search caps and project isolation.
 */

import type {
  ProjectMeta,
  RepoResult,
  SearchHit,
  StudioAssetMeta,
  StudioFile,
  StudioFileMeta,
} from '@/features/studio/types';
import { basename, dirname, extOf, joinPath, validateProjectPath } from '@/features/studio/storage/path-utils';
import { generateProjectId } from '@/features/studio/storage/repositories';
import type {
  AssetRepository,
  FileRepository,
  ProjectRepository,
  WorkspaceRepository,
  WorkspaceState,
} from '@/features/studio/storage/repository-types';

const STARTER_HTML = '<!DOCTYPE html>\n<html>\n<head><title>New Project</title></head>\n<body></body>\n</html>\n';

export class MemoryProjectRepository implements ProjectRepository {
  private projects = new Map<string, ProjectMeta>();

  async listProjects(): Promise<ProjectMeta[]> {
    return [...this.projects.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async getProject(id: string): Promise<ProjectMeta | null> {
    return this.projects.get(id) ?? null;
  }

  async createProject(input: {
    name: string;
    description?: string;
    template?: 'blank' | 'starter';
  }): Promise<RepoResult<ProjectMeta>> {
    const name = input.name.trim();
    if (!name || name.length > 80) return { ok: false, error: 'Project name must be 1–80 characters.' };
    const ts = Date.now();
    const project: ProjectMeta = {
      id: generateProjectId(),
      name,
      type: 'web',
      description: input.description?.trim() || undefined,
      createdAt: ts,
      updatedAt: ts,
    };
    this.projects.set(project.id, project);
    return { ok: true, value: project };
  }

  async updateProject(id: string, patch: Partial<Pick<ProjectMeta, 'name' | 'description'>>): Promise<RepoResult<ProjectMeta>> {
    const existing = this.projects.get(id);
    if (!existing) return { ok: false, error: 'Project not found.', code: 'not-found' };
    const updated: ProjectMeta = { ...existing, ...patch, updatedAt: Date.now() };
    this.projects.set(id, updated);
    return { ok: true, value: updated };
  }

  async deleteProject(id: string): Promise<boolean> {
    return this.projects.delete(id);
  }
}

export class MemoryFileRepository implements FileRepository {
  private files = new Map<string, Map<string, StudioFile>>();
  /** Bumped whenever any mutation happens — lets tests observe writes. */
  public revision = 0;

  private storeFor(projectId: string): Map<string, StudioFile> {
    let store = this.files.get(projectId);
    if (!store) {
      store = new Map();
      this.files.set(projectId, store);
    }
    return store;
  }

  seed(projectId: string, entries: Record<string, string>): void {
    const store = this.storeFor(projectId);
    for (const [path, content] of Object.entries(entries)) {
      const check = validateProjectPath(path);
      if (!check.ok) throw new Error(`seed: invalid path ${path}`);
      store.set(check.value, { projectId, path: check.value, content, createdAt: 0, updatedAt: 0 });
    }
  }

  async listFiles(projectId: string): Promise<StudioFileMeta[]> {
    const store = this.files.get(projectId);
    if (!store) return [];
    return [...store.values()]
      .map((f) => ({ projectId, path: f.path, size: f.content.length, updatedAt: f.updatedAt }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  async readFile(projectId: string, path: string): Promise<StudioFile | null> {
    const check = validateProjectPath(path);
    if (!check.ok) return null;
    return this.storeFor(projectId).get(check.value) ?? null;
  }

  async createFile(projectId: string, path: string, content = ''): Promise<RepoResult<StudioFile>> {
    const check = validateProjectPath(path);
    if (!check.ok) return { ok: false, error: check.value, code: 'invalid-path' };
    const store = this.storeFor(projectId);
    if (store.has(check.value)) {
      return { ok: false, error: `"${check.value}" already exists.`, code: 'exists' };
    }
    const ts = Date.now();
    const file: StudioFile = { projectId, path: check.value, content, createdAt: ts, updatedAt: ts };
    store.set(check.value, file);
    this.revision += 1;
    return { ok: true, value: file };
  }

  async writeFile(projectId: string, path: string, content: string): Promise<RepoResult<StudioFile>> {
    const check = validateProjectPath(path);
    if (!check.ok) return { ok: false, error: check.value, code: 'invalid-path' };
    const store = this.storeFor(projectId);
    const existing = store.get(check.value);
    const file: StudioFile = existing
      ? { ...existing, content, updatedAt: Date.now() }
      : { projectId, path: check.value, content, createdAt: Date.now(), updatedAt: Date.now() };
    store.set(check.value, file);
    this.revision += 1;
    return { ok: true, value: file };
  }

  async deleteFile(projectId: string, path: string): Promise<boolean> {
    const check = validateProjectPath(path);
    if (!check.ok) return false;
    const deleted = this.storeFor(projectId).delete(check.value);
    if (deleted) this.revision += 1;
    return deleted;
  }

  async renameFile(projectId: string, path: string, newPath: string): Promise<RepoResult<StudioFile>> {
    const from = validateProjectPath(path);
    if (!from.ok) return { ok: false, error: from.value, code: 'invalid-path' };
    const to = validateProjectPath(newPath);
    if (!to.ok) return { ok: false, error: to.value, code: 'invalid-path' };
    const store = this.storeFor(projectId);
    const existing = store.get(from.value);
    if (!existing) return { ok: false, error: `"${from.value}" was not found.`, code: 'not-found' };
    if (from.value === to.value) return { ok: true, value: existing };
    if (store.has(to.value)) return { ok: false, error: `"${to.value}" already exists.`, code: 'exists' };
    store.delete(from.value);
    const moved: StudioFile = { ...existing, path: to.value, updatedAt: Date.now() };
    store.set(to.value, moved);
    this.revision += 1;
    return { ok: true, value: moved };
  }

  async duplicateFile(projectId: string, path: string): Promise<RepoResult<StudioFile>> {
    const source = await this.readFile(projectId, path);
    if (!source) return { ok: false, error: `"${path}" was not found.`, code: 'not-found' };
    const base = basename(path);
    const dot = base.lastIndexOf('.');
    const stem = dot > 0 ? base.slice(0, dot) : base;
    const ext = dot > 0 ? base.slice(dot) : '';
    let candidate = joinPath(dirname(path), `${stem}-copy${ext}`);
    let n = 2;
    while ((await this.readFile(projectId, candidate)) !== null && n < 100) {
      candidate = joinPath(dirname(path), `${stem}-copy-${n}${ext}`);
      n += 1;
    }
    return this.createFile(projectId, candidate, source.content);
  }

  async moveFiles(
    projectId: string,
    moves: Array<{ from: string; to: string }>
  ): Promise<RepoResult<{ moved: number }>> {
    if (moves.length === 0) return { ok: true, value: { moved: 0 } };

    // Validate the entire batch first — atomic semantics.
    const plan: Array<{ from: string; to: string }> = [];
    for (const move of moves) {
      const from = validateProjectPath(move.from);
      if (!from.ok) return { ok: false, error: from.value, code: 'invalid-path' };
      const to = validateProjectPath(move.to);
      if (!to.ok) return { ok: false, error: to.value, code: 'invalid-path' };
      if (from.value === to.value) continue;
      plan.push({ from: from.value, to: to.value });
    }
    if (plan.length === 0) return { ok: true, value: { moved: 0 } };

    const store = this.storeFor(projectId);
    for (const m of plan) {
      if (!store.has(m.from)) {
        return { ok: false, error: `"${m.from}" was not found.`, code: 'not-found' };
      }
      if (store.has(m.to)) {
        return { ok: false, error: `"${m.to}" already exists.`, code: 'exists' };
      }
    }

    for (const m of plan) {
      const existing = store.get(m.from);
      if (!existing) continue;
      store.delete(m.from);
      store.set(m.to, { ...existing, path: m.to, updatedAt: Date.now() });
    }
    if (plan.length > 0) this.revision += 1;
    return { ok: true, value: { moved: plan.length } };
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
    for (const meta of await this.listFiles(projectId)) {
      if (hits.length >= totalCap) break;
      const file = await this.readFile(projectId, meta.path);
      if (!file) continue;
      let fileHits = 0;
      const lines = file.content.split('\n');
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

export class MemoryAssetRepository implements AssetRepository {
  private assets = new Map<string, Map<string, { bytes: ArrayBuffer; mimeType: string; updatedAt: number }>>();

  async listAssets(projectId: string): Promise<StudioAssetMeta[]> {
    const store = this.assets.get(projectId);
    if (!store) return [];
    return [...store.entries()]
      .map(([path, a]) => ({ projectId, path, size: a.bytes.byteLength, mimeType: a.mimeType, updatedAt: a.updatedAt }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  async writeAsset(projectId: string, path: string, bytes: ArrayBuffer, mimeType: string): Promise<RepoResult<StudioAssetMeta>> {
    const check = validateProjectPath(path);
    if (!check.ok) return { ok: false, error: check.value, code: 'invalid-path' };
    const store = this.assets.get(projectId) ?? new Map();
    this.assets.set(projectId, store);
    const ts = Date.now();
    store.set(check.value, { bytes, mimeType, updatedAt: ts });
    return { ok: true, value: { projectId, path: check.value, size: bytes.byteLength, mimeType, updatedAt: ts } };
  }

  async readAsset(projectId: string, path: string): Promise<{ bytes: ArrayBuffer; mimeType: string } | null> {
    const check = validateProjectPath(path);
    if (!check.ok) return null;
    return this.assets.get(projectId)?.get(check.value) ?? null;
  }

  async deleteAsset(projectId: string, path: string): Promise<boolean> {
    const check = validateProjectPath(path);
    if (!check.ok) return false;
    return this.assets.get(projectId)?.delete(check.value) ?? false;
  }
}

export class MemoryWorkspaceRepository implements WorkspaceRepository {
  private states = new Map<string, WorkspaceState>();

  async load(userId: string): Promise<WorkspaceState | null> {
    return this.states.get(userId) ?? null;
  }

  async save(userId: string, state: WorkspaceState): Promise<void> {
    this.states.set(userId, { ...state });
  }
}
