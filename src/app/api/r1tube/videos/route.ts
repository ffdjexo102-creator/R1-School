import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { requireAnyRole } from '@/lib/auth/rbac';
import { createVideoSchema, discoveryQuerySchema, sanitizeSearchTerm } from '@/lib/r1tube/validation';
import { parseExternalVideoUrl, checkExternalVideo } from '@/lib/r1tube/external-video';
import {
  toStudioVideo,
  resolveViewer,
  projectPublishedVideos,
  dbErrorResponse,
} from '@/lib/r1tube/server';
import { DEFAULT_PAGE_SIZE } from '@/lib/r1tube/constants';
import type { VideoRow } from '@/lib/r1tube/types';

export const runtime = 'nodejs';

/**
 * GET /api/r1tube/videos — public discovery.
 * Only `published` rows are visible here (RLS enforces it even if the query
 * were wrong). Teacher display names come from `profiles` by id, since
 * owner_id references auth.users and cannot be joined by PostgREST.
 */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-discovery',
    limit: 60,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  const rawQ = req.nextUrl.searchParams.get('q') ?? undefined;
  const rawPage = Number(req.nextUrl.searchParams.get('page') ?? '1');
  const params = discoveryQuerySchema.safeParse({
    q: rawQ,
    subject: req.nextUrl.searchParams.get('subject') ?? undefined,
    educationLevel: req.nextUrl.searchParams.get('educationLevel') ?? undefined,
    sort: req.nextUrl.searchParams.get('sort') ?? undefined,
    limit: req.nextUrl.searchParams.get('limit') ?? undefined,
    page: Number.isFinite(rawPage) ? rawPage : 1,
  });
  if (!params.success) {
    return NextResponse.json({ error: 'invalid_query' }, { status: 400 });
  }
  // Strip PostgREST filter metacharacters and ILIKE wildcards from user input
  // before it is interpolated into the `.or(...)` expression below.
  const q = sanitizeSearchTerm(rawQ);
  const { subject, educationLevel, sort, limit } = params.data;
  const page = params.data.page ?? 1;
  const teacherId = req.nextUrl.searchParams.get('teacherId') ?? undefined;
  const excludeId = req.nextUrl.searchParams.get('excludeId') ?? undefined;
  const pageSize = limit ?? DEFAULT_PAGE_SIZE;

  const supabase = createServerSupabaseClient();
  let query = supabase
    .from('r1tube_videos')
    .select('*')
    .eq('status', 'published');

  if (q) query = query.or(`title.ilike.%${q}%,description.ilike.%${q}%`);
  // ilike with no wildcards is a case-insensitive exact match.
  if (subject) query = query.ilike('subject', subject);
  if (educationLevel) query = query.eq('education_level', educationLevel);
  if (teacherId && /^[0-9a-f-]{36}$/i.test(teacherId)) query = query.eq('owner_id', teacherId);
  if (excludeId && /^[0-9a-f-]{36}$/i.test(excludeId)) query = query.neq('id', excludeId);

  if (sort === 'popular') query = query.order('view_count', { ascending: false });
  else if (sort === 'price_asc') query = query.order('price_cents', { ascending: true });
  else if (sort === 'price_desc') query = query.order('price_cents', { ascending: false });
  else query = query.order('published_at', { ascending: false });

  // Fetch one extra row so hasMore is exact — no phantom "Load more" click
  // when the result set is an exact multiple of the page size.
  const { data, error } = await query.range((page - 1) * pageSize, page * pageSize);
  if (error) return NextResponse.json({ error: 'Could not list videos.' }, { status: 500 });

  const all = (data ?? []) as VideoRow[];
  const hasMore = all.length > pageSize;
  const rows = hasMore ? all.slice(0, pageSize) : all;
  const videos = await projectPublishedVideos(rows, viewer.viewer);

  return NextResponse.json({
    videos,
    page,
    pageSize,
    hasMore,
  });
}

/**
 * POST /api/r1tube/videos — teachers create a draft. Status is forced to
 * `draft` and owner to the caller by RLS, so the payload cannot escalate.
 */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const auth = await requireAnyRole(['teacher']);
  if (!auth.ok) return auth.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-create',
    limit: 30,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const parsed = createVideoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'invalid_input', details: parsed.error.issues.map((i) => i.message) },
      { status: 400 }
    );
  }
  const input = parsed.data;

  let externalProvider: string | null = null;
  let externalId: string | null = null;

  if (input.mediaKind === 'external') {
    const external = parseExternalVideoUrl(input.externalUrl);
    if (!external) {
      return NextResponse.json({ error: 'unsupported_external_url' }, { status: 400 });
    }
    const check = await checkExternalVideo(external);
    if (!check.available) {
      return NextResponse.json({ error: `external_video_${check.reason}` }, { status: 400 });
    }
    externalProvider = external.provider;
    externalId = external.id;
  }

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('r1tube_videos')
    .insert({
      owner_id: auth.user.id,
      title: input.title,
      description: input.description,
      subject: input.subject ?? null,
      education_level: input.educationLevel ?? null,
      media_kind: input.mediaKind,
      access_mode: input.accessMode,
      price_cents: input.accessMode === 'paid' ? (input.priceCents ?? 100) : 0,
      duration_seconds: input.durationSeconds ?? null,
      external_provider: externalProvider,
      external_id: externalId,
      processing_state: input.mediaKind === 'external' ? 'ready' : 'pending',
      // status stays 'draft' — RLS WITH CHECK would reject anything else
    })
    .select('*')
    .single<VideoRow>();

  if (error || !data) {
    return dbErrorResponse(error, 'Could not create the video.');
  }
  return NextResponse.json({ video: toStudioVideo(data) }, { status: 201 });
}
