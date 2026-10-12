import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { newRequestId, workLog } from '@/lib/work/authz';
import { requireZen } from '@/lib/work/zen';
import { canAccessWorkBeta, WORK_BETA_FORBIDDEN } from '@/lib/beta/beta-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function cleanName(v: unknown): string {
  return String(v ?? '').trim().slice(0, 120);
}

/** GET /api/work/projects — own + member projects (newest first). Work-gated. */
export async function GET() {
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  // Work Mode private Beta — admin-only (403 for students/teachers).
  if (!canAccessWorkBeta(auth.roles)) {
    return NextResponse.json({ error: WORK_BETA_FORBIDDEN.error, code: WORK_BETA_FORBIDDEN.code }, { status: 403 });
  }
  const zen = await requireZen();
  if (zen) return zen;
  const supabase = createServerSupabaseClient();
  const { data: owned } = await supabase
    .from('work_projects')
    .select('id, name, description, visibility, storage_provider, created_at, updated_at')
    .eq('owner_id', auth.user.id)
    .order('updated_at', { ascending: false });
  const { data: memberships } = await supabase
    .from('work_members')
    .select('role, work_projects!inner(id, name, description, visibility, storage_provider, created_at, updated_at)')
    .eq('user_id', auth.user.id);
  const shared = (memberships ?? []).flatMap((m) => {
    const rec = m as unknown as { role?: string; work_projects?: Record<string, unknown> | Record<string, unknown>[] };
    const proj = Array.isArray(rec.work_projects) ? rec.work_projects[0] : rec.work_projects;
    return proj ? [{ ...proj, role: rec.role }] : [];
  });
  return NextResponse.json({ projects: [...(owned ?? []), ...shared] });
}

/** POST /api/work/projects — create a project owned by the caller. Work-gated. */
export async function POST(req: NextRequest) {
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

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const name = cleanName(body.name);
  if (!name) return NextResponse.json({ error: 'Project name is required.', code: 'invalid_name' }, { status: 400 });
  const description = String(body.description ?? '').slice(0, 2000);
  const visibility = body.visibility === 'public' ? 'public' : 'private';

  // Supabase is the sole backend: project creation needs no storage
  // configuration. Per-file placement (inline vs Storage object) is
  // decided at file-write time. NOTE: never insert storage_account_id —
  // the column was dropped by 20260909000003_work_supabase_storage.sql and
  // PostgREST rejects inserts naming unknown columns.
  const storageProvider = 'db';

  const supabase = createServerSupabaseClient();
  let data: Record<string, unknown> | null = null;
  let dbError: { message?: string; code?: unknown; details?: unknown; hint?: unknown } | null = null;
  try {
    const res = await supabase
      .from('work_projects')
      .insert({
        owner_id: auth.user.id,
        name,
        description,
        visibility,
        storage_provider: storageProvider,
      })
      .select('id, name, description, visibility, storage_provider, created_at, updated_at')
      .single();
    data = (res.data ?? null) as Record<string, unknown> | null;
    dbError = (res.error ?? null) as typeof dbError;
  } catch (e) {
    dbError = {
      message: e instanceof Error ? e.message : 'insert threw',
      code: (e as { code?: unknown })?.code,
    };
  }
  if (dbError || !data) {
    workLog(requestId, 'project.create.failed', {
      user: auth.user.id,
      visibility,
      storage: storageProvider,
      dbCode: dbError?.code ?? null,
      dbMessage: dbError?.message ?? null,
      dbDetails: dbError?.details ?? null,
      dbHint: dbError?.hint ?? null,
      empty: !data && !dbError ? true : undefined,
    });
    return NextResponse.json({ error: 'Could not create the project.' }, { status: 500 });
  }
  workLog(requestId, 'project.create', { user: auth.user.id, name, visibility, storage: storageProvider });
  return NextResponse.json({ project: data }, { status: 201 });
}
