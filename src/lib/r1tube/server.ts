// ─── R1Tube server-side orchestration ──────────────────────────────────────
// Shared helpers for every R1Tube API route: viewer context, access
// resolution against real plan + purchase state, signed-URL minting, and the
// row → API projections. Nothing here trusts client-supplied ownership,
// status or entitlement.

import { NextResponse } from 'next/server';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { requireAuth, type RoleName } from '@/lib/auth/rbac';
import { getUserEntitlement } from '@/lib/plans/entitlements';
import { PLANS, type PlanId } from '@/lib/plans/config';
import { resolveVideoAccess, type AccessInput } from './access';
import { PLAYBACK_URL_TTL_SECONDS, THUMBNAIL_URL_TTL_SECONDS } from './constants';
import { buildExternalEmbedUrl } from './external-video';
import type {
  AccessVerdict,
  CommentRow,
  PublicVideo,
  StudioVideo,
  VideoComment,
  VideoRow,
} from './types';

/** Private, policy-free media bucket (service-role only; see migration §3). */
export const R1TUBE_BUCKET = 'r1tube-media';

/** Plan ids ordered cheapest → most expensive (drives rank comparison). */
export const PLAN_RANK_ASCENDING: readonly string[] = Object.values(PLANS)
  .slice()
  .sort((a, b) => a.sortOrder - b.sortOrder)
  .map((p) => p.id);

/** The cheapest plan that unlocks paid videos (MAX, 2000 cents). */
export const CHEAPEST_PAID_PLAN_ID: PlanId = (Object.values(PLANS)
  .filter((p) => p.monthlyCents > 0)
  .sort((a, b) => a.monthlyCents - b.monthlyCents)[0]?.id ?? 'MAX') as PlanId;

export interface ViewerContext {
  userId: string;
  roles: RoleName[];
  /** Effective plan id from the entitlement engine (includes launch trial). */
  planId: string;
  isAdmin: boolean;
}

/** 503 used whenever Supabase Auth is temporarily unreachable. */
export function authUnavailable(): NextResponse {
  return NextResponse.json(
    { error: 'Service temporarily unavailable — please retry' },
    { status: 503 }
  );
}

/**
 * Authenticate + resolve roles and effective plan in one step. Returns a
 * ready-to-return response when authentication fails.
 */
export async function resolveViewer(): Promise<
  { ok: true; viewer: ViewerContext } | { ok: false; response: NextResponse }
> {
  const auth = await requireAuth();
  if (!auth.ok) return { ok: false, response: auth.response };

  const supabase = createServerSupabaseClient();
  let planId: string = 'FREE';
  try {
    const entitlement = await getUserEntitlement(auth.user.id, supabase);
    planId = entitlement.effectivePlan;
  } catch {
    planId = 'FREE'; // fail closed: no entitlement info, no paid access
  }

  return {
    ok: true,
    viewer: {
      userId: auth.user.id,
      roles: auth.roles,
      planId,
      isAdmin: auth.roles.includes('admin'),
    },
  };
}

export type VideoLoadResult =
  | { ok: true; row: VideoRow }
  | { ok: false; status: 404 | 403; code: 'video_not_found' | 'not_owner' };

/** Fetch a video by id for the Studio (owner) routes. Owner or admin only. */
export async function loadOwnedVideo(
  videoId: string,
  viewer: ViewerContext
): Promise<VideoLoadResult> {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('r1tube_videos')
    .select('*')
    .eq('id', videoId)
    .maybeSingle<VideoRow>();

  if (error || !data) return { ok: false, status: 404, code: 'video_not_found' };
  const isOwner = data.owner_id === viewer.userId;
  if (!isOwner && !viewer.isAdmin) return { ok: false, status: 403, code: 'not_owner' };
  return { ok: true, row: data };
}

/**
 * Resolve a viewer's access to a video using real subscription + purchase
 * state (never the client's idea of either).
 */
