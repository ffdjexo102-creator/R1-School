import { describe, expect, it } from 'vitest';
import { dbErrorResponse, rpcErrorResponse, toPublicVideo, toStudioVideo } from './server';
import {
  createCommentSchema,
  discoveryQuerySchema,
  pageQuerySchema,
  updateVideoSchema,
} from './validation';
import { resolveFreeVideoAccess } from './access';
import type { VideoRow } from './types';

// ─── Fixtures ───────────────────────────────────────────────────────────────

const row: VideoRow = {
  id: '1f0a9c2e-1111-4222-8333-abcdefabcdef',
  owner_id: '2f0a9c2e-1111-4222-8333-abcdefabcdef',
  title: 'Quadratic equations',
  description: 'Solving by factoring',
  subject: 'Mathematics',
  education_level: 'secondary',
  thumbnail_key: 'videos/1f0a/thumb.jpg',
  media_kind: 'hosted',
  storage_key: 'videos/1f0a/source.mp4',
  external_provider: null,
  external_id: null,
  status: 'published',
  rejection_reason: null,
  reviewed_by: null,
  reviewed_at: null,
  published_at: '2026-10-02T09:00:00Z',
  access_mode: 'free',
  price_cents: 0,
  duration_seconds: 600,
  processing_state: 'ready',
  view_count: 42,
  eligible_view_count: 30,
  like_count: 5,
  dislike_count: 2,
  comment_count: 3,
  created_at: '2026-09-30T12:00:00Z',
  updated_at: '2026-10-02T09:00:00Z',
};

/**
 * Rows written before the engagement-counter columns gained NOT NULL defaults.
 * Widens only those three fields so the projection's `?? 0` fallbacks can be
 * exercised without loosening `VideoRow` itself.
 */
type LegacyCountersRow = Omit<VideoRow, 'like_count' | 'dislike_count' | 'comment_count'> & {
  like_count: number | null;
  dislike_count: number | null;
  comment_count: number | null;
};

const freeAccess = resolveFreeVideoAccess();

// ─── rpcErrorResponse ───────────────────────────────────────────────────────

describe('rpcErrorResponse', () => {
  it('maps every RAISE token to its documented status', () => {
    const cases: [string, number][] = [
      ['not_authenticated', 401],
      ['forbidden', 403],
      ['not_owner', 403],
      ['not_found', 404],
      ['already_purchased', 409],
      ['invalid_state', 409],
      ['invalid_transition', 409],
      ['invalid_watch_seconds', 400],
      ['price_out_of_range', 400],
      ['price_required', 400],
      ['no_media', 400],
      ['reason_required', 400],
      ['unknown_action', 400],
      ['unknown_status', 400],
      ['invalid_period', 400],
      ['period_not_closed', 409],
    ];
    for (const [token, status] of cases) {
      const res = rpcErrorResponse({ message: token }, 'fallback');
      expect(res.status, token).toBe(status);
    }
  });

  it('strips the Postgres P0001 prefix before matching', () => {
    const res = rpcErrorResponse({ message: 'P0001: not_found\nDETAIL: …' }, 'fallback');
    expect(res.status).toBe(404);
  });

  it('falls back to 500 for unknown messages', () => {
    const res = rpcErrorResponse({ message: 'something_else entirely' }, 'fallback');
    expect(res.status).toBe(500);
    const nullRes = rpcErrorResponse(null, 'fallback');
    expect(nullRes.status).toBe(500);
  });
});

// ─── dbErrorResponse ────────────────────────────────────────────────────────

describe('dbErrorResponse', () => {
  it('maps CHECK violations to 400', () => {
    const res = dbErrorResponse({ code: '23514', message: 'new row violates' }, 'bad');
    expect(res.status).toBe(400);
  });

  it('maps FK RESTRICT to 409', () => {
    const res = dbErrorResponse({ code: '23503', message: 'update violates fk' }, 'conflict');
    expect(res.status).toBe(409);
  });

  it('falls back to 500 for anything else', () => {
    expect(dbErrorResponse({ code: 'XX000', message: 'crash' }, 'oops').status).toBe(500);
    expect(dbErrorResponse(null, 'oops').status).toBe(500);
  });
});

// ─── Engagement projections ─────────────────────────────────────────────────

