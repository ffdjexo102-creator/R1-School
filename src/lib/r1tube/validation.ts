// ─── R1Tube request validation (zod) ───────────────────────────────────────
// These schemas run before any database call in every route, and mirror the
// CHECK constraints in 20261010000001_r1tube.sql.

import { z } from 'zod';
import { MAX_PRICE_CENTS, MIN_PRICE_CENTS } from './constants';

const titleSchema = z
  .string()
  .trim()
  .min(3, 'title_too_short')
  .max(180, 'title_too_long');

const descriptionSchema = z
  .string()
  .trim()
  .max(5000, 'description_too_long')
  .default('');

/** Teacher-set price in cents; must be a whole number inside the 1–10 MAD band. */
export const priceCentsSchema = z
  .number()
  .int('price_must_be_integer')
  .min(MIN_PRICE_CENTS, 'price_below_minimum')
  .max(MAX_PRICE_CENTS, 'price_above_maximum');

export const educationLevelSchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .optional()
  .nullable();

export const subjectSchema = z.string().trim().min(1).max(60).nullable().optional();

export const videoStatusSchema = z.enum([
  'draft',
  'pending',
  'approved',
  'published',
  'rejected',
  'archived',
]);

export const accessModeSchema = z.enum(['free', 'paid']);

export const videoIdSchema = z.string().uuid('invalid_video_id');

/** `POST /api/r1tube/videos` — create a draft/pending video record. */
export const createVideoSchema = z
  .object({
    title: titleSchema,
    description: descriptionSchema,
    subject: subjectSchema,
    educationLevel: educationLevelSchema,
    mediaKind: z.enum(['hosted', 'external']),
    accessMode: accessModeSchema,
    priceCents: priceCentsSchema.optional(),
    /** Required when mediaKind === 'external'. */
    externalUrl: z.string().trim().max(500).optional(),
    /** Required when mediaKind === 'hosted'. */
    durationSeconds: z.number().int().positive().max(24 * 3600).nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.accessMode === 'paid' && value.priceCents === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['priceCents'], message: 'price_required' });
    }
    if (value.mediaKind === 'external' && !value.externalUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['externalUrl'],
        message: 'external_url_required',
      });
    }
  });

export type CreateVideoInput = z.infer<typeof createVideoSchema>;

/** `PATCH /api/r1tube/videos/[id]` — teacher edits their own video's metadata. */
export const updateVideoSchema = z
  .object({
    title: titleSchema.optional(),
    description: descriptionSchema.optional(),
    subject: subjectSchema,
    educationLevel: educationLevelSchema,
    accessMode: accessModeSchema.optional(),
    priceCents: priceCentsSchema.optional(),
    durationSeconds: z.number().int().positive().max(24 * 3600).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'empty_update' });

export type UpdateVideoInput = z.infer<typeof updateVideoSchema>;

/** `POST /api/r1tube/import` — validate an external video URL. */
export const importVideoSchema = z.object({
  url: z.string().trim().min(4).max(500),
});

/** `POST /api/r1tube/videos/[id]/view` — client-reported watch progress. */
export const recordViewSchema = z.object({
  watchSeconds: z.number().min(0).max(24 * 3600),
});

/** `POST /api/r1tube/videos/[id]/purchase` — start a purchase. */
export const purchaseVideoSchema = z.object({
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

/** Pagination shared by the personal-library list endpoints. */
export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).optional(),
  limit: z.coerce.number().int().min(1).max(48).optional(),
});

/** Admin reward-policy form. */
export const rewardPolicySchema = z.object({
  rateCentsPer1000Views: z.number().int().min(1).max(1_000_000),
  budgetCentsPerMonth: z.number().int().min(0).nullable().optional(),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'invalid_date'),
  effectiveTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'invalid_date')
    .nullable()
    .optional(),
  note: z.string().trim().max(300).nullable().optional(),
});

/** Admin moderation action. */
export const moderationSchema = z.object({
  videoId: videoIdSchema,
  action: z.enum(['approve', 'publish', 'reject', 'request_changes', 'unpublish', 'archive', 'restore']),
  reason: z.string().trim().max(500).nullable().optional(),
});

/** Admin earnings review. */
export const earningsReviewSchema = z.object({
  earningId: z.string().uuid('invalid_earning_id'),
  action: z.enum(['approve', 'pay', 'void']),
});

