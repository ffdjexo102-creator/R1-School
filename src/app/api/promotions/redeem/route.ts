import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { PLAN_IDS } from '@/lib/plans/config';
import {
  redeemPromotion,
  statusForReason,
  PromotionRaisedError,
} from '@/lib/promotions/service';
import { promotionRedeemErrorResponse } from '@/lib/promotions/http';
import { forwardToTrustedCloud, isDesktopCloudProxyActive } from '@/lib/desktop/cloud-proxy';
export const runtime = 'nodejs';

/**
 * POST /api/promotions/redeem — apply a promotion during checkout.
 *
 * Body: { code, plan, billingPeriod }
 *
 * Flow implemented here (PART 9):
 *   plan -> code -> server validation -> original price -> discount ->
 *   final price -> [payment only if final > 0] -> entitlement -> redemption
 *
 * Every step after "code" happens inside one PostgreSQL transaction
 * (`redeem_promotion`). The client sends a code and a plan — never a
 * discount, never a price, never a usage count.
 *
 * A 100% promotion produces final_amount_cents = 0, so `requiresPayment` is
 * false and this endpoint completes the purchase directly: no card is
 * collected, the entitlement is written, and the redemption is counted. That
 * decision is made by `promotion_assess` on the server; there is no client
 * path that can force it.
 */

const Schema = z.object({
  code: z.string().trim().min(1).max(64),
  plan: z.enum(PLAN_IDS as [string, ...string[]]),
  billingPeriod: z.enum(['monthly', '3months', 'yearly']).default('monthly'),
});

// Redeeming consumes a scarce resource, so it is rate-limited harder than
// validation. Still generous enough for a retry after a network blip.
const RATE_LIMIT = 10;
const RATE_LIMIT_WINDOW_MS = 60_000;

export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const guard = await requireAuth();
  if (!guard.ok) return guard.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'promotions-redeem',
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

  const { code, plan, billingPeriod } = parsed.data;

  try {
    const result = await redeemPromotion({
      code,
      plan,
      billingPeriod,
      userId: guard.user.id,
    });

    if (!result.ok) {
      const reason = result.reason ?? 'invalid_discount';
      const status = statusForReason(reason);
      // 402 is a deliberate, honest signal: the promotion is valid but the
      // server-determined final amount is non-zero and this deployment has no
      // payment provider wired in. Nothing was consumed and no entitlement
      // changed — the caller must settle payment first, then retry.
      return NextResponse.json(
        {
          ok: false,
          reason,
          quote: result.quote,
          requiresPayment: result.quote.requiresPayment,
        },
        { status }
      );
    }

    return NextResponse.json({
      ok: true,
      redemptionId: result.redemptionId,
      redeemedAt: result.redeemedAt,
      quote: result.quote,
      // Server-determined. False means the checkout must not collect a card.
      requiresPayment: false,
      entitlement: {
        plan,
        billingPeriod,
        status: 'active',
      },
    });
  } catch (e) {
    return redeemErrorResponse(e, 'promotions/redeem');
  }
}

function redeemErrorResponse(e: unknown, scope: string): NextResponse {
  if (e instanceof PromotionRaisedError) {
    // The SQL transaction aborted deliberately — a lost concurrency race or a
    // repeat attempt. The rollback guarantees nothing was consumed.
    const status = statusForReason(e.reason);
    console.warn(`[${scope}] transaction aborted:`, e.reason);
    return NextResponse.json({ ok: false, reason: e.reason }, { status });
  }

  // A missing migration or service key means the feature is unavailable, not
  // that the code was bad. Reuse the shared translator so both promotion
  // endpoints agree on the shape and the fail-closed status.
  return promotionRedeemErrorResponse(e, scope);
}
