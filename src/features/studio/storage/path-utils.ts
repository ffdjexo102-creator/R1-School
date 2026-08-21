/**
 * R1 Studio — path/tree utilities built on top of the shared safety rules.
 *
 * Pure functions, unit-tested in path-utils.test.ts.
 */

import type { StudioFileMeta, TreeNode } from '@/features/studio/types';
import { basename, dirname, extOf, joinPath, validateProjectPath } from '@/lib/studio/path-safety';

export { basename, dirname, extOf, joinPath, validateProjectPath };

// ─── Language / MIME detection ───────────────────────────────────────────────

export type EditorLanguage =
  | 'html'
  | 'css'
  | 'javascript'
  | 'typescript'
  | 'json'
  | 'markdown'
  | 'text';

const EXT_LANGUAGE: Record<string, EditorLanguage> = {
  html: 'html',
  htm: 'html',
  css: 'css',
  js: 'javascript',
  mjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  json: 'json',
  md: 'markdown',
  markdown: 'markdown',
};

export function languageFromPath(path: string): EditorLanguage {
  return EXT_LANGUAGE[extOf(path)] ?? 'text';
}

const MIME_BY_EXT: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  txt: 'text/plain; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  xml: 'application/xml',
  webmanifest: 'application/manifest+json',
};

/** Conservative MIME map for preview serving (duplicated inside the SW). */
export function mimeFromPath(path: string): string {
  return MIME_BY_EXT[extOf(path)] ?? 'application/octet-stream';
}

// ─── Tree building ───────────────────────────────────────────────────────────

/**
 * Build a nested tree from flat project paths. Directories are synthesized,
 * sorted first (dirs before files, both alphabetically).
 */
export function buildTree(paths: string[]): TreeNode[] {
  const root: TreeNode = { type: 'dir', name: '', path: '', children: [] };

  for (const path of paths) {
    const check = validateProjectPath(path);
    if (!check.ok) continue;
    const segments = check.value.split('/');
    let node = root;
    segments.forEach((segment, i) => {
      const isLeaf = i === segments.length - 1;
      const childPath = segments.slice(0, i + 1).join('/');
      node.children ??= [];
      let child = node.children.find((c) => c.name === segment && c.type === (isLeaf ? 'file' : 'dir'));
      if (!child) {
        child = isLeaf
          ? { type: 'file', name: segment, path: childPath }
          : { type: 'dir', name: segment, path: childPath, children: [] };
        node.children.push(child);
      }
      node = child;
    });
  }

  return sortTree(root.children ?? []);
}

function sortTree(nodes: TreeNode[]): TreeNode[] {
  nodes.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  for (const node of nodes) {
    if (node.children) sortTree(node.children);
  }
  return nodes;
}

/** Flatten a tree back to file paths (depth-first, display order). */
export function flattenTree(nodes: TreeNode[]): string[] {
  const out: string[] = [];
  const walk = (list: TreeNode[]) => {
    for (const node of list) {
      if (node.type === 'file') out.push(node.path);
      if (node.children) walk(node.children);
    }
  };
  walk(nodes);
  return out;
}

// ─── Entry path resolution ───────────────────────────────────────────────────

/**
 * Choose the preview entry file for a project: index.html at root wins,
 * then any top-level *.html, then the first html anywhere.
 */
export function resolveEntryPath(paths: string[]): string | null {
  const htmlPaths = paths.filter((p) => extOf(p) === 'html');
  if (htmlPaths.length === 0) return null;
  if (htmlPaths.includes('index.html')) return 'index.html';
  const topLevel = htmlPaths
    .filter((p) => !p.includes('/'))
    .sort((a, b) => a.localeCompare(b));
  if (topLevel.length > 0) return topLevel[0];
  return htmlPaths.sort((a, b) => a.length - b.length || a.localeCompare(b))[0];
}

// ─── File references (context building) ──────────────────────────────────────

/**
 * Extract project-relative files referenced by an HTML/CSS/JS file via
 * href/src/url(...) attributes. Only same-project relative references are
 * returned; absolute URLs and data URIs are ignored.
 */
export function extractReferencedPaths(path: string, content: string): string[] {
  const refs = new Set<string>();
  const base = dirname(path);

  const attrPattern = /(?:src|href)\s*=\s*["']([^"']+)["']/gi;
  const cssUrlPattern = /url\(\s*["']?([^"')]+)["']?\s*\)/gi;

  const consider = (raw: string) => {
    const value = raw.trim();
    if (!value || /^(https?:|data:|blob:|#|\/\/|mailto:)/i.test(value)) return;
    const [pathPart] = value.split('#');
    if (!pathPart) return;
    const clean = pathPart.replace(/^\.\//, '');
    const joined = base ? `${base}/${clean}` : clean;
    const check = validateProjectPath(joined);
    if (check.ok) refs.add(check.value);
  };

  let match: RegExpExecArray | null;
  while ((match = attrPattern.exec(content))) consider(match[1]);
  while ((match = cssUrlPattern.exec(content))) consider(match[1]);
  return [...refs];
}

// ─── Formatting helpers ──────────────────────────────────────────────────────

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function totalSize(files: Array<Pick<StudioFileMeta, 'size'>>): number {
  return files.reduce((sum, f) => sum + f.size, 0);
}
