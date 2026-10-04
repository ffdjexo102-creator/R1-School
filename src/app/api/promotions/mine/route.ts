import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { isMissingSchemaCode } from '@/lib/promotions/service';
import type { Redemption } from '@/lib/promotions/types';

export const runtime = 'nodejs';

/**
 * GET /api/promotions/mine — the signed-in user's own redemption history.
 *
 * A student can see exactly what they redeemed, for how much, and when. The
 * RLS policy on `promotion_redemptions` is `user_id = auth.uid() OR
 * is_admin()`, so this cannot be widened into someone else's history by
 * passing an id.
 *
 * There is no DELETE or PATCH here on purpose: redemption records are
 * immutable, and the table grants clients no INSERT/UPDATE/DELETE at all.
 */
export async function GET() {
  const guard = await requireAuth();
  if (!guard.ok) return guard.response;

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('promotion_redemptions')
    .select(
      'id, promotion_id, plan, billing_period, discount_type, discount_value, original_amount_cents, discount_amount_cents, final_amount_cents, requires_payment, status, redeemed_at'
    )
    .eq('user_id', guard.user.id)
    .order('redeemed_at', { ascending: false })
    .limit(100);

  if (error) {
    // Migration not deployed yet: an empty history is the honest answer.
    if (isMissingSchemaCode(String((error as { code?: string }).code ?? ''))) {
      return NextResponse.json({ redemptions: [] }, { status: 200 });
    }
    console.error('[promotions/mine] read failed:', error.message);
    return NextResponse.json({ error: 'Failed to load your redemptions.' }, { status: 500 });
  }

  return NextResponse.json({ redemptions: (data ?? []) as Redemption[] });
}
