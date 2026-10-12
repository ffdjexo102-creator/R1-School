import { NextRequest, NextResponse } from 'next/server';
import { originGuard } from '@/lib/auth/origin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * REMOVED — legacy local-OpenCode agent endpoint.
 *
 * R1 Work Assistance is now served SOLELY by the native direct-Zen agent at
 * POST /api/work/projects/[id]/agent (see src/lib/work/zen-client.ts).
 *
 * This route previously spawned a LOCAL OpenCode daemon via the SDK,
 * used the developer-machine provider configuration instead of the
 * authenticated user's own Zen key, and accepted an arbitrary host
 * workspace path. That architecture is intentionally deleted:
 * it cannot come back via accidental use. All callers must migrate to the
 * Work agent route, which is project-scoped, per-user-keyed, and has no
 * host-filesystem access.
 */
export async function GET(req: NextRequest) {
  // ME-10: every state-changing route carries originGuard — including this
  // tombstone, so a cross-origin POST can never be re-animated into a
  // state-changing handler here by accident.
  const blocked = originGuard(req);
  if (blocked) return blocked;
  return NextResponse.json(
    {
      error: 'This agent endpoint was removed. Use POST /api/work/projects/[id]/agent.',
      code: 'removed',
    },
    { status: 410 }
  );
}

export async function POST(req: NextRequest) {
  const blocked = originGuard(req);
  if (blocked) return blocked;
  return NextResponse.json(
    {
      error: 'This agent endpoint was removed. Use POST /api/work/projects/[id]/agent.',
      code: 'removed',
    },
    { status: 410 }
  );
}
