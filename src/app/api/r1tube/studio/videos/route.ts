import { NextRequest, NextResponse } from 'next/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { studioListQuerySchema } from '@/lib/r1tube/validation';
import { requireStudio, queryOwnVideos, studioOwnerIds } from '@/lib/r1tube/studio';

export const runtime = 'nodejs';

/**
 * GET /api/r1tube/studio/videos — the teacher's own library, all statuses.
 *
 * Supports search (`q`), status / media-kind / access-mode filters, five sort
 * modes and page/pageSize pagination. RLS restricts `r1tube_videos` to the
 * caller's own rows, and `studioOwnerIds` pins the owner filter to the
 * authenticated user regardless — an admin opening Studio sees their own
 * channel, not everyone's (moderation lives under /api/admin/r1tube).
 */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const studio = await requireStudio();
  if (!studio.ok) return studio.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-studio',
    limit: 120,
    windowMs: 60_000,
    userId: studio.userId,
  });
  if (limited.response) return limited.response;

  const params = req.nextUrl.searchParams;
  const parsed = studioListQuerySchema.safeParse({
    q: params.get('q') ?? undefined,
    status: params.get('status') ?? undefined,
    mediaKind: params.get('mediaKind') ?? undefined,
    accessMode: params.get('accessMode') ?? undefined,
    sort: params.get('sort') ?? undefined,
    page: params.get('page') ?? undefined,
    pageSize: params.get('pageSize') ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'invalid_query',
        details: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      },
      { status: 400 }
    );
  }

  try {
    const page = await queryOwnVideos(studioOwnerIds(studio.userId, studio.isAdmin), parsed.data);
    return NextResponse.json(page);
  } catch {
    return NextResponse.json({ error: 'Could not list your videos.' }, { status: 500 });
  }
}
