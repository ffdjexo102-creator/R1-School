import { describe, expect, it } from 'vitest';
import { deriveIdempotencyKey, getPaymentProvider, PAYMENT_NOT_CONFIGURED_CODE } from './purchases';

describe('payment provider configuration', () => {
  it('reports no provider — the purchase route must answer 503, never fake success', () => {
    expect(getPaymentProvider()).toBeNull();
    expect(PAYMENT_NOT_CONFIGURED_CODE).toBe('payment_provider_not_configured');
  });
});

describe('deriveIdempotencyKey', () => {
  const video = '1f0a9c2e-1111-4222-8333-abcdefabcdef';
  const user = '2f0a9c2e-1111-4222-8333-abcdefabcdef';

  it('is stable per (video, user, day) so retries cannot double-charge', () => {
    const at = new Date('2026-10-10T09:00:00Z');
    const again = new Date('2026-10-10T23:59:59Z');
    expect(deriveIdempotencyKey(video, user, at)).toBe(deriveIdempotencyKey(video, user, again));
  });

  it('changes across days and across videos/users', () => {
    expect(deriveIdempotencyKey(video, user, new Date('2026-10-10T00:00:00Z'))).not.toBe(
      deriveIdempotencyKey(video, user, new Date('2026-10-11T00:00:00Z'))
    );
    expect(deriveIdempotencyKey(video, user)).not.toBe(deriveIdempotencyKey(user, video));
  });
});
