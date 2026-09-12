import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { requireZen } from '@/lib/work/zen';
import { WORK_MODEL_CATALOG } from '@/lib/work/catalog';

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
  const zen = await requireZen();
  if (zen) return zen;

  return NextResponse.json({ models: WORK_MODEL_CATALOG, source: 'r1-controlled' });
}
