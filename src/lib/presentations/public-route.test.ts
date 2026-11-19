import { describe, expect, it } from 'vitest';
import { PUBLIC_SHARE_PATH_PREFIXES, isPublicSharePath } from './public-route';

// A public presentation share link is a capability URL. These paths must stay
// anonymous forever, and the predicate that decides that must never widen by
// accident (e.g. `/s` must not swallow `/settings` or `/studio`).

describe('public share path predicate', () => {
  it('matches the canonical public route', () => {
    expect(isPublicSharePath('/presentation/share/abc123')).toBe(true);
    expect(isPublicSharePath('/presentation/share/abc123/')).toBe(true);
    expect(isPublicSharePath('/presentation/share')).toBe(true);
  });

  it('matches the legacy short link', () => {
    expect(isPublicSharePath('/s/abc123')).toBe(true);
    expect(isPublicSharePath('/s')).toBe(true);
  });

  it('ignores the query string and hash', () => {
    expect(isPublicSharePath('/presentation/share/abc?x=1')).toBe(true);
    expect(isPublicSharePath('/s/abc#slide')).toBe(true);
  });

  it('never matches a neighbouring path', () => {
    // The '/s' prefix must match on a path-segment boundary only.
    expect(isPublicSharePath('/settings')).toBe(false);
    expect(isPublicSharePath('/studio')).toBe(false);
    expect(isPublicSharePath('/s-anything')).toBe(false);
    expect(isPublicSharePath('/presentation')).toBe(false);
    expect(isPublicSharePath('/presentations')).toBe(false);
    expect(isPublicSharePath('/presentation/share-secret')).toBe(false);
    expect(isPublicSharePath('/dashboard')).toBe(false);
    expect(isPublicSharePath('/')).toBe(false);
  });

  it('handles empty and missing input', () => {
    expect(isPublicSharePath('')).toBe(false);
    expect(isPublicSharePath(null)).toBe(false);
    expect(isPublicSharePath(undefined)).toBe(false);
  });

  it('exposes only the two known public prefixes', () => {
    expect([...PUBLIC_SHARE_PATH_PREFIXES]).toEqual(['/presentation/share', '/s']);
  });
});
