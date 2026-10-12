import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { requireZen } from '@/lib/work/zen';
import { WORK_MODEL_CATALOG } from '@/lib/work/catalog';
import { canAccessWorkBeta, WORK_BETA_FORBIDDEN } from '@/lib/beta/beta-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/work/models — R1 Work's controlled model catalog: EXACTLY the
 * approved OpenCode Zen Free models. Auth + Zen key required. Centralized
 * in lib/work/catalog.ts — no engine-config copying, no hardcoding
 * scattered through the UI.
 */
export async function GET() {
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  // Work Mode private Beta — admin-only (403 for students/teachers).
  if (!canAccessWorkBeta(auth.roles)) {
    return NextResponse.json({ error: WORK_BETA_FORBIDDEN.error, code: WORK_BETA_FORBIDDEN.code }, { status: 403 });
  }
  const zen = await requireZen();
  if (zen) return zen;

  return NextResponse.json({ models: WORK_MODEL_CATALOG, source: 'r1-controlled' });
}
