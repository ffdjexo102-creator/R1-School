// ─── R1Tube constants ───────────────────────────────────────────────────────
// Single source of truth for every hard limit in the feature. The database
// enforces the same bounds via CHECK constraints (20261010000001_r1tube.sql),
// so these exist for friendly API errors and client-side pre-validation only.

/** Teacher-set video price band, in integer cents (1..10 MAD). */
export const MIN_PRICE_CENTS = 100; // 1.00 MAD
export const MAX_PRICE_CENTS = 1000; // 10.00 MAD

/** Storage ceiling for a hosted video, in bytes (bucket is configured alike). */
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB

/** Storage ceiling for a thumbnail image, in bytes. */
export const MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024; // 5 MB

/** Allowed hosted-video containers (extension → MIME). */
export const VIDEO_EXTENSIONS: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
};

export const ALLOWED_VIDEO_MIME_TYPES = Object.values(VIDEO_EXTENSIONS);

/** Allowed thumbnail image types. */
export const THUMBNAIL_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Partner program thresholds (policy documented in the migration header). */
export const SUBSCRIBER_THRESHOLD = 50_000; // STRICTLY greater than
export const ELIGIBLE_VIEW_THRESHOLD = 5_000_000; // at least

/** How long a minted playback URL stays valid. */
export const PLAYBACK_URL_TTL_SECONDS = 900; // 15 minutes

/** How long minted thumbnail URLs stay valid. */
export const THUMBNAIL_URL_TTL_SECONDS = 3600; // 1 hour

/** Minimum seconds of playback before a view can ever qualify. */
export const MIN_QUALIFYING_SECONDS = 10;

/** A view qualifies once the viewer watched ≥25% of the duration… */
export const QUALIFYING_FRACTION = 0.25;

/** …but never requires more than this many seconds. */
export const MAX_QUALIFYING_SECONDS = 60;

/** Providers allowed for external import. Everything else is rejected. */
export const ALLOWED_EXTERNAL_PROVIDERS = ['youtube'] as const;

/** Pagination ceiling for discovery queries. */
export const MAX_PAGE_SIZE = 48;
export const DEFAULT_PAGE_SIZE = 24;

/** Statuses a student may never see or play. */
export const NON_PUBLIC_STATUSES = ['draft', 'pending', 'approved', 'rejected', 'archived'] as const;
