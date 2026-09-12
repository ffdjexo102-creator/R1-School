/**
 * Work Mode — client for the R1 Work APIs (/api/work/*) plus the shared
 * OpenCode engine endpoints (/api/faat/connect for the Zen key,
 * /api/faat/models for the dynamic catalog).
 */

import type { TreeNode, WorkFileMeta, WorkProject, WorkTodo, ZenModel } from '@/features/work/types';

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export interface ApiError {
  message: string;
  code?: string;
  status: number;
}

function toError(data: Record<string, unknown>, status: number, fallback: string): ApiError {
  return {
    message: String(data.error ?? fallback),
    code: typeof data.code === 'string' ? data.code : undefined,
    status,
  };
}

export async function listWorkProjects(): Promise<{ projects?: WorkProject[]; error?: ApiError }> {
  try {
    const res = await fetch('/api/work/projects');
    const data = await readJson(res);
    if (!res.ok) return { error: toError(data, res.status, 'Could not load projects.') };
    return { projects: (data.projects ?? []) as WorkProject[] };
  } catch {
    return { error: { message: 'Network error.', status: 0 } };
  }
}

export async function createWorkProject(input: {
  name: string;
  description?: string;
  visibility?: 'private' | 'public';
}): Promise<{ project?: WorkProject; error?: ApiError }> {
  try {
    const res = await fetch('/api/work/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await readJson(res);
    if (!res.ok) return { error: toError(data, res.status, 'Could not create the project.') };
    return { project: data.project as WorkProject };
  } catch {
    return { error: { message: 'Network error.', status: 0 } };
  }
}

export async function deleteWorkProject(id: string): Promise<{ error?: ApiError }> {
  try {
    const res = await fetch(`/api/work/projects/${id}`, { method: 'DELETE' });
    if (!res.ok) return { error: toError(await readJson(res), res.status, 'Could not delete the project.') };
    return {};
  } catch {
    return { error: { message: 'Network error.', status: 0 } };
  }
}

export async function updateWorkProject(
  id: string,
  patch: { name?: string; description?: string; visibility?: 'private' | 'public' }
): Promise<{ project?: WorkProject; error?: ApiError }> {
  try {
    const res = await fetch(`/api/work/projects/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await readJson(res);
    if (!res.ok) return { error: toError(data, res.status, 'Could not update the project.') };
    return { project: data.project as WorkProject };
  } catch {
    return { error: { message: 'Network error.', status: 0 } };
  }
}

export async function fetchTree(projectId: string): Promise<{ tree?: TreeNode[]; error?: ApiError }> {
  try {
    const res = await fetch(`/api/work/projects/${projectId}/files?format=tree`);
    const data = await readJson(res);
    if (!res.ok) return { error: toError(data, res.status, 'Could not load files.') };
    return { tree: (data.tree ?? []) as TreeNode[] };
  } catch {
    return { error: { message: 'Network error.', status: 0 } };
  }
}

export async function readWorkFile(
  projectId: string,
  path: string
): Promise<{ path?: string; content?: string; error?: ApiError }> {
  try {
    const res = await fetch(`/api/work/projects/${projectId}/files/${path.split('/').map(encodeURIComponent).join('/')}`);
    const data = await readJson(res);
    if (!res.ok) return { error: toError(data, res.status, 'Could not read the file.') };
    return { path: String(data.path ?? path), content: String(data.content ?? '') };
  } catch {
    return { error: { message: 'Network error.', status: 0 } };
  }
}

export async function createWorkFile(
  projectId: string,
  path: string,
  content: string
): Promise<{ error?: ApiError }> {
  try {
    const res = await fetch(`/api/work/projects/${projectId}/files`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'create_file', path, content }),
    });
    if (!res.ok) return { error: toError(await readJson(res), res.status, 'Could not create the file.') };
    return {};
  } catch {
    return { error: { message: 'Network error.', status: 0 } };
  }
}

export async function createWorkFolder(projectId: string, path: string): Promise<{ error?: ApiError }> {
  try {
    const res = await fetch(`/api/work/projects/${projectId}/files`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'create_folder', path }),
    });
    if (!res.ok) return { error: toError(await readJson(res), res.status, 'Could not create the folder.') };
    return {};
  } catch {
    return { error: { message: 'Network error.', status: 0 } };
  }
}

export async function updateWorkFile(
  projectId: string,
  path: string,
  content: string
): Promise<{ error?: ApiError }> {
  try {
    const res = await fetch(`/api/work/projects/${projectId}/files/${path.split('/').map(encodeURIComponent).join('/')}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content }),
    });
    if (!res.ok) return { error: toError(await readJson(res), res.status, 'Could not save the file.') };
    return {};
  } catch {
    return { error: { message: 'Network error.', status: 0 } };
  }
}

export async function deleteWorkFile(projectId: string, path: string): Promise<{ error?: ApiError }> {
  try {
    const res = await fetch(`/api/work/projects/${projectId}/files/${path.split('/').map(encodeURIComponent).join('/')}`, {
      method: 'DELETE',
    });
    if (!res.ok) return { error: toError(await readJson(res), res.status, 'Could not delete the file.') };
    return {};
  } catch {
    return { error: { message: 'Network error.', status: 0 } };
  }
}

