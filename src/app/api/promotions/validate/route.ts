import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { PLAN_IDS } from '@/lib/plans/config';
import { evaluatePromotion } from '@/lib/promotions/service';
import { promotionErrorResponse } from '@/lib/promotions/http';
import { forwardToTrustedCloud, isDesktopCloudProxyActive } from '@/lib/desktop/cloud-proxy';

export const runtime = 'nodejs';

/**
 * POST /api/promotions/validate — checkout preview.
 *
 * Body: { code, plan, billingPeriod }
 *
 * Resolves the code and returns the SERVER-computed quote. Nothing is
 * consumed and no entitlement changes: this endpoint only answers "would this
 * work, and what would it cost?".
 *
 * The discount, the final amount and the `requiresPayment` verdict all come
 * from `promotion_assess` in PostgreSQL. The browser cannot influence any of
 * them, and a rejection reason is the server's verdict rather than anything
 * the client concluded about its own eligibility.
 */

const Schema = z.object({
  code: z.string().trim().min(1).max(64),
  plan: z.enum(PLAN_IDS as [string, ...string[]]),
  billingPeriod: z.enum(['monthly', '3months', 'yearly']).default('monthly'),
});

// Generous: the checkout calls this on every plan/billing change and on
// debounced code entry. It mutates nothing.
const RATE_LIMIT = 60;
const RATE_LIMIT_WINDOW_MS = 60_000;

export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const guard = await requireAuth();
  if (!guard.ok) return guard.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'promotions-validate',
    limit: RATE_LIMIT,
    windowMs: RATE_LIMIT_WINDOW_MS,
    userId: guard.user?.id ?? null,
  });
  if (limited.response) return limited.response;

  if (isDesktopCloudProxyActive()) {
    const proxied = await forwardToTrustedCloud(req, { requireAuthToken: true });
    if (proxied) return proxied;
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = Schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid promotion request.' }, { status: 400 });
  }

  try {
    const result = await evaluatePromotion({
      code: parsed.data.code,
      plan: parsed.data.plan,
      billingPeriod: parsed.data.billingPeriod,
      userId: guard.user.id,
    });

    // A rejected code is a normal outcome, not a transport error. Always
    // 200 so the checkout can render the reason instead of a generic failure.
    return NextResponse.json({
      ok: result.ok,
      reason: result.reason,
      quote: result.quote,
    });
  } catch (e) {
    return promotionErrorResponse(e, 'promotions/validate');
  }
}
