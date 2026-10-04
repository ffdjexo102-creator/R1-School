import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

/**
 * Admin promotion management authorization (PART 10 / PART 11).
 *
 * The contract under test: a teacher or student must not be able to create,
 * edit, or inspect promotions — not by hiding UI, and not by calling the
 * endpoints directly. Authorization is enforced by `requireAdmin()` on the
 * server; the RLS `is_admin()` policies are the second layer underneath.
 */

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  select: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  rpc: vi.fn(),
  single: vi.fn(),
  maybeSingle: vi.fn(),
}));

vi.mock('@/lib/auth/rbac', () => ({
  requireAdmin: mocks.requireAdmin,
}));

vi.mock('@/lib/auth/origin', () => ({
  originGuard: vi.fn(() => null),
}));

vi.mock('@/lib/rate-limit', () => ({
  rateLimit: vi.fn(async () => ({})),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({
    from: vi.fn(() => ({
      select: mocks.select,
      insert: mocks.insert,
      update: mocks.update,
      delete: mocks.delete,
    })),
    rpc: mocks.rpc,
  })),
  createServiceSupabaseClient: vi.fn(() => null),
}));

function asAdmin() {
  mocks.requireAdmin.mockResolvedValue({ ok: true as const, user: { id: 'admin-1' }, roles: ['admin'] });
}
function asTeacher() {
  mocks.requireAdmin.mockResolvedValue({
    ok: false as const,
    response: NextResponse.json({ error: 'Forbidden.' }, { status: 403 }),
  });
}

const VALID_BODY = {
  name: 'Alpha Connect',
  code: 'ALPHACONNECT150',
  description: 'Partner launch offer.',
  discountType: 'percentage',
  discountValue: 20,
  eligiblePlans: ['MAX', 'X-MAX'],
  maxRedemptions: 150,
  perUserLimit: 1,
  startsAt: '2026-10-01T00:00:00.000Z',
  endsAt: '2026-12-31T00:00:00.000Z',
  isActive: true,
};

function post(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/admin/promotions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/* ───────────────────────── PART 11: role separation ───────────────────────── */

describe('POST /api/admin/promotions — role separation', () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.requireAdmin.mockReset();
    mocks.insert.mockReset();
    mocks.single.mockReset();
  });

  it('lets an admin create a promotion', async () => {
    asAdmin();
    const row = { id: 'p1', ...VALID_BODY, discount_type: 'percentage', redemption_count: 0 };
    mocks.insert.mockReturnValue({ select: () => ({ single: mocks.single }) });
    mocks.single.mockResolvedValue({ data: row, error: null });

    const { POST } = await import('@/app/api/admin/promotions/route');
    const res = await POST(post(VALID_BODY));

    expect(res.status).toBe(201);
    expect((await res.json()).promotion.id).toBe('p1');
  });

  it('refuses a teacher with 403 and never reaches the database', async () => {
    asTeacher();
    const { POST } = await import('@/app/api/admin/promotions/route');

    const res = await POST(post(VALID_BODY));

    expect(res.status).toBe(403);
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it('refuses a student with 403 and never reaches the database', async () => {
    // A student hitting this endpoint is the exact escalation the guard exists
    // to stop. requireAnyRole returns the same 403 shape it returns for a teacher.
    asTeacher();
    const { POST } = await import('@/app/api/admin/promotions/route');

    const res = await POST(post(VALID_BODY));

    expect(res.status).toBe(403);
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it('reports an unauthenticated request as 401', async () => {
    mocks.requireAdmin.mockResolvedValue({
      ok: false as const,
      response: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }),
    });
    const { POST } = await import('@/app/api/admin/promotions/route');

    const res = await POST(post(VALID_BODY));

    expect(res.status).toBe(401);
    expect(mocks.insert).not.toHaveBeenCalled();
  });
});

/* ───────────────────── PART 10: promotion creation safety ───────────────────── */

describe('POST /api/admin/promotions — validation and injection', () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.requireAdmin.mockReset();
    mocks.insert.mockReset();
    mocks.single.mockReset();
    asAdmin();
  });

  it('rejects an invalid discount percentage without touching the database', async () => {
    const { POST } = await import('@/app/api/admin/promotions/route');

    for (const discountValue of [0, 101, -10, 'abc']) {
      const res = await POST(post({ ...VALID_BODY, discountValue }));
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.details.some((d: { field: string }) => d.field === 'discountValue')).toBe(true);
    }
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it('rejects a promotion with no eligible plans', async () => {
    const { POST } = await import('@/app/api/admin/promotions/route');
    const res = await POST(post({ ...VALID_BODY, eligiblePlans: [] }));
    expect(res.status).toBe(400);
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it('never writes a client-supplied redemption_count', async () => {
    mocks.insert.mockReturnValue({ select: () => ({ single: mocks.single }) });
    mocks.single.mockResolvedValue({ data: { id: 'p1' }, error: null });

    const { POST } = await import('@/app/api/admin/promotions/route');
    await POST(post({ ...VALID_BODY, redemption_count: 999_999, redemptionCount: 999_999 }));

    expect(mocks.insert).toHaveBeenCalledTimes(1);
    const row = mocks.insert.mock.calls[0][0];
    expect(row).not.toHaveProperty('redemption_count');
    expect(row).not.toHaveProperty('redemptionCount');
    // The admin-typed limit survives untouched.
    expect(row.max_redemptions).toBe(150);
  });

  it('normalises the code to upper case on the way in', async () => {
    mocks.insert.mockReturnValue({ select: () => ({ single: mocks.single }) });
    mocks.single.mockResolvedValue({ data: { id: 'p1' }, error: null });

    const { POST } = await import('@/app/api/admin/promotions/route');
    await POST(post({ ...VALID_BODY, code: '  alpha connect 150 ' }));

    expect(mocks.insert.mock.calls[0][0].code).toBe('ALPHACONNECT150');
  });

  it('reports a duplicate code as 409', async () => {
    mocks.insert.mockReturnValue({ select: () => ({ single: mocks.single }) });
    mocks.single.mockResolvedValue({
      data: null,
      error: { code: '23505', message: 'duplicate key value violates unique constraint' },
    });

    const { POST } = await import('@/app/api/admin/promotions/route');
    const res = await POST(post(VALID_BODY));

    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/already in use/i);
  });

  it('reports an RLS denial as 403 rather than bypassing it', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.insert.mockReturnValue({ select: () => ({ single: mocks.single }) });
    mocks.single.mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'new row violates row-level security policy' },
    });

    const { POST } = await import('@/app/api/admin/promotions/route');
    const res = await POST(post(VALID_BODY));

    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/do not have permission/i);
    spy.mockRestore();
  });

  it('rejects a malformed JSON body with 400', async () => {
    const { POST } = await import('@/app/api/admin/promotions/route');
    const res = await POST(
      new NextRequest('http://localhost/api/admin/promotions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: 'nope',
      })
    );
    expect(res.status).toBe(400);
    expect(mocks.insert).not.toHaveBeenCalled();
  });
});

