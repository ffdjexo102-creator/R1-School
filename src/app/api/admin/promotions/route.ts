import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAdmin } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { validatePromotionInput, toPromotionRow } from '@/lib/promotions/validate';
import { isMissingSchemaCode } from '@/lib/promotions/service';
import type { Promotion, PromotionAnalyticsResponse } from '@/lib/promotions/types';

export const runtime = 'nodejs';

/**
 * Admin-only promotion management.
 *
 * Authorization is enforced HERE, server-side, via requireAdmin(). The
 * trusted role is resolved from `user_roles` in the database, never from the
 * request body, cookies, or frontend state. Hiding the Admin Panel tab is a
 * convenience, not a control.
 *
 * Reads and writes use the RLS-constrained cookie client, so `promotions`'s
 * `is_admin()` policies are genuinely exercised on every request — a
 * teacher or student calling this directly gets zero rows and denied writes
 * even if every UI affordance were removed.
 *
 *   GET  /api/admin/promotions   -> list + server-derived analytics
 *   POST /api/admin/promotions   -> create
 *
 * `redemption_count` is never writable from this endpoint: it is maintained
 * solely by the `redeem_promotion` SQL function.
 */

const RATE_LIMIT = 60;
const RATE_LIMIT_WINDOW_MS = 60_000;

export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const supabase = createServerSupabaseClient();

  // Analytics come from a SECURITY DEFINER function that re-checks
  // is_admin() and aggregates directly from promotion_redemptions, so the
  // figures cannot be fabricated by the client or drift from the records.
  const { data: analytics, error: analyticsError } = await supabase.rpc('admin_promotion_analytics');

  if (analyticsError) {
    const code = String((analyticsError as { code?: string }).code ?? '');
    if (isMissingSchemaCode(code)) {
      console.warn('[admin/promotions] promotion schema not deployed yet:', code);
      return NextResponse.json(
        {
          error: 'The promotion system has not been deployed on this database yet.',
          code: 'promotions_unavailable',
          promotions: [],
          totals: {
            promotionCount: 0,
            redemptionCount: 0,
            originalRevenueCents: 0,
            amountDiscountedCents: 0,
            discountedRevenueCents: 0,
          },
        },
        { status: 503 }
      );
    }
    if (code === '42501') {
      return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }
    console.error('[admin/promotions] analytics failed:', analyticsError);
    return NextResponse.json({ error: 'Failed to load promotion analytics.' }, { status: 500 });
  }

  const shape = (analytics ?? {}) as Partial<PromotionAnalyticsResponse>;
  return NextResponse.json({
    promotions: shape.promotions ?? [],
    totals: shape.totals ?? {
      promotionCount: 0,
      redemptionCount: 0,
      originalRevenueCents: 0,
      amountDiscountedCents: 0,
      discountedRevenueCents: 0,
    },
  });
}

export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'admin-promotions-write',
    limit: RATE_LIMIT,
    windowMs: RATE_LIMIT_WINDOW_MS,
    userId: guard.user?.id ?? null,
  });
  if (limited.response) return limited.response;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = validatePromotionInput(body);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: 'Validation failed.', details: parsed.errors },
      { status: 400 }
    );
  }

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('promotions')
    .insert(toPromotionRow(parsed.value, guard.user.id))
    .select('*')
    .single();

  if (error) {
    // 23505 = unique_violation, i.e. the code is already taken.
    if (error.code === '23505') {
      return NextResponse.json(
        { error: 'That promotion code is already in use.', details: [{ field: 'code', message: 'Already used.' }] },
        { status: 409 }
      );
    }
    // 42501 = RLS denial. Should be unreachable behind requireAdmin(), but a
    // defence-in-depth rejection is reported honestly rather than bypassed.
    if (error.code === '42501') {
      console.error('[admin/promotions] RLS denied admin insert:', error.message);
      return NextResponse.json({ error: 'You do not have permission to manage promotions.' }, { status: 403 });
    }
    console.error('[admin/promotions] create failed:', error.message);
    return NextResponse.json({ error: 'Failed to create promotion.' }, { status: 500 });
  }

  return NextResponse.json({ promotion: data as Promotion }, { status: 201 });
}
