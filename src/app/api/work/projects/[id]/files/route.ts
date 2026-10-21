import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { newRequestId, resolveProject, workLog } from '@/lib/work/authz';
import { requireZen } from '@/lib/work/zen';
import { projectStorage, serverFileClient } from '@/lib/work/storage';
import { buildTree, executeTool } from '@/lib/work/tools';
import { toolErrorResponse } from '@/lib/work/http';
import { canAccessWorkBeta, WORK_BETA_FORBIDDEN } from '@/lib/beta/beta-access';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/work/projects/[id]/files?format=tree|list&dir=<dir>
 * Read-authorized project listing.
 */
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
  const url = new URL(req.url);
  const format = url.searchParams.get('format') === 'list' ? 'list' : 'tree';
  const dir = url.searchParams.get('dir') ?? '';
  const { data, error } = await supabase
    .from('work_files')
    .select('id, path, mime, size_bytes, updated_at')
    .eq('project_id', resolved.value.project.id)
    .order('path');
  if (error) return NextResponse.json({ error: 'Could not list files.' }, { status: 500 });
  const rows = (data ?? []) as { id: string; path: string; mime: string; size_bytes: number; updated_at: string }[];
  const visible = rows.filter((r) => (dir ? r.path === dir || r.path.startsWith(`${dir}/`) : true));
  if (format === 'tree') {
    return NextResponse.json({ tree: buildTree(visible.map((r) => r.path)) });
  }
  return NextResponse.json({ files: visible.filter((r) => r.mime !== 'inode/directory') });
}

/**
 * POST /api/work/projects/[id]/files — create file or folder.
 * Body: { op: 'create_file', path, content } | { op: 'create_folder', path }
 */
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
  const op = body.op === 'create_folder' ? 'create_folder' : 'create_file';
  const supabase = serverFileClient();
  let storage;
  try {
    storage = await projectStorage(resolved.value.project);
  } catch {
    workLog(requestId, 'files.storage.unavailable', { project: resolved.value.project.id });
    return NextResponse.json({ error: 'File storage is temporarily unavailable.', code: 'storage_unavailable' }, { status: 503 });
  }
  const outcome = await executeTool(supabase, storage, resolved.value.project, {
    name: op,
    args: { path: body.path, content: body.content },
  });
  if (!outcome.ok) {
    const status = /not found|traversal|invalid|required|too long|deeply|exists|blocked|limit|quota/i.test(outcome.error ?? '')
      ? 400
      : 500;
    return toolErrorResponse(outcome, status, 'file_error');
  }
  workLog(requestId, 'files.create', { project: resolved.value.project.id, op });
  return NextResponse.json(outcome.result, { status: 201 });
}
