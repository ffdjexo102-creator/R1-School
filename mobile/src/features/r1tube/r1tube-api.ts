/**
 * R1Tube API client — every call goes through the cookie bridge.
 *
 * The R1Tube routes do server-side work the phone cannot reproduce:
 *  - thumbnails and hosted playback live in a private bucket, so the URLs are
 *    service-role signed (`mintThumbnailUrl` / `mintPlaybackUrl`);
 *  - the access verdict is resolved against the viewer's real plan + purchase;
 *  - discovery strips PostgREST metacharacters server-side.
 * Reading Supabase directly would therefore produce broken media and a client
 * that guesses at entitlement, so this module deliberately does not.
 *
 * Auth: `r1Fetch` reconstructs the web session cookie from the current
 * Supabase session, which is exactly what these handlers read.
 */

import { r1Fetch } from '@/features/shared/r1fetch';

import type {
  ChannelInfo,
  CommentThread,
  HistoryEntry,
  Page,
  PlaybackInfo,
  PublicVideo,
  ReactionState,
  SortOrder,
  SubscriptionState,
  VideoComment,
  VideoDetail,
  VideoListPage,
} from './types';

const BASE = '/api/r1tube';

export interface ListVideosParams {
  q?: string;
  subject?: string;
  educationLevel?: string;
  sort?: SortOrder;
  page?: number;
  limit?: number;
  teacherId?: string;
  excludeId?: string;
}

function toListPage(payload: {
  videos?: PublicVideo[];
  page?: number;
  pageSize?: number;
  hasMore?: boolean;
  teacherCount?: number;
}): VideoListPage {
  return {
    items: payload.videos ?? [],
    page: payload.page ?? 1,
    pageSize: payload.pageSize ?? 24,
    hasMore: Boolean(payload.hasMore),
    teacherCount: payload.teacherCount,
  };
}

/** `GET /videos` — published discovery feed with search, filters and paging. */
export async function listVideos(
  params: ListVideosParams = {},
  signal?: AbortSignal,
): Promise<VideoListPage> {
  const payload = await r1Fetch<{
    videos?: PublicVideo[];
    page?: number;
    pageSize?: number;
    hasMore?: boolean;
  }>(`${BASE}/videos`, {
    query: {
      q: params.q?.trim() || undefined,
      subject: params.subject || undefined,
      educationLevel: params.educationLevel || undefined,
      sort: params.sort,
      page: params.page ?? 1,
      limit: params.limit ?? 24,
      teacherId: params.teacherId,
      excludeId: params.excludeId,
    },
    signal,
  });
  return toListPage(payload);
}

/** `GET /videos/[id]` — public projection plus the access verdict. */
export async function getVideo(id: string, signal?: AbortSignal): Promise<VideoDetail> {
  return r1Fetch<VideoDetail>(`${BASE}/videos/${id}`, { signal });
}

/**
 * `GET /videos/[id]/playback` — the only source of a media URL.
 * Throws a 402 `AppError` when the viewer has not paid for a locked video.
 */
export async function getPlayback(id: string, signal?: AbortSignal): Promise<PlaybackInfo> {
  return r1Fetch<PlaybackInfo>(`${BASE}/videos/${id}/playback`, { signal });
}

/** `GET /channels/[id]` — public channel header with live counts. */
export async function getChannel(
  teacherId: string,
  signal?: AbortSignal,
): Promise<ChannelInfo> {
  const payload = await r1Fetch<{ channel: ChannelInfo }>(`${BASE}/channels/${teacherId}`, {
    signal,
  });
  return payload.channel;
}

/** `POST /channels/[id]/subscribe` — toggles and returns the new state. */
export async function toggleSubscription(teacherId: string): Promise<SubscriptionState> {
  return r1Fetch<SubscriptionState>(`${BASE}/channels/${teacherId}/subscribe`, {
    method: 'POST',
  });
}

