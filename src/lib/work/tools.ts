// ─── Work Mode R1 tools — server-only ───────────────────────────────────────
// The agent may ONLY affect a project through these tools. Every tool is
// project-scoped, user-authorized (via resolveProject before dispatch), and
// path-validated. There is deliberately NO shell/file-system/HTTP tool.

import type { SupabaseClient } from '@supabase/supabase-js';
import { isValidId, type WorkProject } from '@/lib/work/authz';
import { MAX_FILE_BYTES, basename, isWithinDir, mimeForPath, validateWorkPath } from '@/lib/work/paths';
import type { R1ToolCall } from '@/lib/work/protocol';
import { QuotaExceededError, StorageUnavailableError, checkQuota, type StorageProvider } from '@/lib/work/storage';

export interface ToolOutcome {
  ok: boolean;
  result?: Record<string, unknown>;
  error?: string;
  code?: string;
}

interface FileRow {
  id: string;
  project_id: string;
  path: string;
  content: string;
  storage_backend: string;
  storage_key: string | null;
  mime: string;
  size_bytes: number;
  updated_at: string;
}

const DIR_MIME = 'inode/directory';

function newFileId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `00000000-0000-4000-8000-${Date.now().toString(16).padStart(12, '0')}`;
  }
}

async function listRows(supabase: SupabaseClient, projectId: string): Promise<FileRow[]> {
  const { data, error } = await supabase
    .from('work_files')
    .select('id, project_id, path, content, storage_backend, storage_key, mime, size_bytes, updated_at')
    .eq('project_id', projectId)
    .order('path');
  if (error) throw new Error('STORE_ERROR');
  return (data ?? []) as FileRow[];
}

function isDirRow(row: FileRow): boolean {
  return row.mime === DIR_MIME;
}

export function buildTree(paths: string[]): { name: string; path: string; type: 'dir' | 'file'; children?: unknown[] }[] {
  interface Node {
    name: string;
    path: string;
    type: 'dir' | 'file';
    children?: Node[];
  }
  const root: Node[] = [];
  const dirs = new Map<string, Node>();
  const sorted = [...paths].sort();
  for (const p of sorted) {
    if (p.endsWith('/')) {
      const name = p.slice(0, -1).split('/').pop() ?? p;
      if (!dirs.has(p.slice(0, -1))) {
        const node: Node = { name, path: p.slice(0, -1), type: 'dir', children: [] };
        dirs.set(p.slice(0, -1), node);
        attach(root, dirs, p.slice(0, -1), node);
      }
      continue;
    }
    const parts = p.split('/');
    let prefix = '';
    for (let i = 0; i < parts.length - 1; i++) {
      prefix = prefix ? `${prefix}/${parts[i]}` : parts[i];
      if (!dirs.has(prefix)) {
        const node: Node = { name: parts[i], path: prefix, type: 'dir', children: [] };
        dirs.set(prefix, node);
        attach(root, dirs, prefix, node);
      }
    }
    const fileNode: Node = { name: parts[parts.length - 1], path: p, type: 'file' };
    const parent = parts.length > 1 ? dirs.get(parts.slice(0, -1).join('/')) : undefined;
    if (parent?.children) parent.children.push(fileNode);
    else root.push(fileNode);
  }
  return root;
}

function attach(
  root: { name: string; path: string; type: 'dir' | 'file'; children?: unknown[] }[],
  dirs: Map<string, { name: string; path: string; type: 'dir' | 'file'; children?: { name: string; path: string; type: 'dir' | 'file'; children?: unknown[] }[] }>,
  prefix: string,
  node: { name: string; path: string; type: 'dir' | 'file'; children?: { name: string; path: string; type: 'dir' | 'file'; children?: unknown[] }[] }
): void {
  const parentPath = prefix.includes('/') ? prefix.slice(0, prefix.lastIndexOf('/')) : '';
  const parent = parentPath ? dirs.get(parentPath) : undefined;
  if (parent?.children) parent.children.push(node);
  else root.push(node);
}

function storageError(e: unknown): ToolOutcome {
  if (e instanceof QuotaExceededError) {
    return { ok: false, error: e.message, code: 'storage_quota_exceeded' };
  }
  if (e instanceof StorageUnavailableError) {
    return { ok: false, error: e.message, code: 'storage_unavailable' };
  }
  throw e;
}