export async function moveWorkFile(projectId: string, from: string, to: string): Promise<{ error?: ApiError }> {
  try {
    const res = await fetch(`/api/work/projects/${projectId}/files/${from.split('/').map(encodeURIComponent).join('/')}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to }),
    });
    if (!res.ok) return { error: toError(await readJson(res), res.status, 'Could not move the file.') };
    return {};
  } catch {
    return { error: { message: 'Network error.', status: 0 } };
  }
}

export async function listWorkFiles(projectId: string): Promise<{ files?: WorkFileMeta[]; error?: ApiError }> {
  try {
    const res = await fetch(`/api/work/projects/${projectId}/files?format=list`);
    const data = await readJson(res);
    if (!res.ok) return { error: toError(data, res.status, 'Could not load files.') };
    return { files: (data.files ?? []) as WorkFileMeta[] };
  } catch {
    return { error: { message: 'Network error.', status: 0 } };
  }
}

export async function listWorkTodos(projectId: string): Promise<{ todos?: WorkTodo[]; error?: ApiError }> {
  try {
    const res = await fetch(`/api/work/projects/${projectId}/todos`);
    const data = await readJson(res);
    if (!res.ok) return { error: toError(data, res.status, 'Could not load TODOs.') };
    return { todos: (data.todos ?? []) as WorkTodo[] };
  } catch {
    return { error: { message: 'Network error.', status: 0 } };
  }
}

export async function createWorkTodo(projectId: string, title: string): Promise<{ todo?: WorkTodo; error?: ApiError }> {
  try {
    const res = await fetch(`/api/work/projects/${projectId}/todos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    });
    const data = await readJson(res);
    if (!res.ok) return { error: toError(data, res.status, 'Could not create the TODO.') };
    return { todo: data.todo as WorkTodo };
  } catch {
    return { error: { message: 'Network error.', status: 0 } };
  }
}

export async function updateWorkTodo(
  projectId: string,
  id: string,
  patch: { title?: string; status?: WorkTodo['status']; position?: number }
): Promise<{ todo?: WorkTodo; error?: ApiError }> {
  try {
    const res = await fetch(`/api/work/projects/${projectId}/todos/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await readJson(res);
    if (!res.ok) return { error: toError(data, res.status, 'Could not update the TODO.') };
    return { todo: data.todo as WorkTodo };
  } catch {
    return { error: { message: 'Network error.', status: 0 } };
  }
}

export async function deleteWorkTodo(projectId: string, id: string): Promise<{ error?: ApiError }> {
  try {
    const res = await fetch(`/api/work/projects/${projectId}/todos/${id}`, { method: 'DELETE' });
    if (!res.ok) return { error: toError(await readJson(res), res.status, 'Could not delete the TODO.') };
    return {};
  } catch {
    return { error: { message: 'Network error.', status: 0 } };
  }
}

export interface AgentReply {
  reply: string;
  tools: { name: string; ok: boolean; summary: string }[];
  preview: boolean;
  sessionId: string;
  tree: TreeNode[];
  usage: { input: number; output: number; reasoning: number; cost: number };
  model?: string;
}

export async function sendWorkMessage(
  projectId: string,
  input: { message: string; sessionId?: string; model?: string | { providerID: string; modelID: string } }
): Promise<{ data?: AgentReply; error?: ApiError }> {
  try {
    const res = await fetch(`/api/work/projects/${projectId}/agent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await readJson(res);
    if (!res.ok) return { error: toError(data, res.status, 'The agent did not respond.') };
    return {
      data: {
        reply: String(data.reply ?? ''),
        tools: (data.tools ?? []) as AgentReply['tools'],
        preview: data.preview === true,
        sessionId: String(data.sessionId ?? ''),
        tree: (data.tree ?? []) as TreeNode[],
        usage: {
          input: Number((data.usage as Record<string, unknown> | undefined)?.input ?? 0) || 0,
          output: Number((data.usage as Record<string, unknown> | undefined)?.output ?? 0) || 0,
          reasoning: Number((data.usage as Record<string, unknown> | undefined)?.reasoning ?? 0) || 0,
          cost: Number((data.usage as Record<string, unknown> | undefined)?.cost ?? 0) || 0,
        },
        model: typeof data.model === 'string' ? data.model : undefined,
      },
    };
  } catch {
    return { error: { message: 'Network error.', status: 0 } };
  }
}

// ─── Shared OpenCode engine endpoints ────────────────────────────────────────

export async function checkZenConnection(): Promise<boolean> {
  try {
    const res = await fetch('/api/faat/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ check: true }),
    });
    if (!res.ok) return false;
    return ((await readJson(res)).connected as boolean) === true;
  } catch {
    return false;
  }
}

export async function connectZen(apiKey: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/faat/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey }),
    });
    const data = await readJson(res);
    if (!res.ok) return { ok: false, error: String(data.error ?? 'Could not connect.') };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error.' };
  }
}

function normalizeZenModel(item: unknown, index: number): ZenModel {
  if (typeof item === 'string') return { id: item, label: item };
  const m = (item ?? {}) as Record<string, unknown>;
  const providerID = typeof m.providerID === 'string' ? m.providerID : undefined;
  const modelID = typeof m.modelID === 'string' ? m.modelID : undefined;
  const name = typeof m.label === 'string' ? m.label : typeof m.name === 'string' ? m.name : undefined;
  const id = typeof m.id === 'string' && m.id ? m.id : providerID && modelID ? `${providerID}/${modelID}` : `model-${index}`;
  return { id, label: name ?? id, providerID, modelID };
}

/**
 * Work catalog: ONLY free OpenCode models, served by /api/work/models
 * (built server-side from live engine/registry data, 5-min refresh).
 */
export async function listZenModels(): Promise<{ models: ZenModel[]; error?: string }> {
  try {
    const res = await fetch('/api/work/models');
    const data = await readJson(res);
    if (!res.ok) return { models: [], error: String(data.error ?? 'Could not load models.') };
    const raw = Array.isArray(data.models) ? (data.models as unknown[]) : [];
    return { models: raw.map(normalizeZenModel) };
  } catch {
    return { models: [], error: 'Network error.' };
  }
}
