import { NextRequest, NextResponse } from 'next/server';
import { getLaunchAccessState } from '@/lib/launch-access/service';
import { unavailableLaunchState } from '@/lib/launch-access/status';
import { forwardToTrustedCloud, isDesktopCloudProxyActive } from '@/lib/desktop/cloud-proxy';

export const runtime = 'nodejs';

// This endpoint must never be statically optimised. Without this, Next treats
// a GET handler with no dynamic API as static: the handler then runs against
// Next's fetch Data Cache, so the response carried a fresh server clock but a
// CACHED config row — the window could stay "disabled" for minutes after an
// admin enabled it (and, at build time, be frozen at whatever the row said
// when the bundle was built). `force-dynamic` keeps both the row read and the
// clock per-request.
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/launch-access — public read of the launch window.
 *
 * The window is not a secret (the pricing page has to show it), so this is
 * intentionally unauthenticated. What it never does is grant anything: the
 * response is derived from the admin-managed row plus the server clock, and
 * the checkout path re-derives the same conditions independently before it
 * writes an entitlement.
 */
export function GET(): Promise<NextResponse>;
export function GET(req: NextRequest): Promise<NextResponse>;
export async function GET(req?: NextRequest) {
  try {
    if (req && isDesktopCloudProxyActive()) {
      const proxied = await forwardToTrustedCloud(req, { fallbackOnUnreachable: true });
      if (proxied) return proxied;
    }
    const state = await getLaunchAccessState();
    return NextResponse.json(state, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (e) {
    console.warn('[launch-access] status read failed:', (e as Error)?.message);
    // Fail closed: no window means normal pricing.
    return NextResponse.json(unavailableLaunchState(), {
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
