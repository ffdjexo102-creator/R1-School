import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAdmin } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { validatePromotionInput, type PromotionInput } from '@/lib/promotions/validate';
import type { Promotion } from '@/lib/promotions/types';

export const runtime = 'nodejs';

/**
 * Admin-only single-promotion operations.
 *
 *   GET    /api/admin/promotions/[id]  -> one promotion
 *   PATCH  /api/admin/promotions/[id]  -> partial edit (incl. activate/deactivate)
 *   DELETE /api/admin/promotions/[id]  -> delete
 *
 * `requireAdmin()` runs server-side on every method. The RLS policies on
 * `promotions` are the second gate, so a teacher cannot reach a row even by
 * calling this endpoint directly.
 *
 * PATCH deliberately merges over the current row before validating, so a
 * cross-field rule (expiry after start, plan subset, discount range) is
 * checked against the complete intended state. Only the keys the caller
 * actually sent are written back — editing a description cannot reset the
 * usage limit.
 */

const RATE_LIMIT = 60;
const RATE_LIMIT_WINDOW_MS = 60_000;

type RouteContext = { params: Promise<{ id: string }> };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function readId(context: RouteContext): Promise<string | null> {
  const { id } = await context.params;
  return typeof id === 'string' && UUID_PATTERN.test(id) ? id : null;
}

/**
 * Translate "which keys did the caller send?" into a column update, taking the
 * values from the validated result (never from the raw body, which has not
 * been range-checked or normalised).
 */
function buildUpdate(body: Record<string, unknown>, value: PromotionInput): Record<string, unknown> {
  const sent = (...keys: string[]): boolean =>
    keys.some((k) => Object.prototype.hasOwnProperty.call(body, k));
  const update: Record<string, unknown> = {};

  if (sent('name')) update.name = value.name;
  if (sent('code')) update.code = value.code;
  if (sent('description')) update.description = value.description;
  if (sent('discountType', 'discount_type')) update.discount_type = value.discountType;
  if (sent('discountValue', 'discount_value')) update.discount_value = value.discountValue;
  if (sent('eligiblePlans', 'eligible_plans')) update.eligible_plans = value.eligiblePlans;
  if (sent('maxRedemptions', 'max_redemptions')) update.max_redemptions = value.maxRedemptions;
  if (sent('perUserLimit', 'per_user_limit')) update.per_user_limit = value.perUserLimit;
  if (sent('startsAt', 'starts_at')) update.starts_at = value.startsAt;
  if (sent('endsAt', 'ends_at')) update.ends_at = value.endsAt;
  if (sent('isActive', 'is_active')) update.is_active = value.isActive;

  return update;
}

export async function GET(_req: NextRequest, context: RouteContext) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const id = await readId(context);
  if (!id) return NextResponse.json({ error: 'Invalid promotion id.' }, { status: 400 });

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.from('promotions').select('*').eq('id', id).maybeSingle();

  if (error) {
    console.error('[admin/promotions/:id] read failed:', error.message);
    return NextResponse.json({ error: 'Failed to load promotion.' }, { status: 500 });
  }
  // RLS already hides other admins' rows from non-admins, so a miss is a 404.
  if (!data) return NextResponse.json({ error: 'Promotion not found.' }, { status: 404 });

  return NextResponse.json({ promotion: data as Promotion });
}

export async function PATCH(req: NextRequest, context: RouteContext) {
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

  const id = await readId(context);
  if (!id) return NextResponse.json({ error: 'Invalid promotion id.' }, { status: 400 });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const supabase = createServerSupabaseClient();

  const { data: current, error: readError } = await supabase
    .from('promotions')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (readError) {
    console.error('[admin/promotions/:id] read-before-patch failed:', readError.message);
    return NextResponse.json({ error: 'Failed to load promotion.' }, { status: 500 });
  }
  if (!current) return NextResponse.json({ error: 'Promotion not found.' }, { status: 404 });

  // Merge the patch over the stored row, then run the ONE validator against
  // the complete intended state — so cross-field rules (expiry after start,
  // plan subset, discount range) are always checked together.
  const merged: Record<string, unknown> = {
    name: current.name,
    code: current.code,
    description: current.description,
    discount_type: current.discount_type,
    discount_value: current.discount_value,
    eligible_plans: current.eligible_plans,
    max_redemptions: current.max_redemptions,
    per_user_limit: current.per_user_limit,
    starts_at: current.starts_at,
    ends_at: current.ends_at,
    is_active: current.is_active,
    ...body,
  };

  const parsed = validatePromotionInput(merged);
  if (!parsed.ok) {
    return NextResponse.json({ error: 'Validation failed.', details: parsed.errors }, { status: 400 });
  }

  // Write back only the keys the caller actually supplied, so editing a
  // description cannot reset the usage limit. `redemption_count` is never
  // among them: it is not part of PromotionInput at all.
  const update = buildUpdate(body, parsed.value);
  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: 'No editable fields supplied.' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('promotions')
    .update(update)
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json(
        { error: 'That promotion code is already in use.', details: [{ field: 'code', message: 'Already used.' }] },
        { status: 409 }
      );
    }
    if (error.code === '42501') {
      console.error('[admin/promotions/:id] RLS denied admin update:', error.message);
      return NextResponse.json({ error: 'You do not have permission to manage promotions.' }, { status: 403 });
    }
    // 23514 = check_violation, e.g. raising max_redemptions below the number
    // already redeemed. Surfaced as a field error the admin can act on.
    if (error.code === '23514') {
      return NextResponse.json(
        {
          error: 'That change would violate a promotion rule.',
          details: [
            {
              field: 'maxRedemptions',
              message: 'Maximum redemptions cannot be lower than the number already redeemed.',
            },
          ],
        },
        { status: 422 }
      );
    }
    console.error('[admin/promotions/:id] update failed:', error.message);
    return NextResponse.json({ error: 'Failed to update promotion.' }, { status: 500 });
  }

  return NextResponse.json({ promotion: data as Promotion });
}

export async function DELETE(req: NextRequest, context: RouteContext) {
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

  const id = await readId(context);
  if (!id) return NextResponse.json({ error: 'Invalid promotion id.' }, { status: 400 });

  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from('promotions').delete().eq('id', id);

  if (error) {
    // 23503 = foreign_key_violation. promotion_redemptions references
    // promotions ON DELETE RESTRICT precisely so revenue history cannot be
    // silently destroyed; a used promotion must be deactivated, not deleted.
    if (error.code === '23503') {
      return NextResponse.json(
        {
          error: 'This promotion has redemptions and cannot be deleted. Deactivate it instead to preserve revenue history.',
          code: 'promotion_in_use',
        },
        { status: 409 }
      );
    }
    if (error.code === '42501') {
      console.error('[admin/promotions/:id] RLS denied admin delete:', error.message);
      return NextResponse.json({ error: 'You do not have permission to manage promotions.' }, { status: 403 });
    }
    console.error('[admin/promotions/:id] delete failed:', error.message);
    return NextResponse.json({ error: 'Failed to delete promotion.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
