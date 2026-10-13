// ─── R1Tube Studio server helpers ──────────────────────────────────────────
// Everything the creator-workspace API routes need that is bigger than a
// single query: library pagination, dashboard rollups, comment moderation
// listings, channel settings and playlist projections.
//
// Ownership is never taken from the request. Every function here is scoped to
// the authenticated caller's own rows (or an admin acting on their own), and
// the database's RLS is the backstop if a filter is ever missed.

import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAnyRole } from '@/lib/auth/rbac';
import { toStudioVideo, mintThumbnailUrl, mintBucketUrl, rpcErrorResponse } from './server';
import { THUMBNAIL_URL_TTL_SECONDS } from './constants';
import { sanitizeSearchTerm, type StudioListQuery } from './validation';
import type {
  AnalyticsBucket,
  ChannelSettings,
  ChannelSettingsRow,
  PlaylistRow,
  StudioAnalytics,
  StudioOverview,
  StudioPlaylist,
  StudioPlaylistDetail,
  StudioVideo,
  VideoComment,
  VideoRow,
  VideoStatus,
} from './types';
import type { AnalyticsQuery } from './validation';

/** Page size the Studio content table uses when the caller does not pick one. */
export const STUDIO_DEFAULT_PAGE_SIZE = 25;

/** Statuses in lifecycle order — drives the dashboard's count cards. */
export const STUDIO_STATUSES: readonly VideoStatus[] = [
  'draft',
  'pending',
  'approved',
  'published',
  'rejected',
  'archived',
];

export type StudioGuard =
  | { ok: true; userId: string; isAdmin: boolean }
  | { ok: false; response: NextResponse };

/** Teachers (and admins, via the role hierarchy) may open the Studio. */
export async function requireStudio(): Promise<StudioGuard> {
  const auth = await requireAnyRole(['teacher']);
  if (!auth.ok) return { ok: false, response: auth.response };
  return { ok: true, userId: auth.user.id, isAdmin: auth.roles.includes('admin') };
}

