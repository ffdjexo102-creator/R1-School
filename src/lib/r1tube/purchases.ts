// ─── Purchase flow ──────────────────────────────────────────────────────────
// Provider-agnostic on purpose. NO payment provider is configured in this
// deployment, so `getPaymentProvider()` returns null and the purchase route
// answers 503 `payment_provider_not_configured` — it never simulates a
// successful payment, never flips a purchase to `completed`, and never grants
// entitlement without a real provider confirmation.
//
// Wiring a real provider later means implementing `PaymentProvider` and
// calling the SECURITY DEFINER RPCs from a webhook route:
//   r1tube_complete_purchase(purchase_id, provider, provider_reference)
//   r1tube_fail_purchase(purchase_id, status)
//   r1tube_refund_purchase(purchase_id)
// Those RPCs are service-role-only in SQL, so a public client can never mint
// entitlement for itself.

export interface CheckoutRequest {
  videoId: string;
  userId: string;
  amountCents: number;
  currency: 'MAD';
  idempotencyKey: string;
}

export interface CheckoutResult {
  provider: string;
  providerReference: string;
  /** Where the browser should be sent to complete payment, if applicable. */
  checkoutUrl: string | null;
}

export interface PaymentProvider {
  readonly id: string;
  createCheckout(request: CheckoutRequest): Promise<CheckoutResult>;
}

/**
 * The configured provider, or null when none is wired. A future
 * implementation reads e.g. `process.env.R1TUBE_PAYMENT_PROVIDER` and
 * constructs the matching adapter — never anything client-supplied.
 */
export function getPaymentProvider(): PaymentProvider | null {
  return null;
}

export const PAYMENT_NOT_CONFIGURED_CODE = 'payment_provider_not_configured';

/**
 * Idempotency key for a purchase attempt. Stable per (video, user, day) so a
 * retried submit cannot create a second row — the UNIQUE index in the schema
 * enforces this even if the client lies.
 */
export function deriveIdempotencyKey(videoId: string, userId: string, now = new Date()): string {
  const day = now.toISOString().slice(0, 10);
  return `purchase:${videoId}:${userId}:${day}`;
}