export async function resolveViewerAccess(
  row: VideoRow,
  viewer: ViewerContext
): Promise<AccessVerdict> {
  const supabase = createServerSupabaseClient();

  let hasPurchase = false;
  if (row.access_mode === 'paid' && row.owner_id !== viewer.userId) {
    const { count } = await supabase
      .from('r1tube_purchases')
      .select('id', { count: 'exact', head: true })
      .eq('video_id', row.id)
      .eq('user_id', viewer.userId)
      .eq('status', 'completed');
    hasPurchase = (count ?? 0) > 0;
  }

  const input: AccessInput = {
    planId: viewer.planId,
    hasPurchase,
    isOwner: row.owner_id === viewer.userId,
    isAdmin: viewer.isAdmin,
    requiredPlanId: CHEAPEST_PAID_PLAN_ID,
    planRankAscending: PLAN_RANK_ASCENDING,
  };

  return resolveVideoAccess(
    { status: row.status, mediaKind: row.media_kind, accessMode: row.access_mode },
    input
  );
}

/**
 * Batch-resolve the signed-in viewer's like/dislike/save flags for a list of
 * videos. RLS restricts these tables to the viewer's own rows, so the select
 * only ever returns what the viewer themselves stored.
 */
export async function resolvePersonalFlags(
  userId: string | null,
  videoIds: string[]
): Promise<Map<string, { liked: boolean; disliked: boolean; saved: boolean }>> {
  const flags = new Map<string, { liked: boolean; disliked: boolean; saved: boolean }>();
  if (!userId || videoIds.length === 0) return flags;

  const supabase = createServerSupabaseClient();
  const [likes, dislikes, saves] = await Promise.all([
    supabase.from('r1tube_likes').select('video_id').eq('user_id', userId).in('video_id', videoIds),
    supabase.from('r1tube_dislikes').select('video_id').eq('user_id', userId).in('video_id', videoIds),
    supabase.from('r1tube_saves').select('video_id').eq('user_id', userId).in('video_id', videoIds),
  ]);

  const entry = (id: string) => {
    const e = flags.get(id) ?? { liked: false, disliked: false, saved: false };
    flags.set(id, e);
    return e;
  };
  for (const row of likes.data ?? []) entry(row.video_id).liked = true;
  for (const row of dislikes.data ?? []) entry(row.video_id).disliked = true;
  for (const row of saves.data ?? []) entry(row.video_id).saved = true;
  return flags;
}

/**
 * Project a page of published rows into full PublicVideo objects: teacher
 * names (profiles has no FK from videos), signed thumbnails, a real access
 * verdict per row, and the viewer's like/save flags. Shared by every list
 * endpoint (discovery, subscriptions, history, liked, saved) so a card can
 * never claim access the playback route would deny.
 */
export async function projectPublishedVideos(
  rows: VideoRow[],
  viewer: ViewerContext
): Promise<PublicVideo[]> {
  const supabase = createServerSupabaseClient();

  const ownerIds = [...new Set(rows.map((r) => r.owner_id))];
  const names = new Map<string, string | null>();
  if (ownerIds.length) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, display_name, username')
      .in('id', ownerIds);
    for (const p of (profiles ?? []) as { id: string; display_name: string | null; username: string | null }[]) {
      names.set(p.id, p.display_name || p.username || null);
    }
  }

  const thumbnails = await Promise.all(rows.map((r) => mintThumbnailUrl(r)));

  // One purchase lookup covers every paid row in the page.
  const paidIds = rows.filter((r) => r.access_mode === 'paid').map((r) => r.id);
  const purchased = new Set<string>();
  if (paidIds.length && viewer.userId && !viewer.isAdmin) {
    const { data: purchases } = await supabase
      .from('r1tube_purchases')
      .select('video_id')
      .eq('user_id', viewer.userId)
      .eq('status', 'completed')
      .in('video_id', paidIds);
    for (const p of purchases ?? []) purchased.add(p.video_id);
  }

  const flags = await resolvePersonalFlags(viewer.userId, rows.map((r) => r.id));

  return rows.map((row, i) => {
    const access = resolveVideoAccess(
      { status: row.status, mediaKind: row.media_kind, accessMode: row.access_mode },
      {
        planId: viewer.planId,
        hasPurchase: purchased.has(row.id),
        isOwner: !!viewer.userId && row.owner_id === viewer.userId,
        isAdmin: viewer.isAdmin,
        requiredPlanId: CHEAPEST_PAID_PLAN_ID,
        planRankAscending: PLAN_RANK_ASCENDING,
      }
    );
    return toPublicVideo(row, names.get(row.owner_id) ?? null, thumbnails[i], access, flags.get(row.id));
  });
}

