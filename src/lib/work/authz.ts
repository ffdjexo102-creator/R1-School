// ─── Work Mode authorization — server-only ──────────────────────────────────
// Ownership is ALWAYS resolved from the authenticated server-side identity.
// Client-supplied owner_id / project_id / visibility / storage paths are
// never trusted: every operation re-resolves the project and checks access.

import { createServerSupabaseClient } from '@/lib/supabase/server';

export type WorkRole = 'owner' | 'editor' | 'viewer' | null;

export interface WorkProject {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  visibility: 'private' | 'public';
  // NOTE: storage_account_id was retired by migration
  // 20260909000003_work_supabase_storage.sql — never select or insert it:
  // PostgREST errors on unknown columns and resolveProject maps ANY error
  // to 404, which would lock owners out of their own projects.
  storage_provider: 'db' | 'drive' | 'r2';
  created_at: string;
  updated_at: string;
}

export function newRequestId(): string {
  try {
    return (
      (globalThis as unknown as { crypto?: { randomUUID?: () => string } }).crypto?.randomUUID?.() ??
      `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    );
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
}

/** Structured log line. NEVER pass keys, tokens, or file contents here. */
export function workLog(requestId: string, op: string, detail: Record<string, unknown>): void {
  const safe: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(detail)) {
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') safe[k] = v;
  }
  console.log(JSON.stringify({ at: new Date().toISOString(), req: requestId, scope: 'work', op, ...safe }));
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidId(id: unknown): id is string {
  return typeof id === 'string' && UUID_RE.test(id);
}

export interface ResolvedProject {
  project: WorkProject;
  role: Exclude<WorkRole, null>;
  userId: string;
}

/**
 * Resolve a project by id and authorize the caller.
 * @param need 'read' | 'write' — writes require owner or editor member.
 * @returns the project + role, or an error descriptor (no throw).
 */
export async function resolveProject(
  projectId: unknown,
  userId: string,
  need: 'read' | 'write'
): Promise<{ ok: true; value: ResolvedProject } | { ok: false; status: number; error: string; code: string }> {
  if (!isValidId(projectId)) {
    return { ok: false, status: 400, error: 'Invalid project id.', code: 'invalid_project' };
  }
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('work_projects')
    .select('id, owner_id, name, description, visibility, storage_provider, created_at, updated_at')
    .eq('id', projectId)
    .maybeSingle();
  if (error || !data) {
    return { ok: false, status: 404, error: 'Project not found.', code: 'not_found' };
  }
  const project = data as WorkProject;
  if (project.owner_id === userId) {
    return { ok: true, value: { project, role: 'owner', userId } };
  }
  const { data: member } = await supabase
    .from('work_members')
    .select('role')
    .eq('project_id', project.id)
    .eq('user_id', userId)
    .maybeSingle();
  const memberRole = (member as { role?: string } | null)?.role;
  if (need === 'write') {
    if (memberRole === 'editor') return { ok: true, value: { project, role: 'editor', userId } };
    return { ok: false, status: 403, error: 'Permission denied.', code: 'forbidden' };
  }
  if (memberRole === 'editor' || memberRole === 'viewer') {
    return { ok: true, value: { project, role: memberRole, userId } };
  }
  if (project.visibility === 'public') {
    return { ok: true, value: { project, role: 'viewer', userId } };
  }
  return { ok: false, status: 404, error: 'Project not found.', code: 'not_found' };
}