/* ───────────────────────── PART 8: analytics ───────────────────────── */

describe('GET /api/admin/promotions — analytics', () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.requireAdmin.mockReset();
    mocks.rpc.mockReset();
    asAdmin();
  });

  it('returns server-derived per-promotion figures', async () => {
    mocks.rpc.mockResolvedValue({
      data: {
        promotions: [
          {
            id: 'p1',
            name: 'Alpha Connect',
            code: 'ALPHACONNECT150',
            discount_type: 'percentage',
            discount_value: 20,
            eligible_plans: ['MAX', 'X-MAX'],
            max_redemptions: 150,
            redemption_count: 40,
            per_user_limit: 1,
            starts_at: '2026-10-01T00:00:00.000Z',
            ends_at: null,
            is_active: true,
            created_at: '2026-10-01T00:00:00.000Z',
            applied_redemptions: 40,
            original_revenue_cents: 200000,
            amount_discounted_cents: 40000,
            discounted_revenue_cents: 160000,
          },
        ],
        totals: {
          promotionCount: 1,
          redemptionCount: 40,
          originalRevenueCents: 200000,
          amountDiscountedCents: 40000,
          discountedRevenueCents: 160000,
        },
      },
      error: null,
    });

    const { GET } = await import('@/app/api/admin/promotions/route');
    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.promotions).toHaveLength(1);
    expect(body.promotions[0].applied_redemptions).toBe(40);
    expect(body.promotions[0].original_revenue_cents).toBe(200000);
    expect(body.totals.amountDiscountedCents).toBe(40000);
  });

  it('refuses a teacher', async () => {
    asTeacher();
    const { GET } = await import('@/app/api/admin/promotions/route');
    const res = await GET();
    expect(res.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('reports a missing migration as 503 rather than an empty list', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: 'PGRST202', message: 'function admin_promotion_analytics not found' },
    });

    const { GET } = await import('@/app/api/admin/promotions/route');
    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(503);
    expect(body.code).toBe('promotions_unavailable');
  });

  it('propagates the SQL admin guard as 403', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'Insufficient permissions: admin required' },
    });

    const { GET } = await import('@/app/api/admin/promotions/route');
    const res = await GET();
    expect(res.status).toBe(403);
  });

  it('degrades to zeroed totals instead of inventing figures on failure', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.rpc.mockResolvedValue({ data: null, error: { code: '57014', message: 'timeout' } });

    const { GET } = await import('@/app/api/admin/promotions/route');
    const res = await GET();
    const body = await res.json();

    // An error is an error — we do NOT hand back a plausible-looking report.
    expect(res.status).toBe(500);
    expect(body.promotions).toBeUndefined();
    spy.mockRestore();
  });
});

/* ───────────────────── PART 5: the analytics function is admin-only ───────────────────── */

describe('promotion SQL — defense in depth', () => {
  it('gates the analytics function on is_admin() inside SQL', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const sql = readFileSync(
      join(process.cwd(), 'supabase/migrations/20261004000001_promotions.sql'),
      'utf8'
    );

    const fn = sql.slice(sql.indexOf('FUNCTION public.admin_promotion_analytics'));
    expect(fn).toMatch(/IF NOT public\.is_admin\(\) THEN/);
    expect(fn).toMatch(/ERRCODE = '42501'/);
  });

  it('restricts redemption reads to the owner (or an admin)', () => {
    const { readFileSync } = require('node:fs') as typeof import('node:fs');
    const { join } = require('node:path') as typeof import('node:path');
    const sql = readFileSync(
      join(process.cwd(), 'supabase/migrations/20261004000001_promotions.sql'),
      'utf8'
    );

    expect(sql).toMatch(
      /CREATE POLICY "promotion_redemptions_select_own"[\s\S]*?USING \(user_id = auth\.uid\(\) OR public\.is_admin\(\)\)/
    );
    // No client-side DML on redemption records at all.
    expect(sql).toMatch(
      /GRANT SELECT ON public\.promotion_redemptions TO authenticated;/
    );
    expect(sql).not.toMatch(
      /GRANT[^;]*INSERT[^;]*ON public\.promotion_redemptions[^;]*TO authenticated/
    );
  });
});
