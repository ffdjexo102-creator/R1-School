import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * Global Free Launch Access on /api/plans/select.
 *
 * The contract under test: the endpoint grants a paid plan for free ONLY when
 * the server-side claim succeeds, and every other outcome falls through to the
 * pre-existing 402 payment_required path with nothing written. The client
 * cannot influence the outcome — it only ever sends a plan and a period.
 */

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  upsert: vi.fn(),
  claim: vi.fn(),
}));

vi.mock('@/lib/auth/origin', () => ({
  originGuard: vi.fn(() => null),
}));

vi.mock('@/lib/rate-limit', () => ({
  rateLimit: vi.fn(async () => ({})),
}));

vi.mock('@/lib/plans/launch', () => ({
  isLaunchTrialActive: vi.fn(() => false),
  getLaunchTrialInfo: vi.fn(() => ({ active: false, start: null, end: null, enabled: false })),
}));

vi.mock('@/lib/launch-access/service', () => ({
  claimLaunchAccess: mocks.claim,
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({ auth: { getUser: mocks.getUser } })),
  createServiceSupabaseClient: vi.fn(() => ({ from: () => ({ upsert: mocks.upsert }) })),
}));

import { LAUNCH_ACCESS_MESSAGE, FAILED_CLAIM, type LaunchClaimResult } from '@/lib/launch-access/types';

function post(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/plans/select', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function claim(over: Partial<LaunchClaimResult>): LaunchClaimResult {
  // FAILED_CLAIM supplies every required field; `over` only overrides some of
  // them, which is exactly the shape we want the service to report back.
  return { ...FAILED_CLAIM, ...over } as LaunchClaimResult;
}

beforeEach(() => {
  vi.resetModules();
  mocks.getUser.mockReset();
  mocks.upsert.mockReset();
  mocks.claim.mockReset();
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
  mocks.upsert.mockResolvedValue({ data: null, error: null });
  mocks.claim.mockResolvedValue(claim({ reason: 'disabled' }));
});