export function isAllowed(verdict: AccessVerdict): boolean {
  return verdict.allowed;
}

/**
 * Project a page of comment rows for the watch page: resolve author display
 * names from `profiles` and compute `canDelete` server-side from the rules in
 * the comments RLS policy (author, video owner, admin).
 */
export async function projectVideoComments(
  video: VideoRow,
  viewer: ViewerContext
): Promise<VideoComment[]> {
  const supabase = createServerSupabaseClient();
  const { data } = await supabase
    .from('r1tube_comments')
    .select('*')
    .eq('video_id', video.id)
    .order('created_at', { ascending: false })
    .limit(200);
  const rows = (data ?? []) as CommentRow[];

  const authorIds = [...new Set(rows.map((r) => r.user_id))];
  const names = new Map<string, string | null>();
  if (authorIds.length) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, display_name, username')
      .in('id', authorIds);
    for (const p of (profiles ?? []) as { id: string; display_name: string | null; username: string | null }[]) {
      names.set(p.id, p.display_name || p.username || null);
    }
  }

  return rows.map((r) => ({
    id: r.id,
    videoId: r.video_id,
    body: r.body,
    createdAt: r.created_at,
    authorId: r.user_id,
    authorName: names.get(r.user_id) ?? null,
    canDelete:
      viewer.isAdmin || r.user_id === viewer.userId || video.owner_id === viewer.userId,
  }));
}

/** Signed URL for a hosted video source. Caller must have verified access. */
export async function mintPlaybackUrl(row: VideoRow): Promise<string | null> {
  if (row.media_kind !== 'hosted' || !row.storage_key) return null;
  return mintBucketUrl(row.storage_key, PLAYBACK_URL_TTL_SECONDS);
}

/**
 * Signed URL for any object in the private media bucket. The bucket has no
 * public policies, so every read path must go through here (service role).
 */
export async function mintBucketUrl(key: string | null, ttlSeconds: number): Promise<string | null> {
  if (!key) return null;
  const supabase = createServiceSupabaseClient();
  const { data, error } = await supabase.storage.from(R1TUBE_BUCKET).createSignedUrl(key, ttlSeconds);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

/** Signed URL for a hosted thumbnail, or null when there is none. */
export async function mintThumbnailUrl(row: VideoRow): Promise<string | null> {
  if (!row.thumbnail_key) return null;
  // External thumbnails are hot-linked provider URLs, not bucket objects.
  if (row.thumbnail_key.startsWith('http')) return row.thumbnail_key;
  return mintBucketUrl(row.thumbnail_key, THUMBNAIL_URL_TTL_SECONDS);
}

/** Embed URL for external videos (built from the validated provider id). */
export function externalEmbedUrlFor(row: VideoRow): string | null {
  if (row.media_kind !== 'external' || !row.external_id || !row.external_provider) return null;
  return buildExternalEmbedUrl({
    provider: row.external_provider as 'youtube',
    id: row.external_id,
  });
}

/** Student-facing projection. Moderation notes never leave the server. */
export function toPublicVideo(
  row: VideoRow,
  teacherName: string | null,
  thumbnailUrl: string | null,
  access: AccessVerdict,
  personal?: { liked?: boolean; disliked?: boolean; saved?: boolean }
): PublicVideo {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    subject: row.subject,
    educationLevel: row.education_level,
    mediaKind: row.media_kind,
    externalProvider: row.media_kind === 'external' ? row.external_provider : null,
    externalId: row.media_kind === 'external' ? row.external_id : null,
    accessMode: row.access_mode,
    priceCents: row.price_cents,
    durationSeconds: row.duration_seconds,
    viewCount: row.view_count,
    likeCount: row.like_count ?? 0,
    dislikeCount: row.dislike_count ?? 0,
    commentCount: row.comment_count ?? 0,
    publishedAt: row.published_at,
    teacherId: row.owner_id,
    teacherName,
    thumbnailUrl,
    access,
    ...(personal
      ? { liked: !!personal.liked, disliked: !!personal.disliked, saved: !!personal.saved }
      : {}),
  };
}

