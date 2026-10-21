import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { newRequestId, resolveProject, workLog } from '@/lib/work/authz';
import { requireZen } from '@/lib/work/zen';
import { canAccessWorkBeta, WORK_BETA_FORBIDDEN } from '@/lib/beta/beta-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ id: string }>;
}

/** GET /api/work/projects/[id] — read-authorized project detail. */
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
  return NextResponse.json({ project: resolved.value.project, role: resolved.value.role });
}

/** PATCH /api/work/projects/[id] — owner/editor updates (name/description/visibility). */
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
  const limited = await rateLimit({ request: req, namespace: 'work-projects', limit: 60, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const resolved = await resolveProject(params.id, auth.user.id, 'write');
  if (!resolved.ok) return NextResponse.json({ error: resolved.error, code: resolved.code }, { status: resolved.status });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const patch: Record<string, unknown> = {};
  if (body.name !== undefined) {
    const name = String(body.name).trim().slice(0, 120);
    if (!name) return NextResponse.json({ error: 'Project name cannot be empty.', code: 'invalid_name' }, { status: 400 });
    patch.name = name;
  }
  if (body.description !== undefined) patch.description = String(body.description).slice(0, 2000);
  if (body.visibility !== undefined) {
    if (body.visibility !== 'private' && body.visibility !== 'public') {
      return NextResponse.json({ error: 'Invalid visibility.', code: 'invalid_visibility' }, { status: 400 });
    }
    patch.visibility = body.visibility;
  }
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: 'Nothing to update.' }, { status: 400 });
  }
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('work_projects')
    .update(patch)
    .eq('id', resolved.value.project.id)
    .select('id, name, description, visibility, storage_provider, created_at, updated_at')
    .single();
  if (error || !data) {
    workLog(requestId, 'project.update.failed', { project: resolved.value.project.id });
    return NextResponse.json({ error: 'Could not update the project.' }, { status: 500 });
  }
  workLog(requestId, 'project.update', { project: resolved.value.project.id });
  return NextResponse.json({ project: data });
}

/** DELETE /api/work/projects/[id] — owner only. */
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
  const limited = await rateLimit({ request: req, namespace: 'work-projects', limit: 30, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const resolved = await resolveProject(params.id, auth.user.id, 'write');
  if (!resolved.ok) return NextResponse.json({ error: resolved.error, code: resolved.code }, { status: resolved.status });
  if (resolved.value.role !== 'owner') {
    return NextResponse.json({ error: 'Only the project owner can delete it.', code: 'forbidden' }, { status: 403 });
  }
  const supabase = createServerSupabaseClient();
  // D3: remove bucket objects BEFORE the DB delete (FK cascade drops rows).
  // Strict: storage failure aborts with 503 and keeps the project — never a
  // false success with orphaned objects. Missing objects tolerated (no-op).
  try {
    const { deleteProjectObjects } = await import('@/lib/work/storage');
    const { data: rows } = await supabase
      .from('work_files')
      .select('storage_key')
      .eq('project_id', resolved.value.project.id);
    await deleteProjectObjects(
      resolved.value.project,
      ((rows ?? []) as { storage_key?: string | null }[]).map((r) => r.storage_key)
    );
  } catch {
    workLog(requestId, 'project.delete.storage_failed', { project: resolved.value.project.id });
    return NextResponse.json(
      { error: 'Project storage cleanup failed. Nothing was deleted — please retry.', code: 'storage_cleanup_failed' },
      { status: 503 }
    );
  }
  const { error } = await supabase.from('work_projects').delete().eq('id', resolved.value.project.id);
  if (error) {
    workLog(requestId, 'project.delete.failed', { project: resolved.value.project.id });
    return NextResponse.json({ error: 'Could not delete the project.' }, { status: 500 });
  }
  workLog(requestId, 'project.delete', { project: resolved.value.project.id });
  return NextResponse.json({ ok: true });
}