describe('engagement counts in projections', () => {
  it('toPublicVideo carries dislike and comment counts, defaulting to 0', () => {
    const pub = toPublicVideo(row, 'Mme. Alaoui', null, freeAccess);
    expect(pub.dislikeCount).toBe(2);
    expect(pub.commentCount).toBe(3);
    expect(pub.likeCount).toBe(5);

    const legacyRow: LegacyCountersRow = {
      ...row,
      dislike_count: null,
      comment_count: null,
      like_count: null,
    };
    const legacy = toPublicVideo(legacyRow as VideoRow, null, null, freeAccess);
    expect(legacy.dislikeCount).toBe(0);
    expect(legacy.commentCount).toBe(0);
    expect(legacy.likeCount).toBe(0);
  });

  it('toPublicVideo omits personal flags when no viewer context is given', () => {
    const anon = toPublicVideo(row, null, null, freeAccess);
    expect(anon).not.toHaveProperty('liked');
    expect(anon).not.toHaveProperty('disliked');
    expect(anon).not.toHaveProperty('saved');
  });

  it('toPublicVideo reflects viewer flags once provided', () => {
    const pub = toPublicVideo(row, null, null, freeAccess, {
      liked: true,
      disliked: false,
      saved: true,
    });
    expect(pub.liked).toBe(true);
    expect(pub.disliked).toBe(false);
    expect(pub.saved).toBe(true);
  });

  it('toStudioVideo carries the same engagement counts', () => {
    const studio = toStudioVideo(row);
    expect(studio.dislikeCount).toBe(2);
    expect(studio.commentCount).toBe(3);
  });
});

// ─── Comment validation ─────────────────────────────────────────────────────

describe('createCommentSchema', () => {
  it('accepts a normal comment and trims it', () => {
    expect(createCommentSchema.parse({ body: '  Great lesson  ' }).body).toBe('Great lesson');
  });

  it('rejects empty and over-long bodies', () => {
    expect(createCommentSchema.safeParse({ body: '' }).success).toBe(false);
    expect(createCommentSchema.safeParse({ body: '   ' }).success).toBe(false);
    expect(createCommentSchema.safeParse({ body: 'x'.repeat(1001) }).success).toBe(false);
    expect(createCommentSchema.safeParse({ body: 'x'.repeat(1000) }).success).toBe(true);
  });
});

// ─── Pagination ─────────────────────────────────────────────────────────────

describe('pageQuerySchema', () => {
  it('coerces query strings to bounded integers', () => {
    expect(pageQuerySchema.parse({ page: '3' }).page).toBe(3);
    expect(pageQuerySchema.parse({ limit: '12' }).limit).toBe(12);
    expect(pageQuerySchema.parse({}).page).toBeUndefined();
  });

  it('rejects out-of-range values', () => {
    expect(pageQuerySchema.safeParse({ page: '0' }).success).toBe(false);
    expect(pageQuerySchema.safeParse({ limit: '999' }).success).toBe(false);
    expect(pageQuerySchema.safeParse({ page: '-1' }).success).toBe(false);
  });
});

describe('discoveryQuerySchema pagination', () => {
  it('accepts a page number (the old schema silently dropped it)', () => {
    const parsed = discoveryQuerySchema.safeParse({ page: '2', limit: '24' });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.page).toBe(2);
  });

  it('rejects an invalid sort instead of silently defaulting', () => {
    expect(discoveryQuerySchema.safeParse({ sort: 'bogus' }).success).toBe(false);
  });
});

// ─── Update schema ──────────────────────────────────────────────────────────

describe('updateVideoSchema', () => {
  it('accepts a partial metadata patch', () => {
    const parsed = updateVideoSchema.safeParse({ title: 'New title' });
    expect(parsed.success).toBe(true);
  });

  it('accepts accessMode without forcing a price', () => {
    expect(updateVideoSchema.safeParse({ accessMode: 'free' }).success).toBe(true);
    expect(updateVideoSchema.safeParse({ accessMode: 'paid', priceCents: 500 }).success).toBe(true);
    expect(updateVideoSchema.safeParse({ accessMode: 'bogus' }).success).toBe(false);
  });

  // Regression: the Edit form used to send priceCents: 0 when saving a free
  // video; priceCentsSchema rejects 0 (1 MAD floor), so every free save 400'd
  // with price_below_minimum. Free patches must omit the field entirely.
  it('rejects priceCents: 0 (free videos omit the field; server zeroes it)', () => {
    expect(updateVideoSchema.safeParse({ title: 'ok', priceCents: 0 }).success).toBe(false);
    expect(updateVideoSchema.safeParse({ accessMode: 'free' }).success).toBe(true);
  });
});
