/**
 * Plans & entitlement client contract.
 *
 * Pure display/classification helpers, plus the honest behaviour that matters
 * most: with no API origin configured, asking for the plan must fail loudly
 * (naming the missing variable) rather than returning an invented plan.
 */

import { describe, expect, it, jest } from '@jest/globals';

import { AppError } from '../errors';
import {
  fetchMyPlan,
  isAlreadyEntitled,
  isPaymentRequired,
  planLabel,
  type PlanId,
} from '../plans';

// Hoisted above the imports by babel-plugin-jest-hoist at transform time, so the
// module under test receives the stub. Declared after the imports to satisfy
// `import/first`.
jest.mock('@/lib/supabase/client', () => ({
  getAccessToken: jest.fn(async () => null),
}));

describe('planLabel', () => {
  it('renders each plan id as a human label', () => {
    const expected: Record<PlanId, string> = {
      FREE: 'Free',
      MAX: 'Max',
      'X-MAX': 'X-Max',
      'ULTRA MAX': 'Ultra Max',
    };
    for (const [id, label] of Object.entries(expected)) {
      expect(planLabel(id as PlanId)).toBe(label);
    }
  });

  it('never renders a price', () => {
    for (const label of Object.values({
      a: planLabel('FREE'),
      b: planLabel('MAX'),
      c: planLabel('X-MAX'),
      d: planLabel('ULTRA MAX'),
    })) {
      expect(label).not.toMatch(/[$€£]|\d/);
    }
  });

  it('falls back to the raw id for an unknown value', () => {
    expect(planLabel('MYSTERY' as PlanId)).toBe('MYSTERY');
  });
});

describe('select failure classification', () => {
  it('recognises "already entitled" (409) and "payment required" (402)', () => {
    expect(isAlreadyEntitled(new AppError('validation', { status: 409 }))).toBe(true);
    expect(isAlreadyEntitled(new AppError('validation', { status: 400 }))).toBe(false);
    expect(isPaymentRequired(new AppError('validation', { status: 402 }))).toBe(true);
    expect(isPaymentRequired(new AppError('validation', { status: 409 }))).toBe(false);
  });

  it('is false for non-AppError failures', () => {
    expect(isAlreadyEntitled(new Error('409'))).toBe(false);
    expect(isPaymentRequired(null)).toBe(false);
    expect(isAlreadyEntitled(undefined)).toBe(false);
  });
});

describe('fetchMyPlan without a configured API origin', () => {
  it('fails with an AppError that names the missing environment variable', async () => {
    // EXPO_PUBLIC_R1_API_ORIGIN is intentionally unset in the test environment.
    await expect(fetchMyPlan()).rejects.toBeInstanceOf(AppError);
    await expect(fetchMyPlan()).rejects.toThrow(/EXPO_PUBLIC_R1_API_ORIGIN/);
  });
});