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
  params: Promise<{ id: string }>;
}

/** GET /api/work/projects/[id]/todos — read-authorized TODO list. */
export async function GET(_req: NextRequest, props: Params) {
  const params = await props.params;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  // Work Mode private Beta — admin-only (403 for students/teachers).
  if (!canAccessWorkBeta(auth.roles)) {
    return NextResponse.json({ error: WORK_BETA_FORBIDDEN.error, code: WORK_BETA_FORBIDDEN.code }, { status: 403 });
  }
  const zen = await requireZen();
  if (zen) return zen;
  const resolved = await resolveProject(params.id, auth.user.id, 'read');
  if (!resolved.ok) return NextResponse.json({ error: resolved.error, code: resolved.code }, { status: resolved.status });

  const supabase = serverFileClient();
  let storage;
  try {
    storage = await projectStorage(resolved.value.project);
  } catch {
    return NextResponse.json({ error: 'Storage is temporarily unavailable.', code: 'storage_unavailable' }, { status: 503 });
  }
  const outcome = await executeTool(supabase, storage, resolved.value.project, { name: 'list_todos', args: {} });
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: 500 });
  return NextResponse.json(outcome.result);
}

/** POST /api/work/projects/[id]/todos — create. Body: { title }. */
export async function POST(req: NextRequest, props: Params) {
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
    name: 'create_todo',
    args: { title: body.title },
  });
  if (!outcome.ok) return NextResponse.json({ error: outcome.error, code: 'todo_error' }, { status: 400 });
  workLog(requestId, 'todos.create', { project: resolved.value.project.id });
  return NextResponse.json(outcome.result, { status: 201 });
}