/** Teacher Studio projection — includes status and rejection reasons. */
export function toStudioVideo(row: VideoRow): StudioVideo {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    subject: row.subject,
    educationLevel: row.education_level,
    mediaKind: row.media_kind,
    externalProvider: row.external_provider,
    externalId: row.external_id,
    status: row.status,
    rejectionReason: row.rejection_reason,
    reviewedAt: row.reviewed_at,
    publishedAt: row.published_at,
    accessMode: row.access_mode,
    priceCents: row.price_cents,
    durationSeconds: row.duration_seconds,
    processingState: row.processing_state,
    viewCount: row.view_count,
    eligibleViewCount: row.eligible_view_count,
    likeCount: row.like_count ?? 0,
    dislikeCount: row.dislike_count ?? 0,
    commentCount: row.comment_count ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Friendly error + correct HTTP status for a failed RPC. The tokens are the
 * exact `RAISE EXCEPTION` messages in the migration SQL — anything unknown
 * falls through to 500 so genuinely unexpected failures stay visible.
 */
export function rpcErrorResponse(error: { message?: string } | null, fallback: string) {
  const msg = error?.message ?? '';
  // Strip the Postgres "P0001: " prefix that raise messages carry.
  const token = msg.replace(/^[A-Z0-9]{5}:\s*/, '').split('\n')[0].trim();
  const statusFor: Record<string, number> = {
    not_authenticated: 401,
    forbidden: 403,
    not_owner: 403,
    not_found: 404,
    already_purchased: 409,
    invalid_state: 409,
    invalid_transition: 409,
    reward_policy_window_overlap: 409,
    budget_exceeded: 409,
    monthly_budget_exceeded: 409,
    thresholds_not_met: 409,
    invalid_watch_seconds: 400,
    price_out_of_range: 400,
    price_required: 400,
    no_media: 400,
    media_required: 400,
    processing_incomplete: 400,
    reason_required: 400,
    unknown_action: 400,
    unknown_status: 400,
    invalid_period: 400,
    period_not_closed: 409,
  };
  for (const [key, status] of Object.entries(statusFor)) {
    if (token.includes(key)) {
      return NextResponse.json({ error: key }, { status });
    }
  }
  return NextResponse.json({ error: fallback }, { status: 500 });
}

/** Map a PostgREST error to a sane status: CHECK/RBAC violations are the
 * caller's fault (400), FK RESTRICT on a financial row is a conflict (409). */
export function dbErrorResponse(
  error: { code?: string; message?: string } | null,
  fallback: string
): NextResponse {
  if (error?.code === '23514') {
    return NextResponse.json({ error: 'invalid_input', message: fallback }, { status: 400 });
  }
  if (error?.code === '23503') {
    return NextResponse.json({ error: 'video_has_history', message: fallback }, { status: 409 });
  }
  return NextResponse.json({ error: fallback }, { status: 500 });
}
