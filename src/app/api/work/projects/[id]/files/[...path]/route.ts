import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { newRequestId, resolveProject, workLog } from '@/lib/work/authz';
import { requireZen } from '@/lib/work/zen';
import { projectStorage, serverFileClient } from '@/lib/work/storage';
import { executeTool } from '@/lib/work/tools';
import { toolErrorResponse } from '@/lib/work/http';
import { normalizeWorkPath } from '@/lib/work/paths';
import { canAccessWorkBeta, WORK_BETA_FORBIDDEN } from '@/lib/beta/beta-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ id: string; path: string[] }>;
}

function joinedPath(segments: string[]): string {
  return normalizeWorkPath((segments ?? []).join('/'));
}

/** GET /api/work/projects/[id]/files/[...path] — read file content. */
export async function GET(req: NextRequest, props: Params) {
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
    return NextResponse.json({ error: 'File storage is temporarily unavailable.', code: 'storage_unavailable' }, { status: 503 });
  }
  const outcome = await executeTool(supabase, storage, resolved.value.project, {
    name: 'read_file',
    args: { path: joinedPath(params.path) },
  });
  if (!outcome.ok) {
    const status = /not found/i.test(outcome.error ?? '') ? 404 : 400;
    return toolErrorResponse(outcome, status, 'file_error');
  }
  return NextResponse.json(outcome.result);
}

/** PUT — replace file content. Body: { content }. */
export async function PUT(req: NextRequest, props: Params) {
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
  const limited = await rateLimit({ request: req, namespace: 'work-files', limit: 120, windowMs: 60_000, userId: auth.user.id });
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
    return NextResponse.json({ error: 'File storage is temporarily unavailable.', code: 'storage_unavailable' }, { status: 503 });
  }
  const outcome = await executeTool(supabase, storage, resolved.value.project, {
    name: 'update_file',
    args: { path: joinedPath(params.path), content: body.content },
  });
  if (!outcome.ok) {
    const status = /not found/i.test(outcome.error ?? '') ? 404 : /limit|traversal|invalid|quota/i.test(outcome.error ?? '') ? 400 : 500;
    return toolErrorResponse(outcome, status, 'file_error');
  }
  workLog(requestId, 'files.update', { project: resolved.value.project.id });
  return NextResponse.json(outcome.result);
}

/** DELETE — remove a file. */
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
  const limited = await rateLimit({ request: req, namespace: 'work-files', limit: 120, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const resolved = await resolveProject(params.id, auth.user.id, 'write');
  if (!resolved.ok) return NextResponse.json({ error: resolved.error, code: resolved.code }, { status: resolved.status });

  const supabase = serverFileClient();
  let storage;
  try {
    storage = await projectStorage(resolved.value.project);
  } catch {
    return NextResponse.json({ error: 'File storage is temporarily unavailable.', code: 'storage_unavailable' }, { status: 503 });
  }
  const outcome = await executeTool(supabase, storage, resolved.value.project, {
    name: 'delete_file',
    args: { path: joinedPath(params.path) },
  });
  if (!outcome.ok) {
    const status = /not found/i.test(outcome.error ?? '') ? 404 : 400;
    return toolErrorResponse(outcome, status, 'file_error');
  }
  workLog(requestId, 'files.delete', { project: resolved.value.project.id });
  return NextResponse.json(outcome.result);
}

/** PATCH — rename/move. Body: { to }. */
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
  const limited = await rateLimit({ request: req, namespace: 'work-files', limit: 120, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const resolved = await resolveProject(params.id, auth.user.id, 'write');
  if (!resolved.ok) return NextResponse.json({ error: resolved.error, code: resolved.code }, { status: resolved.status });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  if (typeof body.to !== 'string' || !body.to.trim()) {
    return NextResponse.json({ error: 'Destination path is required.', code: 'invalid_path' }, { status: 400 });
  }
  const supabase = serverFileClient();
  let storage;
  try {
    storage = await projectStorage(resolved.value.project);
  } catch {
    return NextResponse.json({ error: 'File storage is temporarily unavailable.', code: 'storage_unavailable' }, { status: 503 });
  }
  const outcome = await executeTool(supabase, storage, resolved.value.project, {
    name: 'move_file',
    args: { from: joinedPath(params.path), to: body.to },
  });
  if (!outcome.ok) {
    const status = /not found/i.test(outcome.error ?? '') ? 404 : /exists|traversal|invalid/i.test(outcome.error ?? '') ? 400 : 500;
    return toolErrorResponse(outcome, status, 'file_error');
  }
  workLog(requestId, 'files.move', { project: resolved.value.project.id });
  return NextResponse.json(outcome.result);
}
