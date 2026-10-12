import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { buildR1Me, r1TablesAvailable } from '@/lib/r1/engine';
import { apiError } from '@/lib/api-error';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/r1/me — the learner's R1 snapshot (profile/placement/strategy/path).
 *
 * Response: 200 { configured: boolean, r1: R1Me | null }.
 * - `configured: false` when migration 20260814000001 has not been applied to
 *   this database yet — the feature is simply off, consumers render the app
 *   as-is (no 5xx for an optional feature).
 * - `configured: true` when the R1 tables exist and `r1` holds the snapshot.
 * Auth takes precedence: unauthenticated callers always get 401.
 */
export async function GET() {
  try {
    const supabase = createServerSupabaseClient();
    const result = await supabase.auth.getUser();
    const err: any = (result as any).error;
    if (err && err.name === 'AuthRetryableFetchError' && err.status === 0) {
      console.warn('[api/r1/me] Supabase Auth endpoint temporarily unreachable — returning 503');
      return NextResponse.json({ error: 'Service temporarily unavailable — please retry' }, { status: 503 });
    }
    const user = result.data.user;
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (!(await r1TablesAvailable())) {
      return NextResponse.json({ configured: false, r1: null });
    }

    const r1 = await buildR1Me(user.id);
    return NextResponse.json({ configured: true, r1 });
  } catch (err) {
    return apiError(err, 'Failed to load R1 state');
  }
}