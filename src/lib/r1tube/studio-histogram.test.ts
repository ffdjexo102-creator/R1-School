import { describe, expect, it } from 'vitest';
import { buildStatusHistogram, STUDIO_STATUSES } from './studio';

/**
 * Regression — Content tab "ALL" badge showed 0 whenever the library was
 * non-empty because the server histogram never set `counts.all` (only the
 * per-status keys). The UI reads counts.all for the ALL tab.
 */
describe('buildStatusHistogram', () => {
  it('sets counts.all to the library size, not zero', () => {
    const h = buildStatusHistogram(['draft', 'published', 'published', 'rejected']);
    expect(h.all).toBe(4);
    expect(h.draft).toBe(1);
    expect(h.published).toBe(2);
    expect(h.rejected).toBe(1);
  });

  it('returns all: 0 for an empty library but still has every status key', () => {
    const h = buildStatusHistogram([]);
    expect(h.all).toBe(0);
    for (const s of STUDIO_STATUSES) expect(h[s]).toBe(0);
  });
});