export async function executeTool(
  supabase: SupabaseClient,
  storage: StorageProvider,
  project: WorkProject,
  call: R1ToolCall
): Promise<ToolOutcome> {
  const str = (v: unknown): string => (typeof v === 'string' ? v : '');
  try {
    switch (call.name) {
      case 'list_files': {
        const dir = str(call.args.dir).replace(/^\/+|\/+$/g, '');
        if (dir) {
          const v = validateWorkPath(dir);
          if (!v.ok) return { ok: false, error: v.error };
        }
        const rows = await listRows(supabase, project.id);
        return {
          ok: true,
          result: {
            files: rows
              .filter((r) => !isDirRow(r) && isWithinDir(r.path, dir))
              .map((r) => ({ path: r.path, size: r.size_bytes, updated: r.updated_at })),
          },
        };
      }
      case 'get_tree': {
        const rows = await listRows(supabase, project.id);
        return { ok: true, result: { tree: buildTree(rows.map((r) => r.path)) } };
      }
      case 'read_file': {
        const v = validateWorkPath(call.args.path);
        if (!v.ok) return { ok: false, error: v.error };
        const rows = await listRows(supabase, project.id);
        const row = rows.find((r) => r.path === v.path && !isDirRow(r));
        if (!row) return { ok: false, error: `File not found: ${v.path}` };
        let content: string;
        try {
          content = await storage.readContent(project, row);
        } catch (e) {
          return storageError(e);
        }
        return { ok: true, result: { path: row.path, content: content.slice(0, 60000), truncated: content.length > 60000 } };
      }
      case 'create_file': {
        const v = validateWorkPath(call.args.path);
        if (!v.ok) return { ok: false, error: v.error };
        const content = str(call.args.content);
        const byteLength = Buffer.byteLength(content, 'utf8');
        if (byteLength > MAX_FILE_BYTES && !/\.(png|jpe?g|gif|webp|ico)$/i.test(v.path)) {
          return { ok: false, error: 'File content exceeds the 256 KB text limit.' };
        }
        const rows = await listRows(supabase, project.id);
        if (rows.some((r) => r.path === v.path)) return { ok: false, error: `Path already exists: ${v.path}` };
        try {
          await checkQuota(supabase, project.id, byteLength);
        } catch (e) {
          if (e instanceof QuotaExceededError) {
            return { ok: false, error: 'Project storage quota exceeded.', code: 'storage_quota_exceeded' };
          }
          throw e;
        }
        // Pre-generate the stable file id: object keys are namespaced by it.
        const fileId = newFileId();
        const mime = mimeForPath(v.path);
        let stored: { backend: string; storageKey: string | null };
        try {
          stored = await storage.writeContent(project, { id: fileId, path: v.path }, content, { mime });
        } catch (e) {
          return storageError(e);
        }
        const { error } = await supabase.from('work_files').insert({
          id: fileId,
          project_id: project.id,
          path: v.path,
          content: stored.backend === 'inline' ? content : '',
          storage_backend: stored.backend,
          storage_key: stored.storageKey,
          mime,
          size_bytes: byteLength,
        });
        if (error) {
          await storage.deleteContent(project, { storage_backend: stored.backend, storage_key: stored.storageKey }).catch(() => null);
          return { ok: false, error: 'Could not create the file.' };
        }
        return { ok: true, result: { path: v.path } };
      }
      case 'update_file': {
        const v = validateWorkPath(call.args.path);
        if (!v.ok) return { ok: false, error: v.error };
        const content = str(call.args.content);
        const byteLength = Buffer.byteLength(content, 'utf8');
        const rows = await listRows(supabase, project.id);
        const row = rows.find((r) => r.path === v.path && !isDirRow(r));
        if (!row) return { ok: false, error: `File not found: ${v.path}` };
        try {
          await checkQuota(supabase, project.id, Math.max(0, byteLength - row.size_bytes));
        } catch (e) {
          if (e instanceof QuotaExceededError) {
            return { ok: false, error: 'Project storage quota exceeded.', code: 'storage_quota_exceeded' };
          }
          throw e;
        }
        let stored: { backend: string; storageKey: string | null };
        try {
          stored = await storage.writeContent(project, row, content, { mime: row.mime });
        } catch (e) {
          return storageError(e);
        }
        // If the backend flipped (inline↔object), drop the stale object.
        if (row.storage_backend === 'object' && stored.backend !== 'object') {
          await storage.deleteContent(project, row).catch(() => null);
        }
        const { error } = await supabase
          .from('work_files')
          .update({
            content: stored.backend === 'inline' ? content : '',
            storage_backend: stored.backend,
            storage_key: stored.storageKey,
            size_bytes: byteLength,
          })
          .eq('id', row.id);
        if (error) return { ok: false, error: 'Could not update the file.' };
        return { ok: true, result: { path: v.path } };
      }
      case 'delete_file': {
        const v = validateWorkPath(call.args.path);
        if (!v.ok) return { ok: false, error: v.error };
        const rows = await listRows(supabase, project.id);
        const row = rows.find((r) => r.path === v.path && !isDirRow(r));
        if (!row) return { ok: false, error: `File not found: ${v.path}` };
        await storage.deleteContent(project, row);
        const { error } = await supabase.from('work_files').delete().eq('id', row.id);
        if (error) return { ok: false, error: 'Could not delete the file.' };
        return { ok: true, result: { path: v.path } };
      }
      case 'rename_file':
      case 'move_file': {
        const from = validateWorkPath(call.args.from);
        const to = validateWorkPath(call.args.to);
        if (!from.ok) return { ok: false, error: from.error };
        if (!to.ok) return { ok: false, error: to.error };
        const rows = await listRows(supabase, project.id);
        const row = rows.find((r) => r.path === from.path && !isDirRow(r));
        if (!row) return { ok: false, error: `File not found: ${from.path}` };
        if (rows.some((r) => r.path === to.path)) return { ok: false, error: `Destination exists: ${to.path}` };
        // R2 keys are file-id namespaced, so a rename/move is metadata-only.
        const { error } = await supabase
          .from('work_files')
          .update({ path: to.path, mime: mimeForPath(to.path) })
          .eq('id', row.id);
        if (error) return { ok: false, error: 'Could not move the file.' };
        return { ok: true, result: { from: from.path, to: to.path } };
      }
      case 'create_folder': {
        const v = validateWorkPath(call.args.path);
        if (!v.ok) return { ok: false, error: v.error };
        const rows = await listRows(supabase, project.id);
        if (rows.some((r) => r.path === v.path || isWithinDir(r.path, v.path) || isWithinDir(v.path, r.path))) {
          return { ok: false, error: `Path is blocked: ${v.path}` };
        }
        const { error } = await supabase.from('work_files').insert({
          project_id: project.id,
          path: v.path,
          content: '',
          storage_backend: 'inline',
          storage_key: null,
          mime: DIR_MIME,
          size_bytes: 0,
        });
        if (error) return { ok: false, error: 'Could not create the folder.' };
        return { ok: true, result: { path: v.path } };
      }
      case 'list_todos': {
        const { data, error } = await supabase
          .from('work_todos')
          .select('id, title, status, position')
          .eq('project_id', project.id)
          .order('position');
        if (error) return { ok: false, error: 'Could not list TODOs.' };
        return { ok: true, result: { todos: data ?? [] } };
      }
      case 'create_todo': {
        const title = str(call.args.title).trim().slice(0, 300);
        if (!title) return { ok: false, error: 'TODO title is required.' };
        const { data: existing } = await supabase
          .from('work_todos')
          .select('position')
          .eq('project_id', project.id)
          .order('position', { ascending: false })
          .limit(1);
        const pos = ((existing as { position?: number }[] | null)?.[0]?.position ?? -1) + 1;
        const { data, error } = await supabase
          .from('work_todos')
          .insert({ project_id: project.id, title, status: 'open', position: pos })
          .select('id, title, status, position')
          .single();
        if (error) return { ok: false, error: 'Could not create the TODO.' };
        return { ok: true, result: { todo: data } };
      }
      case 'update_todo': {
        const id = str(call.args.id);
        if (!isValidId(id)) return { ok: false, error: 'Invalid TODO id.' };
        const patch: Record<string, unknown> = {};
        if (call.args.title !== undefined) {
          const title = str(call.args.title).trim().slice(0, 300);
          if (!title) return { ok: false, error: 'TODO title cannot be empty.' };
          patch.title = title;
        }
        if (call.args.status !== undefined) {
          if (!['open', 'doing', 'done'].includes(str(call.args.status))) {
            return { ok: false, error: 'Invalid TODO status.' };
          }
          patch.status = str(call.args.status);
        }
        if (call.args.position !== undefined) {
          const pos = Number(call.args.position);
          if (!Number.isInteger(pos) || pos < 0 || pos > 10000) return { ok: false, error: 'Invalid TODO position.' };
          patch.position = pos;
        }
        const { data, error } = await supabase
          .from('work_todos')
          .update(patch)
          .eq('id', id)
          .eq('project_id', project.id)
          .select('id, title, status, position')
          .maybeSingle();
        if (error || !data) return { ok: false, error: 'TODO not found.' };
        return { ok: true, result: { todo: data } };
      }
      case 'delete_todo': {
        const id = str(call.args.id);
        if (!isValidId(id)) return { ok: false, error: 'Invalid TODO id.' };
        const { error, count } = await supabase
          .from('work_todos')
          .delete({ count: 'exact' })
          .eq('id', id)
          .eq('project_id', project.id);
        if (error || !count) return { ok: false, error: 'TODO not found.' };
        return { ok: true, result: { id } };
      }
      case 'request_preview': {
        return { ok: true, result: { preview: true } };
      }
      default:
        return { ok: false, error: 'Unknown tool.' };
    }
  } catch (e) {
    if (e instanceof Error && e.message === 'STORE_ERROR') {
      return { ok: false, error: 'Storage error. Please try again.' };
    }
    return { ok: false, error: 'Tool execution failed.' };
  }
}

export function describeFileForPreview(row: { path: string }): boolean {
  return /\.(html?|css|js|mjs|svg|json)$/i.test(row.path) || !basename(row.path).includes('.');
}
