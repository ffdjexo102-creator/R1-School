import { describe, expect, it } from 'vitest';
import { validateLaunchAccessUpdate, LaunchAccessUpdateSchema } from './validate';

const VALID = {
  enabled: true,
  startAt: '2026-10-07T00:00:00.000Z',
  endAt: '2026-10-28T00:00:00.000Z',
  planIds: ['MAX', 'X-MAX', 'ULTRA MAX'],
};

describe('validateLaunchAccessUpdate — happy path', () => {
  it('accepts a full, well-formed payload', () => {
    const result = validateLaunchAccessUpdate(VALID);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual(VALID);
  });

  it('accepts a partial payload (only the fields being changed)', () => {
    const result = validateLaunchAccessUpdate({ enabled: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual({ enabled: false });
  });

  it('accepts an empty object — a no-op save', () => {
    expect(validateLaunchAccessUpdate({}).ok).toBe(true);
  });

  it('normalises duplicate plan ids into canonical order', () => {
    const result = validateLaunchAccessUpdate({
      ...VALID,
      planIds: ['ULTRA MAX', 'MAX', 'MAX'],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.planIds).toEqual(['MAX', 'ULTRA MAX']);
  });
});

describe('validateLaunchAccessUpdate — rejected input', () => {
  it('rejects a non-object body', () => {
    for (const body of [null, 'yes', 42, ['MAX'], true]) {
      const result = validateLaunchAccessUpdate(body);
      expect(result.ok).toBe(false);
    }
  });

  it('rejects FREE or unknown plan ids', () => {
    expect(validateLaunchAccessUpdate({ ...VALID, planIds: ['FREE'] }).ok).toBe(false);
    expect(validateLaunchAccessUpdate({ ...VALID, planIds: ['PRO'] }).ok).toBe(false);
    expect(validateLaunchAccessUpdate({ ...VALID, planIds: [] }).ok).toBe(false);
  });

  it('rejects an end date at or before the start date', () => {
    expect(
      validateLaunchAccessUpdate({
        ...VALID,
        startAt: '2026-10-28T00:00:00.000Z',
        endAt: '2026-10-28T00:00:00.000Z',
      }).ok
    ).toBe(false);
    expect(
      validateLaunchAccessUpdate({
        ...VALID,
        startAt: '2026-10-28T00:00:00.000Z',
        endAt: '2026-10-07T00:00:00.000Z',
      }).ok
    ).toBe(false);
  });

  it('rejects unparseable dates and non-booleans', () => {
    expect(validateLaunchAccessUpdate({ startAt: 'tomorrow' }).ok).toBe(false);
    expect(validateLaunchAccessUpdate({ enabled: 'yes' }).ok).toBe(false);
  });

  it('rejects client-injected launch state instead of silently trusting it', () => {
    // A tampered admin request must not be able to assert its own verdict.
    const injected = {
      ...VALID,
      active: true,
      status: 'active',
      priceCents: 0,
      requiresPayment: false,
      accessExpiresAt: '2099-01-01T00:00:00.000Z',
      source: 'global_launch_access',
      remainingSeconds: 999999,
    };
    const result = validateLaunchAccessUpdate(injected);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    // `.strict()` reports the offending keys in the issue message.
    expect(result.errors.some((e) => `${e.field} ${e.message}`.includes('active'))).toBe(true);
    expect(result.errors.some((e) => `${e.field} ${e.message}`.includes('accessExpiresAt'))).toBe(true);
  });
});

describe('LaunchAccessUpdateSchema strictness', () => {
  it('is strict — unknown keys are a hard error', () => {
    expect(LaunchAccessUpdateSchema.safeParse({ enabled: true, evil: 1 }).success).toBe(false);
    expect(LaunchAccessUpdateSchema.safeParse({ enabled: true }).success).toBe(true);
  });
});
