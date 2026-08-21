/**
 * R1 Studio — storage repository interfaces.
 *
 * React components and the AI agent depend on these interfaces, never on
 * IndexedDB directly. Two implementations exist:
 *   - repositories.ts  → idb-backed (the real local-first store)
 *   - memory-repository.ts → in-memory (tests + fallback semantics checks)
 */

import type {
  ProjectMeta,
  RepoResult,
  SearchHit,
  StudioAssetMeta,
  StudioFile,
  StudioFileMeta,
} from '@/features/studio/types';

// ─── Projects ────────────────────────────────────────────────────────────────

export interface ProjectRepository {
  listProjects(): Promise<ProjectMeta[]>;
  getProject(id: string): Promise<ProjectMeta | null>;
  createProject(input: { name: string; description?: string; template?: 'blank' | 'starter' }): Promise<RepoResult<ProjectMeta>>;
  updateProject(id: string, patch: Partial<Pick<ProjectMeta, 'name' | 'description'>>): Promise<RepoResult<ProjectMeta>>;
  deleteProject(id: string): Promise<boolean>;
}

// ─── Files ───────────────────────────────────────────────────────────────────

export interface FileRepository {
  /** Metadata only — contents are loaded lazily per open file. */
  listFiles(projectId: string): Promise<StudioFileMeta[]>;
  readFile(projectId: string, path: string): Promise<StudioFile | null>;
  /** Create; fails when the path already exists. */
  createFile(projectId: string, path: string, content?: string): Promise<RepoResult<StudioFile>>;
  /** Upsert. */
  writeFile(projectId: string, path: string, content: string): Promise<RepoResult<StudioFile>>;
  deleteFile(projectId: string, path: string): Promise<boolean>;
  renameFile(projectId: string, path: string, newPath: string): Promise<RepoResult<StudioFile>>;
  duplicateFile(projectId: string, path: string): Promise<RepoResult<StudioFile>>;
  searchFiles(projectId: string, query: string, opts?: { maxHitsPerFile?: number; maxTotalHits?: number }): Promise<SearchHit[]>;
  /**
   * Atomically move/rename a batch of files (used for file moves and whole
   * folder moves). Every destination is validated BEFORE anything is written;
   * any failure aborts the entire batch so the tree never ends up half-moved.
   */
  moveFiles(
    projectId: string,
    moves: Array<{ from: string; to: string }>
  ): Promise<RepoResult<{ moved: number }>>;
}

// ─── Assets ──────────────────────────────────────────────────────────────────

export interface AssetRepository {
  listAssets(projectId: string): Promise<StudioAssetMeta[]>;
  writeAsset(projectId: string, path: string, bytes: ArrayBuffer, mimeType: string): Promise<RepoResult<StudioAssetMeta>>;
  readAsset(projectId: string, path: string): Promise<{ bytes: ArrayBuffer; mimeType: string } | null>;
  deleteAsset(projectId: string, path: string): Promise<boolean>;
}

// ─── Workspace (per-browser UI state) ────────────────────────────────────────

/** Per-tab editor state that survives reloads. */
export interface PersistedTab {
  path: string;
  pinned?: boolean;
  /** Caret position (1-based line, 1-based column). */
  cursorLine?: number;
  cursorColumn?: number;
  scrollTop?: number;
  /**
   * Unsaved buffer content (hot-exit). Only persisted while it fits the
   * workspace dirty-buffer budget; otherwise the tab reopens from disk.
   */
  dirtyContent?: string;
}

export interface WorkspaceState {
  activeProjectId: string | null;
  openTabs: string[];
  activePath: string | null;
  /** Workbench layout (optional so older persisted states stay valid). */
  sidebarVisible?: boolean;
  panelVisible?: boolean;
  panelTab?: 'problems' | 'output' | 'terminal';
  statusbarVisible?: boolean;
  /** Phase-2 workspace depth (all optional for backward compatibility). */
  expandedDirs?: string[];
  selectedPaths?: string[];
  tabs?: PersistedTab[];
  sidebarWidth?: number;
  panelHeight?: number;
}

export interface WorkspaceRepository {
  load(userId: string): Promise<WorkspaceState | null>;
  save(userId: string, state: WorkspaceState): Promise<void>;
}
