import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { newRequestId, resolveProject, workLog } from '@/lib/work/authz';
import { requireZen } from '@/lib/work/zen';
import { projectStorage, serverFileClient } from '@/lib/work/storage';
import { executeTool } from '@/lib/work/tools';
import { canAccessWorkBeta, WORK_BETA_FORBIDDEN } from '@/lib/beta/beta-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ id: string; todoId: string }>;
}

/** PATCH /api/work/projects/[id]/todos/[todoId] — update title/status/position. */
export async function PATCH(req: NextRequest, props: Params) {
  const params = await props.params;
  const requestId = newRequestId();
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  // Work Mode private Beta — admin-only (403 for students/teachers).
  if (!canAccessWorkBeta(auth.roles)) {
    return NextResponse.json({ error: WORK_BETA_FORBIDDEN.error, code: WORK_BETA_FORBIDDEN.code }, { status: 403 });
  }
  const zen = await requireZen();
  if (zen) return zen;
  const limited = await rateLimit({ request: req, namespace: 'work-todos', limit: 120, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const resolved = await resolveProject(params.id, auth.user.id, 'write');
  if (!resolved.ok) return NextResponse.json({ error: resolved.error, code: resolved.code }, { status: resolved.status });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const supabase = serverFileClient();
  let storage;
  try {
    storage = await projectStorage(resolved.value.project);
  } catch {
    return NextResponse.json({ error: 'Storage is temporarily unavailable.', code: 'storage_unavailable' }, { status: 503 });
  }
  const outcome = await executeTool(supabase, storage, resolved.value.project, {
    name: 'update_todo',
    args: { id: params.todoId, title: body.title, status: body.status, position: body.position },
  });
  if (!outcome.ok) {
    const status = /not found/i.test(outcome.error ?? '') ? 404 : 400;
    return NextResponse.json({ error: outcome.error, code: 'todo_error' }, { status });
  }
  workLog(requestId, 'todos.update', { project: resolved.value.project.id });
  return NextResponse.json(outcome.result);
}

/** DELETE /api/work/projects/[id]/todos/[todoId] — remove. */
export async function DELETE(req: NextRequest, props: Params) {
  const params = await props.params;
  const requestId = newRequestId();
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  // Work Mode private Beta — admin-only (403 for students/teachers).
  if (!canAccessWorkBeta(auth.roles)) {
    return NextResponse.json({ error: WORK_BETA_FORBIDDEN.error, code: WORK_BETA_FORBIDDEN.code }, { status: 403 });
  }
  const zen = await requireZen();
  if (zen) return zen;
  const limited = await rateLimit({ request: req, namespace: 'work-todos', limit: 120, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const resolved = await resolveProject(params.id, auth.user.id, 'write');
  if (!resolved.ok) return NextResponse.json({ error: resolved.error, code: resolved.code }, { status: resolved.status });

  const supabase = serverFileClient();
  let storage;
  try {
    storage = await projectStorage(resolved.value.project);
  } catch {
    return NextResponse.json({ error: 'Storage is temporarily unavailable.', code: 'storage_unavailable' }, { status: 503 });
  }
  const outcome = await executeTool(supabase, storage, resolved.value.project, {
    name: 'delete_todo',
    args: { id: params.todoId },
  });
  if (!outcome.ok) {
    const status = /not found/i.test(outcome.error ?? '') ? 404 : 400;
    return NextResponse.json({ error: outcome.error, code: 'todo_error' }, { status });
  }
  workLog(requestId, 'todos.delete', { project: resolved.value.project.id });
  return NextResponse.json(outcome.result);
}
