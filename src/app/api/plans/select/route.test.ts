import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * PART 9 / PART 10 regression guard for /api/plans/select.
 *
 * This endpoint used to write ANY plan — including the paid ones — with
 * status 'active' and no payment, so one POST handed out a paid subscription
 * permanently. The launch trial that was meant to justify it expired on
 * 2026-09-14. Paid acquisition now happens only through a settled payment or
 * through a promotion redemption, so this test pins that closed.
 */

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock('@/lib/auth/origin', () => ({
  originGuard: vi.fn(() => null),
}));

vi.mock('@/lib/rate-limit', () => ({
  rateLimit: vi.fn(async () => ({})),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({ auth: { getUser: mocks.getUser } })),
  createServiceSupabaseClient: vi.fn(() => ({ from: () => ({ upsert: mocks.upsert }) })),
}));

function post(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/plans/select', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const PAID_PLANS = ['MAX', 'X-MAX', 'ULTRA MAX'];

beforeEach(() => {
  vi.resetModules();
  mocks.getUser.mockReset();
  mocks.upsert.mockReset();
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
  mocks.upsert.mockResolvedValue({ data: null, error: null });
});

describe('POST /api/plans/select — paid plans cannot be self-granted', () => {
  for (const plan of PAID_PLANS) {
    it(`rejects ${plan} with 402 and writes nothing`, async () => {
      const { POST } = await import('@/app/api/plans/select/route');

      const res = await POST(post({ plan, billingPeriod: 'monthly' }));

      expect(res.status).toBe(402);
      const body = await res.json();
      expect(body.code).toBe('payment_required');
      // Nothing was persisted — the entitlement write is unreachable.
      expect(mocks.upsert).not.toHaveBeenCalled();
    });
  }

  it('points the caller at the promotion redemption route', async () => {
    const { POST } = await import('@/app/api/plans/select/route');
    const res = await POST(post({ plan: 'X-MAX', billingPeriod: 'monthly' }));
    expect((await res.json()).checkout).toBe('/api/promotions/redeem');
  });

  it('cannot be bypassed by claiming a promotion in the body', async () => {
    const { POST } = await import('@/app/api/plans/select/route');

    const res = await POST(
      post({
        plan: 'ULTRA MAX',
        billingPeriod: 'yearly',
        // None of these are honoured: the route grants nothing for a paid plan.
        code: 'ALPHACONNECT150',
        promotionCode: 'ALPHACONNECT150',
        discountValue: 100,
        finalAmountCents: 0,
        requiresPayment: false,
        paid: true,
      })
    );

    expect(res.status).toBe(402);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('still rejects an unknown plan with 400', async () => {
    const { POST } = await import('@/app/api/plans/select/route');
    const res = await POST(post({ plan: 'ULTRA', billingPeriod: 'monthly' }));
    expect(res.status).toBe(400);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});

describe('POST /api/plans/select — downgrading to Free still works', () => {
  it('permits FREE and persists it', async () => {
    const { POST } = await import('@/app/api/plans/select/route');

    const res = await POST(post({ plan: 'FREE', billingPeriod: 'monthly' }));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.plan).toBe('FREE');
    expect(mocks.upsert).toHaveBeenCalledTimes(1);
    expect(mocks.upsert.mock.calls[0][0]).toMatchObject({ user_id: 'user-1', plan: 'FREE' });
  });

  it('requires authentication', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const { POST } = await import('@/app/api/plans/select/route');

    const res = await POST(post({ plan: 'FREE', billingPeriod: 'monthly' }));

    expect(res.status).toBe(401);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});
