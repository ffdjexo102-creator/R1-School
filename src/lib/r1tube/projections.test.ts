import { describe, expect, it } from 'vitest';
import { resolvePaidVideoAccess } from './access';
import { toPublicVideo, toStudioVideo } from './server';
import type { VideoRow } from './types';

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
  rejection_reason: 'INTERNAL: teacher flagged in another system',
  reviewed_by: '3f0a9c2e-1111-4222-8333-abcdefabcdef',
  reviewed_at: '2026-10-01T10:00:00Z',
  published_at: '2026-10-02T09:00:00Z',
  access_mode: 'paid',
  price_cents: 500,
  duration_seconds: 600,
  processing_state: 'ready',
  view_count: 1234,
  eligible_view_count: 1100,
  like_count: 5,
  dislike_count: 1,
  comment_count: 2,
  created_at: '2026-09-30T12:00:00Z',
  updated_at: '2026-10-02T09:00:00Z',
};

const allowedFree = resolvePaidVideoAccess({
  planId: 'ULTRA MAX',
  hasPurchase: false,
  isOwner: false,
  isAdmin: false,
  requiredPlanId: 'MAX',
  planRankAscending: ['FREE', 'MAX', 'X-MAX', 'ULTRA MAX'],
});

describe('toPublicVideo', () => {
  it('never leaks moderation internals to students', () => {
    const pub = toPublicVideo(row, 'Mme. Alaoui', 'https://cdn.example/thumb.jpg', allowedFree);
    const serialized = JSON.stringify(pub);
    expect(serialized).not.toContain('rejection_reason');
    expect(serialized).not.toContain('reviewed_by');
    expect(serialized).not.toContain('INTERNAL');
    expect(pub).not.toHaveProperty('rejectionReason');
    expect(pub).not.toHaveProperty('reviewedBy');
    expect(pub).not.toHaveProperty('storageKey');
    expect(pub).not.toHaveProperty('processingState');
  });

  it('carries the access verdict the server resolved', () => {
    const pub = toPublicVideo(row, null, null, {
      allowed: false,
      reason: 'purchase_required',
    });
    expect(pub.access).toEqual({ allowed: false, reason: 'purchase_required' });
    expect(pub.priceCents).toBe(500);
    expect(pub.accessMode).toBe('paid');
  });

  it('exposes external ids only for external media', () => {
    const ext = toPublicVideo(
      { ...row, media_kind: 'external', external_provider: 'youtube', external_id: 'dQw4w9WgXcQ' },
      null,
      null,
      allowedFree
    );
    expect(ext.externalId).toBe('dQw4w9WgXcQ');
    const hosted = toPublicVideo(row, null, null, allowedFree);
    expect(hosted.externalId).toBeNull();
    expect(hosted.externalProvider).toBeNull();
  });
});

describe('toStudioVideo', () => {
  it('keeps status and rejection details for the owner', () => {
    const studio = toStudioVideo(row);
    expect(studio.status).toBe('published');
    expect(studio.rejectionReason).toBe('INTERNAL: teacher flagged in another system');
    expect(studio.eligibleViewCount).toBe(1100);
    expect(studio.processingState).toBe('ready');
  });

  it('never exposes storage internals even to the owner', () => {
    const studio = toStudioVideo(row);
    expect(studio).not.toHaveProperty('storageKey');
    expect(studio).not.toHaveProperty('thumbnailKey');
    expect(studio).not.toHaveProperty('reviewedBy');
    expect(studio).not.toHaveProperty('ownerId');
  });
});
