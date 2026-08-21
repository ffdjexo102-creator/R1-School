/**
 * R1 Studio — shared domain types.
 *
 * R1 Studio is the local-first web IDE inside R1 University. Project source
 * lives in the browser (IndexedDB) on the user's device; the cloud is only
 * involved for AI inference, publishing metadata and account services.
 *
 * This module is pure (no imports) so it can be shared by client code,
 * server routes and tests alike.
 */

// ─── Projects ────────────────────────────────────────────────────────────────

export type ProjectType = 'web';

export interface ProjectMeta {
  /** Client-generated UUID (crypto.randomUUID). Never derived from user input. */
  id: string;
  name: string;
  type: ProjectType;
  description?: string;
  createdAt: number;
  updatedAt: number;
}

/** Canonical project manifest written into every project for portability. */
export interface ProjectManifest {
  name: string;
  version: 1;
  type: ProjectType;
}

// ─── Files & assets ──────────────────────────────────────────────────────────

/**
 * A text file inside a project. `path` is normalized: forward slashes, no
 * leading/trailing slash, no `.`/`..` segments (see lib/studio/path-safety).
 */
export interface StudioFile {
  projectId: string;
  path: string;
  content: string;
  createdAt: number;
  updatedAt: number;
}

/** File metadata without content — cheap tree/list operations. */
export interface StudioFileMeta {
  projectId: string;
  path: string;
  size: number;
  updatedAt: number;
}

/** Binary asset (images/fonts) stored alongside text files. */
export interface StudioAsset {
  projectId: string;
  path: string;
  bytes: ArrayBuffer;
  mimeType: string;
  createdAt: number;
  updatedAt: number;
}

export interface StudioAssetMeta {
  projectId: string;
  path: string;
  size: number;
  mimeType: string;
  updatedAt: number;
}

// ─── Tree ────────────────────────────────────────────────────────────────────

export interface TreeNode {
  type: 'dir' | 'file';
  /** Last segment of the path. */
  name: string;
  /** Full normalized path (directories have no trailing slash). */
  path: string;
  children?: TreeNode[];
}

// ─── Search ──────────────────────────────────────────────────────────────────

export interface SearchHit {
  path: string;
  line: number;
  text: string;
}

// ─── Result envelope ─────────────────────────────────────────────────────────

export type RepoResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string; code?: 'exists' | 'not-found' | 'invalid-path' | 'io' };

// ─── Preview console ─────────────────────────────────────────────────────────

export type ConsoleLevel = 'log' | 'info' | 'warn' | 'error' | 'exception';

export interface ConsoleEntry {
  id: number;
  level: ConsoleLevel;
  text: string;
  at: number;
}

// ─── Publishing ──────────────────────────────────────────────────────────────

export type DeploymentStatus = 'success' | 'failed';

export interface DeploymentRecord {
  id: string;
  projectId: string;
  projectName: string | null;
  site: string | null;
  url: string | null;
  status: DeploymentStatus;
  fileCount: number | null;
  totalBytes: number | null;
  error: string | null;
  createdAt: string;
}
