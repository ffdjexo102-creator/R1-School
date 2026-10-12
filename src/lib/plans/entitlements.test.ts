import { describe, it, expect, vi } from 'vitest';
import { getUserEntitlement, canAccess } from './entitlements';
import * as launch from './launch';

// Mock Supabase client
function mockSupabase(plan: string | null) {
  return mockSubscription(plan, 'active');
}

function mockSubscription(plan: string | null, status = 'active') {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            if (plan === null) return { data: null, error: null };
            return {
              data: {
                plan,
                billing_period: 'monthly',
                status,
                updated_at: new Date().toISOString(),
                source: null,
                granted_at: null,
                access_expires_at: null,
              },
              error: null,
            };
          },
        }),
      }),
    }),
  } as any;
}

describe('Entitlements', () => {
  it('FREE when no subscription row', async () => {
    const supa = mockSupabase(null);
    const ent = await getUserEntitlement('user-1', supa, new Date('2026-09-20T00:00:00.000Z')); // after launch
    expect(ent.plan).toBe('FREE');
    expect(ent.effectivePlan).toBe('FREE');
    expect(ent.launchTrialActive).toBe(false);
  });
  it('FREE during launch trial gets ULTRA MAX effective', async () => {
    const supa = mockSupabase(null);
    const ent = await getUserEntitlement('user-1', supa, new Date('2026-09-10T00:00:00.000Z'));
    expect(ent.plan).toBe('FREE');
    expect(ent.effectivePlan).toBe('ULTRA MAX');
    expect(ent.launchTrialActive).toBe(true);
  });
  it('MAX during launch trial gets ULTRA MAX effective', async () => {
    const supa = mockSupabase('MAX');
    const ent = await getUserEntitlement('user-1', supa, new Date('2026-09-10T00:00:00.000Z'));
    expect(ent.plan).toBe('MAX');
    expect(ent.effectivePlan).toBe('ULTRA MAX');
    expect(ent.launchTrialActive).toBe(true);
  });
  it('canAccess hierarchy', async () => {
    const supa = mockSupabase('FREE');
    const ent = await getUserEntitlement('user-1', supa, new Date('2026-09-20T00:00:00.000Z'));
    expect(canAccess(ent, 'FREE')).toBe(true);
    expect(canAccess(ent, 'MAX')).toBe(false);
    // During launch, FREE can access MAX
    const entLaunch = await getUserEntitlement('user-1', supa, new Date('2026-09-10T00:00:00.000Z'));
    expect(canAccess(entLaunch, 'MAX')).toBe(true);
    expect(canAccess(entLaunch, 'ULTRA MAX')).toBe(true);
  });

  describe('expired subscriptions grant no paid access', () => {
    const afterLaunch = new Date('2026-09-20T00:00:00.000Z');

    it('drops an expired ULTRA MAX back to FREE effective access', async () => {
      const supa = mockSubscription('ULTRA MAX', 'expired');
      const ent = await getUserEntitlement('user-1', supa, afterLaunch);
      expect(ent.status).toBe('expired');
      // Billing history keeps the recorded plan…
      expect(ent.plan).toBe('ULTRA MAX');
      // …but nothing paid is reachable.
      expect(ent.effectivePlan).toBe('FREE');
      expect(canAccess(ent, 'FREE')).toBe(true);
      expect(canAccess(ent, 'MAX')).toBe(false);
      expect(canAccess(ent, 'X-MAX')).toBe(false);
      expect(canAccess(ent, 'ULTRA MAX')).toBe(false);
    });

    it('drops an expired MAX below the cheapest paid tier', async () => {
      const supa = mockSubscription('MAX', 'expired');
      const ent = await getUserEntitlement('user-1', supa, afterLaunch);
      expect(ent.effectivePlan).toBe('FREE');
      expect(canAccess(ent, 'MAX')).toBe(false);
    });

    it('keeps a live trial on its recorded plan', async () => {
      const supa = mockSubscription('X-MAX', 'trial');
      const ent = await getUserEntitlement('user-1', supa, afterLaunch);
      expect(ent.status).toBe('trial');
      expect(ent.effectivePlan).toBe('X-MAX');
      expect(canAccess(ent, 'MAX')).toBe(true);
    });

    it('still honours the launch overlay on top of an expired row', async () => {
      const supa = mockSubscription('MAX', 'expired');
      const ent = await getUserEntitlement('user-1', supa, new Date('2026-09-10T00:00:00.000Z'));
      expect(ent.plan).toBe('MAX');
      expect(ent.status).toBe('expired');
      // Launch trial is a deliberate platform-wide grant and outranks the row.
      expect(ent.effectivePlan).toBe('ULTRA MAX');
    });
  });
});
