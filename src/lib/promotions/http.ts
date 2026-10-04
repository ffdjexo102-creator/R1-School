import { NextResponse } from 'next/server';
import {
  PromotionConfigurationError,
  PromotionNotDeployedError,
  PromotionServiceError,
} from './service';

export interface PromotionErrorPayload {
  status: number;
  body: Record<string, unknown>;
}

/**
 * Translate a promotion service failure into an HTTP status + body.
 *
 * This lives outside the route files on purpose: a Next.js route module may
 * only export its HTTP handlers plus a short allowlist, so a helper exported
 * from `route.ts` fails the production build's route-type check.
 *
 * The mapping is deliberately coarse. `promotions_unavailable` covers both a
 * missing migration and a missing service key — in either case the honest
 * answer to the browser is "this feature is not available here", and the real
 * reason goes to the server log. No internal diagnostic is ever echoed back.
 */
export function promotionErrorPayload(e: unknown, scope: string): PromotionErrorPayload {
  if (e instanceof PromotionNotDeployedError) {
    // Fail closed: report unavailability, grant nothing.
    console.error(`[${scope}] promotion schema not deployed:`, e.code);
    return {
      status: 503,
      body: { error: e.message, code: 'promotions_unavailable' },
    };
  }

  if (e instanceof PromotionConfigurationError) {
    console.error(`[${scope}] promotion service misconfigured:`, e.code);
    return {
      status: 503,
      body: { error: e.message, code: 'promotions_unavailable' },
    };
  }

  if (e instanceof PromotionServiceError) {
    console.error(`[${scope}] promotion request failed:`, e.code);
    return {
      status: e.code === 'invalid_plan' ? 400 : 500,
      body: { error: 'Could not evaluate this promotion code.' },
    };
  }

  console.error(`[${scope}] unexpected error`, e);
  return {
    status: 500,
    body: { error: 'Could not evaluate this promotion code.' },
  };
}

/**
 * Validation-route flavour: a plain `{ error, code }` body.
 *
 * A rejected code is NOT an error — it comes back 200 with a `reason`. This
 * shape is only for genuine service failures.
 */
export function promotionErrorResponse(e: unknown, scope: string): NextResponse {
  const { status, body } = promotionErrorPayload(e, scope);
  return NextResponse.json(body, { status });
}

/**
 * Redemption-route flavour: every failure is an `{ ok: false, reason }` so the
 * checkout can branch on one shape.
 */
export function promotionRedeemErrorResponse(e: unknown, scope: string): NextResponse {
  const { status, body } = promotionErrorPayload(e, scope);

  const unavailable = body.code === 'promotions_unavailable';
  return NextResponse.json(
    {
      ok: false,
      reason: unavailable ? 'unavailable' : 'error',
      error: body.error,
      code: body.code,
    },
    { status }
  );
}
