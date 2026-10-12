// ─── R1Tube shared types ────────────────────────────────────────────────────
// Row shapes mirror `supabase/migrations/20261010000001_r1tube.sql`. The
// server never trusts the client with these: status, owner_id and counters are
// written only through SECURITY DEFINER functions.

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

export type PurchaseStatus = 'pending' | 'completed' | 'failed' | 'cancelled' | 'refunded';

export type EligibilityState =
  | 'not_eligible'
  | 'pending_review'
  | 'eligible'
  | 'approved'
  | 'suspended';

export type EarningsStatus = 'calculated' | 'pending_approval' | 'approved' | 'paid' | 'void';

export type ModerationAction =
  | 'approve'
  | 'publish'
  | 'reject'
  | 'request_changes'
  | 'unpublish'
  | 'archive'
  | 'restore';

/** Row as returned by PostgREST (snake_case) for the API layer. */
export interface VideoRow {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  subject: string | null;
  education_level: string | null;
  thumbnail_key: string | null;
  media_kind: MediaKind;
  storage_key: string | null;
  external_provider: string | null;
  external_id: string | null;
  status: VideoStatus;
  rejection_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  published_at: string | null;
  access_mode: AccessMode;
  price_cents: number;
  duration_seconds: number | null;
  processing_state: ProcessingState;
  view_count: number;
  eligible_view_count: number;
  like_count: number;
  dislike_count: number;
  comment_count: number;
  created_at: string;
  updated_at: string;
}

export interface CommentRow {
  id: string;
  video_id: string;
  user_id: string;
  body: string;
  created_at: string;
}

/** Comment with the author's display info resolved server-side. */
export interface VideoComment {
  id: string;
  videoId: string;
  body: string;
  createdAt: string;
  authorId: string;
  authorName: string | null;
  /** True when the caller may delete this comment (author, owner, admin). */
  canDelete: boolean;
}

export interface PurchaseRow {
  id: string;
  video_id: string;
  user_id: string;
  amount_cents: number;
  currency: string;
  status: PurchaseStatus;
  provider: string | null;
  provider_reference: string | null;
  idempotency_key: string;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  refunded_at: string | null;
}

export interface ViewEventRow {
  id: string;
  video_id: string;
  viewer_id: string;
  view_day: string;
  watch_seconds: number;
  qualified: boolean;
  media_kind: MediaKind;
  created_at: string;
}

export interface RewardPolicyRow {
  id: string;
  rate_cents_per_1000_views: number;
  budget_cents_per_month: number | null;
  effective_from: string;
  effective_to: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
}

export interface EarningRow {
  id: string;
  teacher_id: string;
  period_start: string;
  period_end: string;
  eligible_views: number;
  rate_cents_per_1000_views: number;
  amount_cents: number;
  policy_id: string | null;
  status: EarningsStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ModerationEventRow {
  id: string;
  video_id: string;
  actor_id: string;
  action: string;
  from_status: string;
  to_status: string;
  reason: string | null;
  created_at: string;
}

/** Public student-facing projection — moderation notes are never included. */
export interface PublicVideo {
  id: string;
  title: string;
  description: string;
  subject: string | null;
  educationLevel: string | null;
  mediaKind: MediaKind;
  /** Only present for external embeds; hosted playback needs the playback route. */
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
  /** Server-resolved for the current viewer. */
  access: AccessVerdict;
  /** Server-resolved personal-library flags (false when signed out). */
  liked?: boolean;
  disliked?: boolean;
  saved?: boolean;
}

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

/** Studio projection for the owning teacher. */
export interface StudioVideo {
  id: string;
  title: string;
  description: string;
  subject: string | null;
  educationLevel: string | null;
  mediaKind: MediaKind;
  externalProvider: string | null;
  externalId: string | null;
  status: VideoStatus;
  rejectionReason: string | null;
  reviewedAt: string | null;
  publishedAt: string | null;
  accessMode: AccessMode;
  priceCents: number;
  durationSeconds: number | null;
  processingState: ProcessingState;
  viewCount: number;
  eligibleViewCount: number;
  likeCount: number;
  dislikeCount: number;
  commentCount: number;
  createdAt: string;
  updatedAt: string;
}

/** Public channel header for /r1tube/channel/[id]. */
export interface ChannelInfo {
  teacherId: string;
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  subscriberCount: number;
  videoCount: number;
  subscribed: boolean;
}

/** One entry in the personal History feed. */
export interface HistoryEntry {
  video: PublicVideo;
  watchedAt: string;
  watchSeconds: number;
}

export interface PartnerStatus {
  teacherId: string;
  subscribers: number;
  eligibleViews: number;
  subscriberThreshold: number;
  viewThreshold: number;
  subscribersMet: boolean;
  viewsMet: boolean;
  thresholdsMet: boolean;
  state: EligibilityState;
}

// ─── Studio (v1.1.1) ────────────────────────────────────────────────────────

/** One external link on the public channel header. */
export interface ChannelLink {
  label: string;
  url: string;
}

/** Row shape for `r1tube_channel_settings`. */
export interface ChannelSettingsRow {
  teacher_id: string;
  tagline: string;
  banner_key: string | null;
  links: ChannelLink[];
  allow_comments: boolean;
  created_at: string;
  updated_at: string;
}

export interface ChannelSettings {
  tagline: string;
  bannerUrl: string | null;
  links: ChannelLink[];
  allowComments: boolean;
  updatedAt: string | null;
}

export type PlaylistVisibility = 'private' | 'public';

export interface PlaylistRow {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  visibility: PlaylistVisibility;
  item_count: number;
  created_at: string;
  updated_at: string;
}

export interface PlaylistItemRow {
  playlist_id: string;
  video_id: string;
  position: number;
  added_at: string;
}

export interface StudioPlaylist {
  id: string;
  title: string;
  description: string;
  visibility: PlaylistVisibility;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface StudioPlaylistDetail extends StudioPlaylist {
  items: { videoId: string; position: number; addedAt: string; title: string; thumbnailUrl: string | null; durationSeconds: number | null; status: VideoStatus }[];
}

/** Status histogram + rolling totals for the Studio dashboard. */
export interface StudioOverview {
  counts: Record<VideoStatus, number>;
  totalVideos: number;
  totalViews: number;
  totalEligibleViews: number;
  totalLikes: number;
  totalComments: number;
  /** `null` when the subscriber RPC is unavailable — never faked as 0. */
  subscribers: number | null;
  recentVideos: StudioVideo[];
  topVideos: StudioVideo[];
  recentComments: VideoComment[];
}

export interface AnalyticsBucket {
  day: string;
  views: number;
  qualifiedViews: number;
  watchSeconds: number;
  uniqueViewers: number;
}

export interface AnalyticsVideoTotals {
  videoId: string;
  views: number;
  qualifiedViews: number;
  watchSeconds: number;
  uniqueViewers: number;
}

export interface StudioAnalytics {
  from: string;
  to: string;
  daily: AnalyticsBucket[];
  videos: AnalyticsVideoTotals[];
  totals: {
    views: number;
    qualifiedViews: number;
    watchSeconds: number;
    uniqueViewers: number;
  };
  /** Same metrics for the immediately preceding window of equal length. */
  previous: {
    from: string;
    to: string;
    totals: StudioAnalytics['totals'];
  } | null;
}
