/**
 * R1Tube API shapes — the phone's copy of the server projections.
 *
 * These mirror `src/lib/r1tube/types.ts` on the web exactly (same field names,
 * same nullability) so a payload parsed here is the payload the web renders.
 * They are declared locally rather than imported across the repo boundary: the
 * mobile app is its own package and must not reach into `src/`.
 *
 * Nothing here is trusted to grant access — `access` is a server verdict, and
 * playback still goes through `/playback`, which re-checks the viewer.
 */

export type VideoStatus =
  | 'draft'
  | 'pending'
  | 'approved'
  | 'published'
  | 'rejected'
  | 'archived';

export type MediaKind = 'hosted' | 'external';
export type AccessMode = 'free' | 'paid';
export type ProcessingState = 'pending' | 'ready' | 'failed';
export type SortOrder = 'newest' | 'popular' | 'price_asc' | 'price_desc';

export type AccessReason =
  | 'allowed_subscription'
  | 'allowed_free'
  | 'allowed_purchase'
  | 'allowed_owner'
  | 'allowed_admin'
  | 'purchase_required'
  | 'not_published'
  | 'unavailable';

export interface AccessVerdict {
  allowed: boolean;
  reason: AccessReason;
}

/** Public student-facing projection from every list + detail route. */
export interface PublicVideo {
  id: string;
  title: string;
  description: string;
  subject: string | null;
  educationLevel: string | null;
  mediaKind: MediaKind;
  /** Only present for external embeds; hosted playback needs `/playback`. */
  externalProvider: string | null;
  externalId: string | null;
  accessMode: AccessMode;
  priceCents: number;
  durationSeconds: number | null;
  viewCount: number;
  likeCount: number;
  dislikeCount: number;
  commentCount: number;
  publishedAt: string | null;
  teacherId: string;
  teacherName: string | null;
  thumbnailUrl: string | null;
  access: AccessVerdict;
  liked?: boolean;
  disliked?: boolean;
  saved?: boolean;
}

/** Studio projection — only present when the viewer owns the video or is admin. */
export interface StudioVideo {
  id: string;
  title: string;
  status: VideoStatus;
  rejectionReason: string | null;
  processingState: ProcessingState;
  viewCount: number;
  eligibleViewCount: number;
  publishedAt: string | null;
}

export interface ChannelInfo {
  teacherId: string;
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  subscriberCount: number;
  videoCount: number;
  subscribed: boolean;
}

export interface HistoryEntry {
  video: PublicVideo;
  watchedAt: string;
  watchSeconds: number;
}

export interface VideoComment {
  id: string;
  videoId: string;
  body: string;
  createdAt: string;
  authorId: string;
  authorName: string | null;
  canDelete: boolean;
}

/** One page of any of the list endpoints. */
export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  hasMore: boolean;
  /** Present only on `/subscriptions` — how many teachers feed the list. */
  teacherCount?: number;
}

export type VideoListPage = Page<PublicVideo>;

/** `GET /api/r1tube/videos/[id]/playback`. */
export type PlaybackInfo =
  | { kind: 'external'; embedUrl: string; reason: AccessReason }
  | { kind: 'hosted'; playbackUrl: string; reason: AccessReason };

export interface VideoDetail {
  video: PublicVideo;
  playable: boolean;
  studio?: StudioVideo;
  isStudio?: boolean;
}

export interface CommentThread {
  comments: VideoComment[];
  canComment: boolean;
}

export interface ReactionState {
  liked: boolean;
  disliked: boolean;
  likeCount: number;
  dislikeCount: number;
}

export interface SubscriptionState {
  subscribed: boolean;
  subscriberCount?: number;
}
