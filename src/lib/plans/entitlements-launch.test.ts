import { describe, expect, it, vi } from 'vitest';

// The "no subscription row" case falls through to a profiles lookup. Pin it to
// a null result so no test ever reaches for the network.
vi.mock('@/lib/supabase/server', () => ({
  createServiceSupabaseClient: vi.fn(() => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
    }),
  })),
}));

import { getUserEntitlement } from './entitlements';

/**
 * Expiry semantics for Global Free Launch Access entitlements.
 *
 * The row is never rewritten: a launch grant lapses purely by reading its own
 * `access_expires_at`, which is exactly what "do not delete subscriptions or
 * mutate historical records" requires.
 */

const FUTURE = '2099-01-01T00:00:00.000Z';
const PAST = '2020-01-01T00:00:00.000Z';
const NOW = new Date('2026-10-07T12:00:00.000Z');

function fakeClient(row: Record<string, unknown> | null, ops: string[] = []) {
  return {
    ops,
    from(table: string) {
      ops.push(`from:${table}`);
      return {
        select(cols: string) {
          ops.push(`select:${cols}`);
          return {
            eq(col: string, value: string) {
              ops.push(`eq:${col}=${value}`);
              return {
                maybeSingle: async () => ({ data: row, error: null }),
              };
            },
          };
        },
        // Any mutation attempt would land here and be recorded.
        insert: () => {
          ops.push('MUTATION:insert');
          return Promise.resolve({ error: null });
        },
        update: () => {
          ops.push('MUTATION:update');
          return Promise.resolve({ error: null });
        },
        delete: () => {
          ops.push('MUTATION:delete');
          return Promise.resolve({ error: null });
        },
      };
    },
  } as any;
}

describe('getUserEntitlement — live launch entitlement', () => {
  it('returns the granted plan while access_expires_at is in the future', async () => {
    const client = fakeClient({
      plan: 'MAX',
      billing_period: 'yearly',
      status: 'active',
      updated_at: '2026-10-07T10:00:00.000Z',
      source: 'global_launch_access',
      granted_at: '2026-10-07T10:00:00.000Z',
      access_expires_at: FUTURE,
    });

    const e = await getUserEntitlement('user-1', client, NOW);

    expect(e.plan).toBe('MAX');
    expect(e.billingPeriod).toBe('yearly');
    expect(e.status).toBe('active');
    expect(e.source).toBe('global_launch_access');
    expect(e.grantedAt).toBe('2026-10-07T10:00:00.000Z');
    expect(e.accessExpiresAt).toBe(FUTURE);
    expect(e.launchAccessActive).toBe(true);
    expect(e.effectivePlan).toBe('MAX');
  });
});

describe('getUserEntitlement — expired launch entitlement', () => {
  it('lapses back to FREE once access_expires_at has passed', async () => {
    const client = fakeClient({
      plan: 'ULTRA MAX',
      billing_period: 'monthly',
      status: 'active',
      updated_at: '2026-10-07T10:00:00.000Z',
      source: 'global_launch_access',
      granted_at: '2026-10-07T10:00:00.000Z',
      access_expires_at: PAST,
    });

    const e = await getUserEntitlement('user-1', client, NOW);

    expect(e.plan).toBe('FREE');
    expect(e.status).toBe('expired');
    expect(e.launchAccessActive).toBe(false);
    // History is preserved on the read: we still see who granted it and when.
    expect(e.source).toBe('global_launch_access');
    expect(e.accessExpiresAt).toBe(PAST);
    expect(e.effectivePlan).toBe('FREE');
  });

  it('fails closed when a launch row carries no explicit expiry', async () => {
    const client = fakeClient({
      plan: 'X-MAX',
      billing_period: 'monthly',
      status: 'active',
      updated_at: '2026-10-07T10:00:00.000Z',
      source: 'global_launch_access',
      granted_at: '2026-10-07T10:00:00.000Z',
      access_expires_at: null,
    });

    const e = await getUserEntitlement('user-1', client, NOW);

    expect(e.plan).toBe('FREE');
    expect(e.status).toBe('expired');
    expect(e.launchAccessActive).toBe(false);
  });

  it('never mutates the row while evaluating expiry', async () => {
    const ops: string[] = [];
    await getUserEntitlement(
      'user-1',
      fakeClient(
        {
          plan: 'MAX',
          billing_period: 'monthly',
          status: 'active',
          updated_at: '2026-10-07T10:00:00.000Z',
          source: 'global_launch_access',
          granted_at: '2026-10-07T10:00:00.000Z',
          access_expires_at: PAST,
        },
        ops
      ),
      NOW
    );

    expect(ops.some((op) => op.startsWith('MUTATION:'))).toBe(false);
    expect(ops.every((op) => !op.includes('delete'))).toBe(true);
  });
});

describe('getUserEntitlement — pre-existing entitlements are untouched', () => {
  it('keeps a promotion/legacy entitlement exactly as stored', async () => {
    const client = fakeClient({
      plan: 'X-MAX',
      billing_period: '3months',
      status: 'active',
      updated_at: '2026-09-01T10:00:00.000Z',
      source: null,
      granted_at: null,
      access_expires_at: null,
    });

    const e = await getUserEntitlement('user-1', client, NOW);

    expect(e.plan).toBe('X-MAX');
    expect(e.status).toBe('active');
    expect(e.source).toBeNull();
    expect(e.accessExpiresAt).toBeNull();
    expect(e.launchAccessActive).toBe(false);
  });

  it('treats a "promotion" sourced row as a normal entitlement (no launch expiry)', async () => {
    const client = fakeClient({
      plan: 'MAX',
      billing_period: 'monthly',
      status: 'active',
      updated_at: '2026-09-01T10:00:00.000Z',
      source: 'promotion',
      granted_at: '2026-09-01T10:00:00.000Z',
      access_expires_at: null,
    });

    const e = await getUserEntitlement('user-1', client, NOW);

    expect(e.plan).toBe('MAX');
    expect(e.status).toBe('active');
    expect(e.launchAccessActive).toBe(false);
  });

  it('defaults to FREE when the user has no subscription row', async () => {
    const client = fakeClient(null);

    const e = await getUserEntitlement('user-1', client, NOW);

    expect(e.plan).toBe('FREE');
    expect(e.source).toBeNull();
    expect(e.launchAccessActive).toBe(false);
  });
});
