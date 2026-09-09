import { NextRequest, NextResponse } from 'next/server';
import { PLANS, PLAN_IDS } from '@/lib/plans/config';
import { getLaunchTrialInfo } from '@/lib/plans/launch';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';

/**
 * GET /api/plans — public list of available plans + launch trial state
 * No auth required, but rate-limited and origin-guarded
 */
export async function GET(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const limited = await rateLimit({
      request: req,
      namespace: 'plans',
      limit: 60,
      windowMs: 60_000,
    });
    if (limited.response) return limited.response;

    const launch = getLaunchTrialInfo();
    const plans = PLAN_IDS.map((id) => PLANS[id]);
    return NextResponse.json({ plans, launch });
  } catch (err) {
    return NextResponse.json({ error: 'Failed to load plans' }, { status: 500 });
  }
}
