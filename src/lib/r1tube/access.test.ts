import { describe, expect, it } from 'vitest';
import { resolvePaidVideoAccess, resolveVideoAccess } from './access';

/** PLAN_RANK order from src/lib/plans/config.ts: FREE < MAX < X-MAX < ULTRA MAX */
const planRankAscending = ['FREE', 'MAX', 'X-MAX', 'ULTRA MAX'] as const;

const input = (over: Partial<Parameters<typeof resolvePaidVideoAccess>[0]> = {}) => ({
  planId: null,
  hasPurchase: false,
  isOwner: false,
  isAdmin: false,
  requiredPlanId: 'MAX',
  planRankAscending,
  ...over,
});

describe('resolveVideoAccess — publication gate', () => {
  const paid = { status: 'published', mediaKind: 'hosted', accessMode: 'paid' } as const;

  it('hides unpublished videos from everyone else', () => {
    const verdict = resolveVideoAccess(
      { ...paid, status: 'pending' },
      input({ planId: 'ULTRA MAX' })
    );
    expect(verdict).toEqual({ allowed: false, reason: 'not_published' });
    expect(resolveVideoAccess({ ...paid, status: 'draft' }, input()).allowed).toBe(false);
    expect(resolveVideoAccess({ ...paid, status: 'rejected' }, input()).allowed).toBe(false);
  });

  it('lets owners and admins preview unpublished videos', () => {
    const draft = { status: 'draft', mediaKind: 'hosted', accessMode: 'paid' } as const;
    expect(resolveVideoAccess(draft, input({ isOwner: true }))).toEqual({
      allowed: true,
      reason: 'allowed_owner',
    });
    expect(resolveVideoAccess(draft, input({ isAdmin: true }))).toEqual({
      allowed: true,
      reason: 'allowed_admin',
    });
  });

  it('always allows published free hosted videos', () => {
    const free = { status: 'published', mediaKind: 'hosted', accessMode: 'free' } as const;
    expect(resolveVideoAccess(free, input()).reason).toBe('allowed_free');
  });

  it('always allows published external embeds', () => {
    const ext = { status: 'published', mediaKind: 'external', accessMode: 'free' } as const;
    expect(resolveVideoAccess(ext, input()).reason).toBe('allowed_free');
  });
});

describe('resolvePaidVideoAccess — entitlement rules', () => {
  it('gives the owner and admins access', () => {
    expect(resolvePaidVideoAccess(input({ isOwner: true })).reason).toBe('allowed_owner');
    expect(resolvePaidVideoAccess(input({ isAdmin: true })).reason).toBe('allowed_admin');
  });

  it('honours a completed purchase regardless of plan', () => {
    expect(resolvePaidVideoAccess(input({ hasPurchase: true }))).toEqual({
      allowed: true,
      reason: 'allowed_purchase',
    });
    expect(
      resolvePaidVideoAccess(input({ hasPurchase: true, planId: 'FREE' })).reason
    ).toBe('allowed_purchase');
  });

  it('accepts the required plan and anything above it', () => {
    expect(resolvePaidVideoAccess(input({ planId: 'MAX' }))).toEqual({
      allowed: true,
      reason: 'allowed_subscription',
    });
    expect(resolvePaidVideoAccess(input({ planId: 'X-MAX' })).allowed).toBe(true);
    expect(resolvePaidVideoAccess(input({ planId: 'ULTRA MAX' })).allowed).toBe(true);
  });

  it('refuses FREE and signed-out viewers', () => {
    expect(resolvePaidVideoAccess(input({ planId: 'FREE' }))).toEqual({
      allowed: false,
      reason: 'purchase_required',
    });
    expect(resolvePaidVideoAccess(input({ planId: null }))).toEqual({
      allowed: false,
      reason: 'purchase_required',
    });
  });

  it('treats an unknown plan id as free', () => {
    const verdict = resolvePaidVideoAccess(input({ planId: 'MADE_UP' }));
    expect(verdict.allowed).toBe(false);
    expect(verdict.reason).toBe('purchase_required');
  });
});
