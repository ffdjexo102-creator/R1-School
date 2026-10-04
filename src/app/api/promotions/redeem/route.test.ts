import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Promotion redemption — the security-critical path.
 *
 * These tests exercise the real route and the real service layer (RPC
 * argument mapping, reason normalisation, error translation) against a
 * mocked Supabase service client. Nothing here touches production data.
 */

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  requireAuth: vi.fn(),
}));

vi.mock('@/lib/auth/rbac', () => ({
  requireAuth: mocks.requireAuth,
}));

vi.mock('@/lib/auth/origin', () => ({
  originGuard: vi.fn(() => null),
}));

vi.mock('@/lib/rate-limit', () => ({
  rateLimit: vi.fn(async () => ({})),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({ from: () => ({}) })),
  createServiceSupabaseClient: vi.fn(() => ({ rpc: mocks.rpc })),
}));

const ORIGINAL_ENV = process.env.SUPABASE_SERVICE_ROLE_KEY;

function signedIn(id = 'user-1') {
  mocks.requireAuth.mockResolvedValue({ ok: true as const, user: { id }, roles: ['student'] });
}
function signedOut() {
  mocks.requireAuth.mockResolvedValue({
    ok: false as const,
    response: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }),
  });
}

function post(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/promotions/redeem', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/** A fully-discounted (100%) promotion quote. */
function quote100(overrides: Record<string, unknown> = {}) {
  return {
    ok: true,
    reason: null,
    promotionId: 'promo-1',
    promotionName: 'Alpha Connect',
    discountType: 'percentage',
    discountValue: 100,
    originalAmountCents: 5000,
    discountAmountCents: 5000,
    finalAmountCents: 0,
    requiresPayment: false,
    redemptionCount: 1,
    maxRedemptions: 150,
    userRedemptionCount: 1,
    perUserLimit: 1,
    redemptionId: 'redemption-1',
    redeemedAt: '2026-10-04T12:00:00.000Z',
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetModules();
  // The service refuses to run without the service key — proving the
  // fail-closed path rather than silently falling back to an anon client.
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  mocks.rpc.mockReset();
  signedIn();
});

afterEach(() => {
  if (ORIGINAL_ENV === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = ORIGINAL_ENV;
});

/* ───────────────────────── PART 14: valid ───────────────────────── */

describe('POST /api/promotions/redeem — valid', () => {
  it('redeems an active promotion on an eligible plan', async () => {
    mocks.rpc.mockResolvedValue({ data: quote100(), error: null });
    const { POST } = await import('@/app/api/promotions/redeem/route');

    const res = await POST(post({ code: 'ALPHACONNECT150', plan: 'MAX', billingPeriod: 'monthly' }));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.redemptionId).toBe('redemption-1');
    expect(body.entitlement).toEqual({ plan: 'MAX', billingPeriod: 'monthly', status: 'active' });
  });

  it('sends the server-side base price, never a client-supplied amount', async () => {
    mocks.rpc.mockResolvedValue({ data: quote100(), error: null });
    const { POST } = await import('@/app/api/promotions/redeem/route');

    // The client tries to dictate the price by smuggling extra fields in.
    await POST(
      post({
        code: 'ALPHACONNECT150',
        plan: 'X-MAX',
        billingPeriod: 'yearly',
        discountValue: 100,
        finalAmountCents: 0,
        originalAmountCents: 1,
        priceCents: 1,
      })
    );

    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    const [fn, args] = mocks.rpc.mock.calls[0];
    expect(fn).toBe('redeem_promotion');
    // 57000 cents = X-MAX yearly, straight from src/lib/plans/config.ts.
    expect(args.p_original_amount_cents).toBe(57000);
    expect(args).not.toHaveProperty('p_discount_value');
    expect(args).not.toHaveProperty('p_final_amount_cents');
  });

  it('normalises the code before it reaches the database', async () => {
    mocks.rpc.mockResolvedValue({ data: quote100(), error: null });
    const { POST } = await import('@/app/api/promotions/redeem/route');

    await POST(post({ code: '  alphaconnect150 ', plan: 'MAX', billingPeriod: 'monthly' }));

    // The SQL also upper-cases; this just avoids a needless mismatch.
    expect(mocks.rpc.mock.calls[0][1].p_code).toBe('alphaconnect150');
  });
});

/* ──────────────────── PART 3 + 14: 100% promotion ──────────────────── */

describe('POST /api/promotions/redeem — 100% promotion', () => {
  it('completes with a zero final amount and no payment collection', async () => {
    mocks.rpc.mockResolvedValue({ data: quote100(), error: null });
    const { POST } = await import('@/app/api/promotions/redeem/route');

    const res = await POST(post({ code: 'FREEBEE', plan: 'MAX', billingPeriod: 'monthly' }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.quote.finalAmountCents).toBe(0);
    // Server-determined. The client cannot flip this to false.
    expect(body.requiresPayment).toBe(false);
    // Entitlement is granted in the same transaction as the redemption.
    expect(body.entitlement.plan).toBe('MAX');
    expect(body.entitlement.status).toBe('active');
    // The redemption is counted.
    expect(body.quote.redemptionCount).toBe(1);
    expect(body.redemptionId).toBeTruthy();
  });

  it('reports requiresPayment: false on a zero-quote response', async () => {
    mocks.rpc.mockResolvedValue({
      data: quote100({ finalAmountCents: 0, discountAmountCents: 5000, requiresPayment: false }),
      error: null,
    });
    const { POST } = await import('@/app/api/promotions/redeem/route');
    const res = await POST(post({ code: 'FREEBEE', plan: 'MAX' }));
    expect((await res.json()).requiresPayment).toBe(false);
  });

  it('refuses to redeem when the server still requires payment', async () => {
    // A partial discount leaves a balance. No provider is wired in, so the
    // endpoint must decline rather than hand out an unpaid entitlement.
    mocks.rpc.mockResolvedValue({
      data: {
        ok: false,
        reason: 'payment_required',
        promotionId: 'promo-1',
        promotionName: 'Alpha Connect',
        discountType: 'percentage',
        discountValue: 20,
        originalAmountCents: 5000,
        discountAmountCents: 1000,
        finalAmountCents: 4000,
        requiresPayment: true,
        redemptionCount: 0,
        maxRedemptions: 150,
        userRedemptionCount: 0,
        perUserLimit: 1,
      },
      error: null,
    });
    const { POST } = await import('@/app/api/promotions/redeem/route');

    const res = await POST(post({ code: 'ALPHACONNECT150', plan: 'MAX' }));
    const body = await res.json();

    expect(res.status).toBe(402);
    expect(body.ok).toBe(false);
    expect(body.reason).toBe('payment_required');
    expect(body.requiresPayment).toBe(true);
    expect(body.entitlement).toBeUndefined();
  });
});

/* ──────────────────── PART 14: invalid codes ──────────────────── */

describe('POST /api/promotions/redeem — invalid', () => {
  const cases: Array<[string, string, number]> = [
    ['nonexistent code', 'not_found', 404],
    ['disabled code', 'inactive', 403],
    ['future code', 'not_started', 403],
    ['expired code', 'expired', 403],
    ['ineligible plan', 'plan_not_eligible', 422],
    ['invalid discount', 'invalid_discount', 422],
    ['exhausted promotion', 'exhausted', 409],
    ['already redeemed', 'already_redeemed', 409],
  ];

  for (const [label, reason, status] of cases) {
    it(`rejects a ${label} with ${reason} (${status})`, async () => {
      mocks.rpc.mockResolvedValue({
        data: {
          ok: false,
          reason,
          promotionId: 'promo-1',
          promotionName: 'Alpha Connect',
          discountType: 'percentage',
          discountValue: 20,
          originalAmountCents: null,
          discountAmountCents: null,
          finalAmountCents: null,
          requiresPayment: null,
          redemptionCount: 150,
          maxRedemptions: 150,
          userRedemptionCount: 0,
          perUserLimit: 1,
        },
        error: null,
      });
      const { POST } = await import('@/app/api/promotions/redeem/route');

      const res = await POST(post({ code: 'ALPHACONNECT150', plan: 'MAX' }));
      const body = await res.json();

      expect(res.status).toBe(status);
      expect(body.ok).toBe(false);
      expect(body.reason).toBe(reason);
      // A rejected redemption never grants anything.
      expect(body.entitlement).toBeUndefined();
      expect(body.redemptionId).toBeUndefined();
    });
  }

  it('rejects an unknown plan before touching the database', async () => {
    const { POST } = await import('@/app/api/promotions/redeem/route');
    const res = await POST(post({ code: 'ALPHACONNECT150', plan: 'ULTRA' }));
    expect(res.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('rejects an empty code before touching the database', async () => {
    const { POST } = await import('@/app/api/promotions/redeem/route');
    const res = await POST(post({ code: '   ', plan: 'MAX' }));
    expect(res.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('rejects a malformed JSON body with 400', async () => {
    const { POST } = await import('@/app/api/promotions/redeem/route');
    const res = await POST(
      new NextRequest('http://localhost/api/promotions/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: 'not json',
      })
    );
    expect(res.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

/* ─────────────── PART 5 + 14: concurrency ─────────────── */

describe('POST /api/promotions/redeem — concurrency', () => {
  /**
   * The real guarantee lives in PostgreSQL: the cap is claimed with a
   * conditional UPDATE that takes a row lock and re-evaluates its predicate
   * after the lock is granted, so two racers cannot both match the last slot.
   *
   * This mock models exactly that: every caller arrives at a barrier (the
   * await), then the check-and-increment runs atomically — the same ordering
   * Postgres produces under READ COMMITTED. 25 simultaneous redemptions race
   * for 3 remaining slots and exactly 3 may win.
   */
  it('never lets simultaneous redemptions exceed the configured limit', async () => {
    const MAX = 100;
    let counter = 97; // three slots left
    let maxObserved = counter;

    mocks.rpc.mockImplementation(async (fn: string) => {
      // Barrier: all 25 callers interleave here before any of them commits,
      // which is precisely the window a count-then-insert design would lose.
      await new Promise((resolve) => setTimeout(resolve, Math.floor(Math.random() * 8)));

      if (fn !== 'redeem_promotion') throw new Error(`unexpected rpc: ${fn}`);

      // Atomic claim — no await between the check and the increment.
      if (counter >= MAX) {
        return {
          data: null,
          error: { message: 'promotion_exhausted', code: 'P0001' },
        };
      }
      counter += 1;
      maxObserved = Math.max(maxObserved, counter);
      return {
        data: quote100({
          redemptionCount: counter,
          maxRedemptions: MAX,
          userRedemptionCount: 1,
          redemptionId: `redemption-${counter}`,
        }),
        error: null,
      };
    });

    const { POST } = await import('@/app/api/promotions/redeem/route');

    const results = await Promise.all(
      Array.from({ length: 25 }, (_, i) =>
        POST(post({ code: 'ALPHACONNECT150', plan: 'MAX', billingPeriod: 'monthly', user: `u${i}` }))
      )
    );

    const fulfilled = results.filter((r) => r.status === 200);
    const exhausted = results.filter((r) => r.status === 409);

    expect(fulfilled).toHaveLength(3);
    expect(exhausted).toHaveLength(22);
    expect(fulfilled.length + exhausted.length).toBe(25);

    // The cap was respected exactly — not exceeded by even one.
    expect(counter).toBe(MAX);
    expect(maxObserved).toBe(MAX);
    expect(mocks.rpc).toHaveBeenCalledTimes(25);

    // Every loser was told the truth, and nobody got an entitlement.
    for (const res of exhausted) {
      const body = await res.json();
      expect(body.ok).toBe(false);
      expect(body.reason).toBe('exhausted');
      expect(body.entitlement).toBeUndefined();
    }
  });

  it('maps a lost concurrency race onto 409, not a 500', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { message: 'promotion_exhausted', code: 'P0001' },
    });
    const { POST } = await import('@/app/api/promotions/redeem/route');

    const res = await POST(post({ code: 'ALPHACONNECT150', plan: 'MAX' }));
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.reason).toBe('exhausted');
  });

  it('maps a concurrent repeat attempt by the same user onto 409', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { message: 'promotion_already_redeemed', code: 'P0001' },
    });
    const { POST } = await import('@/app/api/promotions/redeem/route');
    const res = await POST(post({ code: 'ALPHACONNECT150', plan: 'MAX' }));
    expect(res.status).toBe(409);
    expect((await res.json()).reason).toBe('already_redeemed');
  });

  /**
   * Structural guarantee: the migration must claim the cap with a conditional
   * UPDATE, and must not use a SELECT-count -> check -> INSERT sequence, which
   * is the classic race this feature exists to avoid.
   */
  it('claims the usage cap with a conditional UPDATE, not count-then-insert', () => {
    const sql = readFileSync(
      join(process.cwd(), 'supabase/migrations/20261004000001_promotions.sql'),
      'utf8'
    );

    expect(sql).toMatch(
      /UPDATE\s+public\.promotions\s+SET\s+redemption_count\s*=\s*redemption_count\s*\+\s*1[\s\S]{0,200}?WHERE\s+id\s*=\s*[\w.]+[\s\S]{0,120}?redemption_count\s*<\s*max_redemptions/
    );

    // No unguarded read-then-branch on the counter outside the guarded UPDATE.
    const unguardedSelect = /SELECT[\s\S]{0,200}COUNT\(\*\)[^;]*FROM\s+public\.promotion_redemptions[^;]*;[\s\S]{0,400}IF[\s\S]{0,80}(count|used)\s*<[^;]*max_redemptions/i;
    expect(sql).not.toMatch(unguardedSelect);
  });

  it('caps the counter at the limit with a CHECK constraint as a backstop', () => {
    const sql = readFileSync(
      join(process.cwd(), 'supabase/migrations/20261004000001_promotions.sql'),
      'utf8'
    );
    expect(sql).toMatch(
      /CHECK\s*\(\s*max_redemptions\s+IS\s+NULL\s+OR\s+redemption_count\s*<=\s*max_redemptions\s*\)/
    );
  });

  it('revokes the redemption functions from every client role', () => {
    const sql = readFileSync(
      join(process.cwd(), 'supabase/migrations/20261004000001_promotions.sql'),
      'utf8'
    );
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\.redeem_promotion\([^)]*\)\s+FROM PUBLIC, anon, authenticated/
    );
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\.evaluate_promotion\([^)]*\)\s+FROM PUBLIC, anon, authenticated/
    );
  });

  /**
   * PART 6: repeat redemption must be an EXPLICIT admin choice, and when it is
   * allowed it must actually work. A partial unique index on
   * (promotion_id, user_id) cannot be conditioned on the promotion's
   * per_user_limit, so it would abort every repeat redemption with a 23505
   * unique violation. Duplicate prevention therefore lives solely in the
   * atomic promotion_user_usage counter.
   */
  it('has no unique index that would break per_user_limit > 1', () => {
    const sql = readFileSync(
      join(process.cwd(), 'supabase/migrations/20261004000001_promotions.sql'),
      'utf8'
    );
    expect(sql).not.toMatch(/CREATE UNIQUE INDEX[^;]*ON public\.promotion_redemptions/i);
  });

  it('enforces the per-user allowance with an atomic conditional upsert', () => {
    const sql = readFileSync(
      join(process.cwd(), 'supabase/migrations/20261004000001_promotions.sql'),
      'utf8'
    );
    // The ON CONFLICT ... DO UPDATE ... WHERE re-checks the counter under the
    // row lock, so concurrent repeats by one user cannot both pass.
    expect(sql).toMatch(
      /INSERT INTO public\.promotion_user_usage[\s\S]*?ON CONFLICT \(promotion_id, user_id\) DO UPDATE[\s\S]*?WHERE u\.redemption_count < \([\s\S]*?per_user_limit/
    );
  });
});

/* ─────────────── PART 10/11/14: security ─────────────── */

describe('POST /api/promotions/redeem — security', () => {
  it('rejects an unauthenticated request with 401 and touches nothing', async () => {
    signedOut();
    const { POST } = await import('@/app/api/promotions/redeem/route');

    const res = await POST(post({ code: 'ALPHACONNECT150', plan: 'MAX' }));

    expect(res.status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('does not let a client redeem on behalf of another user', async () => {
    mocks.rpc.mockResolvedValue({ data: quote100(), error: null });
    const { POST } = await import('@/app/api/promotions/redeem/route');

    await POST(post({ code: 'ALPHACONNECT150', plan: 'MAX', userId: 'someone-else', user_id: 'someone-else' }));

    // The user id always comes from the verified session, not the body.
    expect(mocks.rpc.mock.calls[0][1].p_user_id).toBe('user-1');
  });

  it('fails closed when the service role key is missing', async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const { POST } = await import('@/app/api/promotions/redeem/route');

    const res = await POST(post({ code: 'ALPHACONNECT150', plan: 'MAX' }));

    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.code).toBe('promotions_unavailable');
    expect(body.entitlement).toBeUndefined();
    // Crucially, no anon fallback was attempted.
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('fails closed when the promotion migration is not deployed', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { message: "Could not find the function public.redeem_promotion", code: 'PGRST202' },
    });
    const { POST } = await import('@/app/api/promotions/redeem/route');

    const res = await POST(post({ code: 'ALPHACONNECT150', plan: 'MAX' }));

    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe('promotions_unavailable');
  });

  it('does not leak internal database diagnostics to the browser', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { message: 'connection to server at 10.0.0.5:5432 failed', code: '08006' },
    });
    const { POST } = await import('@/app/api/promotions/redeem/route');

    const res = await POST(post({ code: 'ALPHACONNECT150', plan: 'MAX' }));
    const raw = JSON.stringify(await res.json());

    expect(res.status).toBe(500);
    expect(raw).not.toContain('10.0.0.5');
    expect(raw).not.toContain('08006');
    // ...but the server log carries the real detail.
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('never returns the raw SQL error text in a successful response', async () => {
    mocks.rpc.mockResolvedValue({ data: quote100(), error: null });
    const { POST } = await import('@/app/api/promotions/redeem/route');
    const res = await POST(post({ code: 'ALPHACONNECT150', plan: 'MAX' }));
    expect(res.status).toBe(200);
    expect(Object.keys(await res.json())).not.toContain('error');
  });
});
