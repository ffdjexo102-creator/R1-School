import { describe, expect, it } from 'vitest';
import { validateZoomLink, resolveZooms, buildSummaryOverview, type ZoomLink } from './zooms';

describe('validateZoomLink', () => {
  it('rejects missing fields and bad types', () => {
    expect(validateZoomLink({ presentationId: '', sourceSlideId: 's1', targetId: 's2', type: 'slide' }).ok).toBe(false);
    expect(validateZoomLink({ presentationId: 'p', sourceSlideId: 's1', targetId: 's2', type: 'nope' as never }).ok).toBe(false);
    expect(validateZoomLink({ presentationId: 'p', sourceSlideId: 's1', targetId: 'p', type: 'summary' }).ok).toBe(true);
  });
});

describe('resolveZooms', () => {
  const link = (over: Partial<ZoomLink> = {}): ZoomLink => ({
    id: 'z1',
    presentationId: 'p1',
    sourceSlideId: 's1',
    type: 'slide',
    targetId: 's3',
    createdAt: '2026-11-07T00:00:00Z',
    ...over,
  });

  it('resolves live targets', () => {
    const [r] = resolveZooms([link()], ['s1', 's2', 's3']);
    expect(r.broken).toBe(false);
    expect(r.targetSlideId).toBe('s3');
  });

  it('flags deleted targets as broken (after reorder/delete)', () => {
    const [r] = resolveZooms([link()], ['s1', 's2']); // s3 deleted
    expect(r.broken).toBe(true);
    expect(r.reason).toMatch(/no longer exists/);
  });

  it('summary zooms point at the presentation, never break on reorder', () => {
    const [r] = resolveZooms([link({ type: 'summary', targetId: 'p1' })], ['s2', 's1', 's3']);
    expect(r.broken).toBe(false);
    expect(r.targetSlideId).toBe('s2'); // first live slide
  });
});

describe('buildSummaryOverview', () => {
  it('groups targets into cards, skipping broken ones', () => {
    const links: ZoomLink[] = [
      { id: 'a', presentationId: 'p', sourceSlideId: 's1', type: 'section', targetId: 's2', sectionTitle: 'Chapter 1', createdAt: '' },
      { id: 'b', presentationId: 'p', sourceSlideId: 's1', type: 'slide', targetId: 's3', createdAt: '' },
      { id: 'c', presentationId: 'p', sourceSlideId: 's1', type: 'slide', targetId: 's9', createdAt: '' }, // deleted
    ];
    const cards = buildSummaryOverview(links, [
      { id: 's1', name: 'Title' },
      { id: 's2', name: 'Intro' },
      { id: 's3', name: 'Details' },
    ]);
    expect(cards.length).toBe(2);
    expect(cards[0].title).toBe('Chapter 1');
    expect(cards[1].slideIds).toEqual(['s3']);
  });
});