/** `GET /history` — watch history, one entry per video, newest first. */
export async function getHistory(
  page = 1,
  signal?: AbortSignal,
  limit = 24,
): Promise<Page<HistoryEntry>> {
  const payload = await r1Fetch<{
    entries?: HistoryEntry[];
    page?: number;
    pageSize?: number;
    hasMore?: boolean;
  }>(`${BASE}/history`, { query: { page, limit }, signal });
  return {
    items: payload.entries ?? [],
    page: payload.page ?? page,
    pageSize: payload.pageSize ?? limit,
    hasMore: Boolean(payload.hasMore),
  };
}

/** `GET /liked` — the viewer's liked videos, newest like first. */
export async function getLiked(
  page = 1,
  signal?: AbortSignal,
  limit = 24,
): Promise<VideoListPage> {
  const payload = await r1Fetch<{
    videos?: PublicVideo[];
    page?: number;
    pageSize?: number;
    hasMore?: boolean;
  }>(`${BASE}/liked`, { query: { page, limit }, signal });
  return toListPage(payload);
}

/** `GET /saved` — Watch Later, newest save first. */
export async function getSaved(
  page = 1,
  signal?: AbortSignal,
  limit = 24,
): Promise<VideoListPage> {
  const payload = await r1Fetch<{
    videos?: PublicVideo[];
    page?: number;
    pageSize?: number;
    hasMore?: boolean;
  }>(`${BASE}/saved`, { query: { page, limit }, signal });
  return toListPage(payload);
}

/** `GET /subscriptions` — newest videos from every subscribed teacher. */
export async function getSubscriptions(
  page = 1,
  signal?: AbortSignal,
  limit = 24,
): Promise<VideoListPage> {
  const payload = await r1Fetch<{
    videos?: PublicVideo[];
    page?: number;
    pageSize?: number;
    hasMore?: boolean;
    teacherCount?: number;
  }>(`${BASE}/subscriptions`, { query: { page, limit }, signal });
  return toListPage(payload);
}

/** `GET /videos/[id]/comments` — discussion plus whether posting is allowed. */
export async function getComments(id: string, signal?: AbortSignal): Promise<CommentThread> {
  return r1Fetch<CommentThread>(`${BASE}/videos/${id}/comments`, { signal });
}

/** `POST /videos/[id]/comments` — 201 with the created comment. */
export async function postComment(id: string, body: string): Promise<VideoComment> {
  const payload = await r1Fetch<{ comment: VideoComment }>(`${BASE}/videos/${id}/comments`, {
    method: 'POST',
    body: { body: body.trim() },
  });
  return payload.comment;
}

/** `DELETE /videos/[id]/comments/[commentId]` — author, owner or admin only. */
export async function deleteComment(id: string, commentId: string): Promise<void> {
  await r1Fetch<{ ok: boolean }>(`${BASE}/videos/${id}/comments/${commentId}`, {
    method: 'DELETE',
  });
}

/** `POST /videos/[id]/like` / `.../dislike` — exclusive, idempotent toggle. */
export async function reactToVideo(
  id: string,
  reaction: 'like' | 'dislike',
): Promise<ReactionState> {
  return r1Fetch<ReactionState>(`${BASE}/videos/${id}/${reaction}`, { method: 'POST' });
}

/** `POST /videos/[id]/save` — toggles Watch Later. */
export async function toggleSaved(id: string): Promise<boolean> {
  const payload = await r1Fetch<{ saved: boolean }>(`${BASE}/videos/${id}/save`, {
    method: 'POST',
  });
  return payload.saved;
}

/**
 * `POST /videos/[id]/view` — reports watched seconds. The server decides
 * whether the play qualifies; this is fire-and-forget from the UI's point of
 * view and must never block playback.
 */
export async function recordView(id: string, watchSeconds: number): Promise<void> {
  await r1Fetch<unknown>(`${BASE}/videos/${id}/view`, {
    method: 'POST',
    body: { watchSeconds: Math.max(0, Math.round(watchSeconds)) },
  });
}

/**
 * `POST /videos/[id]/purchase` — currently 503
 * `payment_provider_not_configured`. The screen surfaces that honestly; there
 * is no simulated success path anywhere in the product.
 */
export async function purchaseVideo(id: string): Promise<never> {
  return r1Fetch<never>(`${BASE}/videos/${id}/purchase`, { method: 'POST' });
}
