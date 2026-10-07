import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { getUserEntitlement } from '@/lib/plans/entitlements';
import { getLaunchTrialInfo } from '@/lib/plans/launch';
import { getLaunchAccessState } from '@/lib/launch-access/service';
import { unavailableLaunchState } from '@/lib/launch-access/status';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const supabase = createServerSupabaseClient();
    let getUserResult = await supabase.auth.getUser();
    let gErr: any = (getUserResult as any).error;
    if (gErr && gErr.name === 'AuthRetryableFetchError' && gErr.status === 0) {
      console.warn('[plans/me] Supabase Auth unreachable — returning 503');
      return NextResponse.json({ error: 'Service temporarily unavailable — please retry' }, { status: 503 });
    }
    let user = getUserResult.data.user;
    // Fallback: accept Authorization: Bearer <jwt> for API clients / tests (cookies are primary)
    if (!user) {
      const auth = req.headers.get('authorization') || req.headers.get('Authorization');
      const token = auth?.startsWith('Bearer ') ? auth.slice(7) : null;
      if (token) {
        try {
          const { createClient } = await import('@supabase/supabase-js');
          const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://pdioqpxvgiotuhkvbchj.supabase.co';
          const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_Hx0b5j1N-F00qM9LdiLmIA_jWnSXuhj';
          const tmp = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
          const viaAuth = await tmp.auth.getUser(token);
          if (viaAuth.data.user) {
            user = viaAuth.data.user as any;
            getUserResult = viaAuth as any;
          }
        } catch {}
      }
    }
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const limited = await rateLimit({
      request: req,
      namespace: 'plans-me',
      limit: 30,
      windowMs: 60_000,
      userId: user.id,
    });
    if (limited.response) return limited.response;

    // Read via service_role scoped to the authenticated user's own row.
    // The cookie client carries no session for Bearer-token API callers, so its
    // RLS read would miss the row and fall back to FREE. user.id is already
    // verified above (cookie session or server-validated JWT), and the query is
    // constrained with .eq('user_id', user.id), so no cross-user access.
    const service = createServiceSupabaseClient();
    const entitlement = await getUserEntitlement(user.id, service);
    const launch = getLaunchTrialInfo();

    // Server-derived launch window for this request. Display only: it never
    // enters the checkout decision, which is re-made inside claim_launch_access.
    let launchAccess;
    try {
      launchAccess = await getLaunchAccessState();
    } catch {
      launchAccess = unavailableLaunchState();
    }

    return NextResponse.json({ entitlement, launch, launchAccess });
  } catch (err) {
    return NextResponse.json({ error: 'Failed to load entitlement' }, { status: 500 });
  }
}