export interface StudioVideoPage {
  videos: StudioVideo[];
  counts: Record<string, number>;
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

/**
 * Pure status histogram for the Content tabs. Always includes an `all` key
 * (total library size) plus one key per STUDIO_STATUSES entry — the UI reads
 * `counts.all` for the ALL badge, so omitting it shows 0 even when rows exist.
 */
export function buildStatusHistogram(statuses: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = { all: statuses.length };
  for (const s of STUDIO_STATUSES) counts[s] = 0;
  for (const r of statuses) {
    counts[r] = (counts[r] ?? 0) + 1;
  }
  return counts;
}

/**
 * The creator's own library with search, filters, sorting and pagination.
 * `counts` is always computed over the whole library (unfiltered) so the
 * status tabs keep their badges while a filter is active.
 */
export async function queryOwnVideos(
  ownerIds: string[],
  query: StudioListQuery
): Promise<StudioVideoPage> {
  const supabase = createServerSupabaseClient();
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? STUDIO_DEFAULT_PAGE_SIZE;

  // Status histogram over the whole library, ignoring every other filter, so
  // the content tabs keep their badges while a search or filter is active.
  const { data: allRows } = await supabase
    .from('r1tube_videos')
    .select('status')
    .in('owner_id', ownerIds);
  const counts = buildStatusHistogram(
    ((allRows ?? []) as { status: VideoStatus }[]).map((r) => r.status)
  );

  let filtered = supabase.from('r1tube_videos').select('*', { count: 'exact' });
  filtered =
    ownerIds.length === 1
      ? filtered.eq('owner_id', ownerIds[0])
      : filtered.in('owner_id', ownerIds);

  const q = sanitizeSearchTerm(query.q);
  if (q) filtered = filtered.or(`title.ilike.%${q}%,description.ilike.%${q}%`);
  if (query.status) filtered = filtered.eq('status', query.status);
  if (query.mediaKind) filtered = filtered.eq('media_kind', query.mediaKind);
  if (query.accessMode) filtered = filtered.eq('access_mode', query.accessMode);

  switch (query.sort) {
    case 'oldest':
      filtered = filtered.order('created_at', { ascending: true });
      break;
    case 'views':
      filtered = filtered.order('view_count', { ascending: false });
      break;
    case 'title':
      filtered = filtered.order('title', { ascending: true });
      break;
    case 'published':
      filtered = filtered.order('published_at', { ascending: false, nullsFirst: false });
      break;
    default:
      filtered = filtered.order('updated_at', { ascending: false });
  }

  const { data, error, count } = await filtered.range(
    (page - 1) * pageSize,
    page * pageSize - 1
  );
  if (error) throw error;

  const rows = (data ?? []) as VideoRow[];
  const withThumbs = await Promise.all(
    rows.map(async (row) => ({ row, thumbnailUrl: await mintThumbnailUrl(row) }))
  );
  const videos: StudioVideo[] = withThumbs.map(({ row, thumbnailUrl }) => ({
    ...toStudioVideo(row),
    ...(thumbnailUrl ? { thumbnailUrl } : {}),
  }));

  const total = count ?? rows.length;
  return {
    videos,
    counts,
    total,
    page,
    pageSize,
    hasMore: page * pageSize < total,
  };
}

/** Resolve which owner ids the Studio may read: always the caller's own. */
export function studioOwnerIds(userId: string, isAdmin: boolean): string[] {
  // Admin moderation lives in /api/admin/r1tube/moderation; the Studio itself
  // is a creator workspace, so it never widens to "all rows I can see".
  void isAdmin;
  return [userId];
}

export interface StudioCommentEntry {
  id: string;
  videoId: string;
  videoTitle: string;
  body: string;
  createdAt: string;
  authorId: string;
  authorName: string | null;
}

export interface StudioCommentPage {
  comments: StudioCommentEntry[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

/** Comments left on the caller's own videos, newest first, searchable. */
export async function listStudioComments(
  ownerIds: string[],
  opts: { q?: string; videoId?: string; sort?: 'newest' | 'oldest'; page?: number; pageSize?: number }
): Promise<StudioCommentPage> {
  const supabase = createServerSupabaseClient();
  const page = opts.page ?? 1;
  const pageSize = opts.pageSize ?? STUDIO_DEFAULT_PAGE_SIZE;

  // RLS already hides videos the caller does not own, so this id list is safe
  // to hand back to PostgREST as an explicit scope.
  const { data: own } = await supabase
    .from('r1tube_videos')
    .select('id, title')
    .in('owner_id', ownerIds);
  const titles = new Map<string, string>();
  for (const v of (own ?? []) as { id: string; title: string }[]) titles.set(v.id, v.title);

  if (titles.size === 0) {
    return { comments: [], total: 0, page: 1, pageSize, hasMore: false };
  }

  let query = supabase
    .from('r1tube_comments')
    .select('*', { count: 'exact' })
    .in('video_id', [...titles.keys()]);

  if (opts.videoId && titles.has(opts.videoId)) {
    query = query.eq('video_id', opts.videoId);
  } else if (opts.videoId) {
    // A video that is not theirs: answer with an empty page rather than
    // silently dropping the filter and leaking every other comment.
    return { comments: [], total: 0, page: 1, pageSize, hasMore: false };
  }

  const q = sanitizeSearchTerm(opts.q);
  if (q) query = query.ilike('body', `%${q}%`);

  query =
    opts.sort === 'oldest'
      ? query.order('created_at', { ascending: true })
      : query.order('created_at', { ascending: false });

  const { data, error, count } = await query.range((page - 1) * pageSize, page * pageSize - 1);
  if (error) throw error;

  const rows = (data ?? []) as { id: string; video_id: string; user_id: string; body: string; created_at: string }[];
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

  const comments: StudioCommentEntry[] = rows.map((r) => ({
    id: r.id,
    videoId: r.video_id,
    videoTitle: titles.get(r.video_id) ?? '',
    body: r.body,
    createdAt: r.created_at,
    authorId: r.user_id,
    authorName: names.get(r.user_id) ?? null,
  }));

  const total = count ?? rows.length;
  return { comments, total, page, pageSize, hasMore: page * pageSize < total };
}

// ─── Channel settings ───────────────────────────────────────────────────────

const DEFAULT_CHANNEL_SETTINGS: ChannelSettingsRow = {
  teacher_id: '',
  tagline: '',
  banner_key: null,
  links: [],
  allow_comments: true,
  created_at: '',
  updated_at: '',
};

export async function loadChannelSettings(teacherId: string): Promise<ChannelSettings> {
  const supabase = createServerSupabaseClient();
  const { data } = await supabase
    .from('r1tube_channel_settings')
    .select('*')
    .eq('teacher_id', teacherId)
    .maybeSingle<ChannelSettingsRow>();
  const row = data ?? DEFAULT_CHANNEL_SETTINGS;
  return {
    tagline: row.tagline ?? '',
    bannerUrl: row.banner_key ? await mintBucketUrl(row.banner_key, THUMBNAIL_URL_TTL_SECONDS) : null,
    links: Array.isArray(row.links) ? row.links : [],
    allowComments: row.allow_comments !== false,
    updatedAt: row.updated_at || null,
  };
}

/**
 * Upsert the caller's channel settings. The row is keyed by teacher_id and
 * both the INSERT and UPDATE policies require `teacher_id = auth.uid()`, so
 * there is no path to another creator's channel.
 */
export async function saveChannelSettings(
  teacherId: string,
  input: { tagline: string; links: { label: string; url: string }[]; allowComments: boolean }
): Promise<ChannelSettings> {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('r1tube_channel_settings')
    .upsert(
      {
        teacher_id: teacherId,
        tagline: input.tagline,
        links: input.links,
        allow_comments: input.allowComments,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'teacher_id' }
    )
    .select('*')
    .single<ChannelSettingsRow>();

  if (error || !data) throw error ?? new Error('channel_settings_write_failed');
  return {
    tagline: data.tagline ?? '',
    bannerUrl: data.banner_key ? await mintBucketUrl(data.banner_key, THUMBNAIL_URL_TTL_SECONDS) : null,
    links: Array.isArray(data.links) ? data.links : [],
    allowComments: data.allow_comments !== false,
    updatedAt: data.updated_at || null,
  };
}

// ─── Playlists ──────────────────────────────────────────────────────────────

export function toStudioPlaylist(row: PlaylistRow): StudioPlaylist {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    visibility: row.visibility,
    itemCount: row.item_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function loadPlaylistDetail(
  playlistId: string
): Promise<StudioPlaylistDetail | null> {
  const supabase = createServerSupabaseClient();
  const { data: playlist } = await supabase
    .from('r1tube_playlists')
    .select('*')
    .eq('id', playlistId)
    .maybeSingle<PlaylistRow>();
  if (!playlist) return null;

  const { data: itemRows } = await supabase
    .from('r1tube_playlist_items')
    .select('video_id, position, added_at')
    .eq('playlist_id', playlistId)
    .order('position', { ascending: true });

  const items = itemRows ?? [];
  const videoIds = items.map((i) => i.video_id);
  const meta = new Map<string, { title: string; duration_seconds: number | null; status: VideoStatus }>();
  if (videoIds.length) {
    const { data: vids } = await supabase
      .from('r1tube_videos')
      .select('id, title, duration_seconds, status, thumbnail_key')
      .in('id', videoIds);
    const thumbs = new Map<string, string | null>();
    await Promise.all(
      ((vids ?? []) as { id: string; thumbnail_key: string | null }[]).map(async (v) => {
        thumbs.set(v.id, await mintBucketUrl(v.thumbnail_key, THUMBNAIL_URL_TTL_SECONDS));
      })
    );
    for (const v of (vids ?? []) as { id: string; title: string; duration_seconds: number | null; status: VideoStatus }[]) {
      meta.set(v.id, { title: v.title, duration_seconds: v.duration_seconds, status: v.status });
    }
    return {
      ...toStudioPlaylist(playlist),
      items: items.map((i) => ({
        videoId: i.video_id,
        position: i.position,
        addedAt: i.added_at,
        title: meta.get(i.video_id)?.title ?? '',
        thumbnailUrl: thumbs.get(i.video_id) ?? null,
        durationSeconds: meta.get(i.video_id)?.duration_seconds ?? null,
        status: meta.get(i.video_id)?.status ?? 'draft',
      })),
    };
  }

  return { ...toStudioPlaylist(playlist), items: [] };
}

/** Map the playlist RPC / storage error tokens to HTTP statuses. */
export function playlistErrorResponse(error: { message?: string } | null): NextResponse {
  const mapped = rpcErrorResponse(error, 'Could not update the playlist.');
  if (mapped.status !== 500) return mapped;
  const token = (error?.message ?? '').replace(/^[A-Z0-9]{5}:\s*/, '').split('\n')[0];
  if (token.includes('already_in_playlist')) {
    return NextResponse.json({ error: 'already_in_playlist' }, { status: 409 });
  }
  if (token.includes('playlist_full')) {
    return NextResponse.json({ error: 'playlist_full' }, { status: 409 });
  }
  if (token.includes('invalid_order')) {
    return NextResponse.json({ error: 'invalid_order' }, { status: 400 });
  }
  return mapped;
}

// ─── Dashboard ──────────────────────────────────────────────────────────────

/**
 * One round trip for the Studio home: status histogram, channel totals, the
 * newest uploads, the best-performing published videos and the latest
 * comments. Every number comes from a real row — nothing here is estimated.
 *
 * Subscriber count is unavailable to a plain SELECT (the subscriptions RLS
 * policy only exposes rows where the caller is the subscriber), so it goes
 * through the same SECURITY DEFINER RPC the public channel page already uses.
 */
export async function buildOverview(ownerId: string): Promise<StudioOverview> {
  const supabase = createServerSupabaseClient();

  const counts: Record<string, number> = {};
  for (const s of STUDIO_STATUSES) counts[s] = 0;

  const [videosRes, subsRes] = await Promise.all([
    supabase
      .from('r1tube_videos')
      .select('*')
      .eq('owner_id', ownerId)
      .order('updated_at', { ascending: false })
      .limit(200),
    supabase.rpc('r1tube_partner_status', { p_teacher_id: ownerId }),
  ]);

  const rows = (videosRes.data ?? []) as VideoRow[];
  let totalViews = 0;
  let totalEligible = 0;
  let totalLikes = 0;
  let totalComments = 0;
  for (const r of rows) {
    counts[r.status] = (counts[r.status] ?? 0) + 1;
    totalViews += r.view_count ?? 0;
    totalEligible += r.eligible_view_count ?? 0;
    totalLikes += r.like_count ?? 0;
    totalComments += r.comment_count ?? 0;
  }

  const withThumbs = await Promise.all(
    rows.map(async (row) => ({ row, thumbnailUrl: await mintThumbnailUrl(row) }))
  );
  const projected = withThumbs.map(({ row, thumbnailUrl }) => ({
    ...toStudioVideo(row),
    ...(thumbnailUrl ? { thumbnailUrl } : {}),
  }));

  const recentVideos = projected.slice(0, 6);
  const topVideos = projected
    .filter((v) => v.status === 'published')
    .sort((a, b) => b.viewCount - a.viewCount)
    .slice(0, 5);

  const partner = subsRes.error
    ? null
    : ((subsRes.data as { subscribers?: number } | null) ?? null);
  const subscribers = partner ? Number(partner.subscribers ?? 0) || 0 : null;

  const { comments } = await listStudioComments([ownerId], { page: 1, pageSize: 6 });

  return {
    counts: counts as Record<VideoStatus, number>,
    totalVideos: rows.length,
    totalViews,
    totalEligibleViews: totalEligible,
    totalLikes,
    totalComments,
    subscribers,
    recentVideos,
    topVideos,
    recentComments: comments.map((c) => ({
      id: c.id,
      videoId: c.videoId,
      body: c.body,
      createdAt: c.createdAt,
      authorId: c.authorId,
      authorName: c.authorName,
      canDelete: true, // the caller owns every video in this listing
    })),
  };
}

// ─── Analytics ──────────────────────────────────────────────────────────────

interface AnalyticsRpcBucket {
  day: string;
  views: number;
  qualified_views: number;
  watch_seconds: number;
  unique_viewers: number;
}

interface AnalyticsRpcPayload {
  from: string;
  to: string;
  daily: AnalyticsRpcBucket[];
  videos: { video_id: string; views: number; qualified_views: number; watch_seconds: number; unique_viewers: number }[];
  totals: { views: number; qualified_views: number; watch_seconds: number; unique_viewers: number };
}

function toIsoDay(value: string | null | undefined): string | null {
  if (!value) return null;
  const d = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

function shiftIsoDay(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Views-over-time for one creator (optionally narrowed to one video), plus the
 * immediately preceding window of equal length so the UI can show a real
 * comparison. All aggregation happens inside Postgres; only rolled-up numbers
 * cross the boundary — never `viewer_id`.
 */
export async function buildAnalytics(
  ownerId: string,
  query: AnalyticsQuery
): Promise<StudioAnalytics> {
  const supabase = createServerSupabaseClient();
  const days = Math.min(Math.max(query.days ?? 28, 1), 365);
  const to = toIsoDay(query.to) ?? new Date().toISOString().slice(0, 10);
  const from = shiftIsoDay(to, -(days - 1));
  const prevTo = shiftIsoDay(from, -1);
  const prevFrom = shiftIsoDay(prevTo, -(days - 1));

  const call = async (pFrom: string, pTo: string) => {
    const { data, error } = await supabase.rpc('r1tube_channel_analytics', {
      p_teacher_id: ownerId,
      p_from: pFrom,
      p_to: pTo,
      p_video_id: query.videoId ?? null,
    });
    if (error) throw error;
    return (data ?? null) as AnalyticsRpcPayload | null;
  };

  const [current, previous] = await Promise.all([call(from, to), call(prevFrom, prevTo)]);

  const daily: AnalyticsBucket[] = (current?.daily ?? []).map((b) => ({
    day: String(b.day).slice(0, 10),
    views: Number(b.views) || 0,
    qualifiedViews: Number(b.qualified_views) || 0,
    watchSeconds: Number(b.watch_seconds) || 0,
    uniqueViewers: Number(b.unique_viewers) || 0,
  }));

  return {
    from: current?.from ?? from,
    to: current?.to ?? to,
    daily,
    videos: (current?.videos ?? []).map((v) => ({
      videoId: v.video_id,
      views: Number(v.views) || 0,
      qualifiedViews: Number(v.qualified_views) || 0,
      watchSeconds: Number(v.watch_seconds) || 0,
      uniqueViewers: Number(v.unique_viewers) || 0,
    })),
    totals: {
      views: Number(current?.totals?.views) || 0,
      qualifiedViews: Number(current?.totals?.qualified_views) || 0,
      watchSeconds: Number(current?.totals?.watch_seconds) || 0,
      uniqueViewers: Number(current?.totals?.unique_viewers) || 0,
    },
    previous: previous
      ? {
          from: previous.from ?? prevFrom,
          to: previous.to ?? prevTo,
          totals: {
            views: Number(previous.totals?.views) || 0,
            qualifiedViews: Number(previous.totals?.qualified_views) || 0,
            watchSeconds: Number(previous.totals?.watch_seconds) || 0,
            uniqueViewers: Number(previous.totals?.unique_viewers) || 0,
          },
        }
      : null,
  };
}

/** Percentage change between two totals; `null` when there is no baseline. */
export function deltaPercent(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || previous === 0) return null;
  return ((current - previous) / previous) * 100;
}
