import { NextRequest, NextResponse } from 'next/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { studioCommentsQuerySchema } from '@/lib/r1tube/validation';
import { requireStudio, listStudioComments, studioOwnerIds } from '@/lib/r1tube/studio';

export const runtime = 'nodejs';

/**
 * GET /api/r1tube/studio/comments — everything said on the creator's own
 * videos, newest first, with search, an optional single-video filter and
 * pagination. Deleting a comment goes through /api/r1tube/comments/[id],
 * which re-checks author / video-owner / admin.
 */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const studio = await requireStudio();
  if (!studio.ok) return studio.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-studio-comments',
    limit: 120,
    windowMs: 60_000,
    userId: studio.userId,
  });
  if (limited.response) return limited.response;

  const params = req.nextUrl.searchParams;
  const parsed = studioCommentsQuerySchema.safeParse({
    q: params.get('q') ?? undefined,
    videoId: params.get('videoId') ?? undefined,
    sort: params.get('sort') ?? undefined,
    page: params.get('page') ?? undefined,
    pageSize: params.get('pageSize') ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_query' }, { status: 400 });
  }

  try {
    const page = await listStudioComments(studioOwnerIds(studio.userId, studio.isAdmin), parsed.data);
    return NextResponse.json(page);
  } catch {
    return NextResponse.json({ error: 'Could not list comments.' }, { status: 500 });
  }
}