describe('POST /api/plans/select — Global Free Launch Access OFF', () => {
  for (const plan of ['MAX', 'X-MAX', 'ULTRA MAX']) {
    it(`still requires payment for ${plan} and writes nothing`, async () => {
      mocks.claim.mockResolvedValue(claim({ reason: 'disabled' }));
      const { POST } = await import('@/app/api/plans/select/route');

      const res = await POST(post({ plan, billingPeriod: 'monthly' }));

      expect(res.status).toBe(402);
      const body = await res.json();
      expect(body.code).toBe('payment_required');
      expect(body.checkout).toBe('/api/promotions/redeem');
      expect(mocks.upsert).not.toHaveBeenCalled();
    });
  }

  it('does not treat a client-supplied launch claim as authority', async () => {
    mocks.claim.mockResolvedValue(claim({ reason: 'disabled' }));
    const { POST } = await import('@/app/api/plans/select/route');

    const res = await POST(
      post({
        plan: 'MAX',
        billingPeriod: 'monthly',
        // Every field a client might send to fake free access. The schema
        // drops them all; the outcome above is decided by the server alone.
        launchAccess: true,
        active: true,
        status: 'active',
        requiresPayment: false,
        priceCents: 0,
        price: 0,
        source: 'global_launch_access',
        accessExpiresAt: '2099-01-01T00:00:00.000Z',
        grantedAt: '2020-01-01T00:00:00.000Z',
        free: true,
        paid: true,
      })
    );

    expect(res.status).toBe(402);
    expect(mocks.upsert).not.toHaveBeenCalled();
    // The claim only ever received identity + plan + period.
    expect(mocks.claim).toHaveBeenCalledTimes(1);
    expect(mocks.claim.mock.calls[0][0]).toEqual({
      userId: 'user-1',
      plan: 'MAX',
      billingPeriod: 'monthly',
    });
  });

  it('is unavailable-fail-closed when the claim service throws', async () => {
    mocks.claim.mockRejectedValue(new Error('migration not deployed'));
    const { POST } = await import('@/app/api/plans/select/route');

    const res = await POST(post({ plan: 'X-MAX', billingPeriod: 'monthly' }));

    expect(res.status).toBe(402);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});

describe('POST /api/plans/select — Global Free Launch Access ON', () => {
  it('activates an included plan for 0 with no payment step', async () => {
    mocks.claim.mockResolvedValue(
      claim({
        ok: true,
        reason: 'granted',
        plan: 'MAX',
        billingPeriod: 'monthly',
        source: 'global_launch_access',
        grantedAt: '2026-10-07T10:00:00.000Z',
        accessExpiresAt: '2026-10-28T10:00:00.000Z',
      })
    );
    const { POST } = await import('@/app/api/plans/select/route');

    const res = await POST(post({ plan: 'MAX', billingPeriod: 'monthly' }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.requiresPayment).toBe(false);
    expect(body.priceCents).toBe(0);
    expect(body.message).toBe(LAUNCH_ACCESS_MESSAGE);
    expect(body.launchAccess).toMatchObject({
      active: true,
      source: 'global_launch_access',
      accessExpiresAt: '2026-10-28T10:00:00.000Z',
      alreadyGranted: false,
    });
    // The claim RPC wrote the row — this route does not upsert on its own.
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('is idempotent for a repeat claim inside the same window', async () => {
    mocks.claim.mockResolvedValue(
      claim({
        ok: true,
        reason: 'already_granted',
        alreadyGranted: true,
        plan: 'ULTRA MAX',
        billingPeriod: 'yearly',
        source: 'global_launch_access',
        grantedAt: '2026-10-07T10:00:00.000Z',
        accessExpiresAt: '2026-10-28T10:00:00.000Z',
      })
    );
    const { POST } = await import('@/app/api/plans/select/route');

    const res = await POST(post({ plan: 'ULTRA MAX', billingPeriod: 'yearly' }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.launchAccess.alreadyGranted).toBe(true);
    expect(body.requiresPayment).toBe(false);
    // The original expiry is echoed back untouched.
    expect(body.launchAccess.accessExpiresAt).toBe('2026-10-28T10:00:00.000Z');
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('reports an existing paid entitlement as a conflict instead of overwriting it', async () => {
    mocks.claim.mockResolvedValue(claim({ reason: 'already_entitled', plan: 'X-MAX' }));
    const { POST } = await import('@/app/api/plans/select/route');

    const res = await POST(post({ plan: 'MAX', billingPeriod: 'monthly' }));

    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('already_entitled');
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  for (const [reason, label] of [
    ['plan_not_included', 'plan not in the launch window'],
    ['not_started', 'before the start time'],
    ['expired', 'after the end time'],
    ['disabled', 'switch turned off'],
    ['unavailable', 'schema not deployed'],
  ] as const) {
    it(`falls back to paid flow for ${label} (${reason})`, async () => {
      mocks.claim.mockResolvedValue(claim({ reason }));
      const { POST } = await import('@/app/api/plans/select/route');

      const res = await POST(post({ plan: 'X-MAX', billingPeriod: 'monthly' }));

      expect(res.status).toBe(402);
      expect((await res.json()).code).toBe('payment_required');
      expect(mocks.upsert).not.toHaveBeenCalled();
    });
  }
});

describe('POST /api/plans/select — untouched paths', () => {
  it('never asks the launch service about a downgrade to FREE', async () => {
    const { POST } = await import('@/app/api/plans/select/route');

    const res = await POST(post({ plan: 'FREE', billingPeriod: 'monthly' }));

    expect(res.status).toBe(200);
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.upsert).toHaveBeenCalledTimes(1);
  });

  it('still rejects an unknown plan with 400 before any launch call', async () => {
    const { POST } = await import('@/app/api/plans/select/route');

    const res = await POST(post({ plan: 'ULTRA', billingPeriod: 'monthly' }));

    expect(res.status).toBe(400);
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('still requires authentication', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const { POST } = await import('@/app/api/plans/select/route');

    const res = await POST(post({ plan: 'MAX', billingPeriod: 'monthly' }));

    expect(res.status).toBe(401);
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});
