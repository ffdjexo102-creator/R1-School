import { describe, it, expect, vi } from 'vitest';
import { getUserEntitlement, canAccess } from './entitlements';
import * as launch from './launch';

// Mock Supabase client
function mockSupabase(plan: string | null) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            if (plan === null) return { data: null, error: null };
            return { data: { plan, billing_period: 'monthly', status: 'active', updated_at: new Date().toISOString() }, error: null };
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
});
