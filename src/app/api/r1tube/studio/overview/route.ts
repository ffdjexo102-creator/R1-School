import { NextRequest, NextResponse } from 'next/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { requireStudio, buildOverview } from '@/lib/r1tube/studio';

export const runtime = 'nodejs';

/**
 * GET /api/r1tube/studio/overview — everything the Studio dashboard shows in
 * one request: status histogram, channel totals, subscriber count (via the
 * existing SECURITY DEFINER RPC), recent uploads, top videos and the newest
 * comments on the creator's own videos.
 */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const studio = await requireStudio();
  if (!studio.ok) return studio.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-studio-overview',
    limit: 60,
    windowMs: 60_000,
    userId: studio.userId,
  });
  if (limited.response) return limited.response;

  try {
    const overview = await buildOverview(studio.userId);
    return NextResponse.json(overview);
  } catch {
    return NextResponse.json({ error: 'Could not load your channel overview.' }, { status: 500 });
  }
}