/** Discovery query string. */
export const discoveryQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  subject: z.string().trim().max(60).optional(),
  educationLevel: z.string().trim().max(40).optional(),
  sort: z.enum(['newest', 'popular', 'price_asc', 'price_desc']).optional(),
  page: z.coerce.number().int().min(1).max(1000).optional(),
  limit: z.coerce.number().int().min(1).max(48).optional(),
});

/**
 * Make a user-supplied search term safe to embed in a PostgREST `ilike`
 * filter expression.
 *
 * The term is interpolated into `.or("title.ilike.%<q>%,description.ilike.%<q>%")`,
 * where `,` `(` `)` separate filters and open/close groups — so a query like
 * `x),is_admin(),(y` could alter the filter expression's structure. `%` and
 * `_` are also ILIKE wildcards, letting a single-character query match
 * everything. This strips those characters and bounds the length; the term is
 * still matched literally afterwards.
 */
export function sanitizeSearchTerm(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[,()%_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

// ─── Studio (v1.1.1) ────────────────────────────────────────────────────────

/** `GET /api/r1tube/studio/videos` — the creator's own library. */
export const studioListQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: videoStatusSchema.optional(),
  mediaKind: z.enum(['hosted', 'external']).optional(),
  accessMode: accessModeSchema.optional(),
  sort: z.enum(['recent', 'oldest', 'views', 'title', 'published']).optional(),
  page: z.coerce.number().int().min(1).max(10_000).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});

export type StudioListQuery = z.infer<typeof studioListQuerySchema>;

/** `GET /api/r1tube/studio/analytics` — fixed windows only, matching the UI. */
export const analyticsQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).optional(),
  videoId: z.string().uuid().optional(),
  /** ISO date (YYYY-MM-DD); defaults to today. */
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'invalid_date')
    .optional(),
});

export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;

/** Comment left on one of the creator's videos. */
export const createCommentSchema = z.object({
  body: z.string().trim().min(1, 'comment_empty').max(1000, 'comment_too_long'),
});

/** `GET /api/r1tube/studio/comments`. */
export const studioCommentsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  videoId: z.string().uuid().optional(),
  sort: z.enum(['newest', 'oldest']).optional(),
  page: z.coerce.number().int().min(1).max(10_000).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});

const channelLinkSchema = z.object({
  label: z.string().trim().min(1, 'link_label_required').max(40, 'link_label_too_long'),
  // https-only, no javascript:/data: smuggling, no bare hosts with credentials.
  url: z
    .string()
    .trim()
    .max(300, 'link_url_too_long')
    .refine(
      (v) => {
        try {
          const u = new URL(v);
          return u.protocol === 'https:' && !u.username && !u.password && !!u.hostname;
        } catch {
          return false;
        }
      },
      { message: 'link_url_invalid' }
    ),
});

/** `PUT /api/r1tube/studio/channel`. */
export const updateChannelSchema = z.object({
  tagline: z.string().trim().max(160, 'tagline_too_long').default(''),
  links: z.array(channelLinkSchema).max(6, 'too_many_links').default([]),
  allowComments: z.boolean().default(true),
});

export type UpdateChannelInput = z.infer<typeof updateChannelSchema>;

/** `POST /api/r1tube/studio/playlists`. */
export const createPlaylistSchema = z.object({
  title: z.string().trim().min(1, 'title_required').max(120, 'title_too_long'),
  description: z.string().trim().max(1000, 'description_too_long').default(''),
  visibility: z.enum(['private', 'public']).default('private'),
});

export type CreatePlaylistInput = z.infer<typeof createPlaylistSchema>;

/** `PATCH /api/r1tube/studio/playlists/[id]` — every field optional. */
export const updatePlaylistSchema = createPlaylistSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'empty_update' });

/** `POST /api/r1tube/studio/playlists/[id]/items`. */
export const playlistItemSchema = z.object({
  videoId: z.string().uuid('invalid_video_id'),
});

/** `POST /api/r1tube/studio/playlists/[id]/reorder` — complete new order. */
export const reorderPlaylistSchema = z.object({
  videoIds: z.array(z.string().uuid('invalid_video_id')).min(1, 'empty_order').max(200, 'playlist_too_long'),
});
