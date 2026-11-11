import { describe, expect, it } from 'vitest';
import { createPresentation } from './schema';
import type { Presentation } from './schema';
import {
  PUBLIC_SHARE_PATH_PREFIX,
  publicSharePath,
  publicShareUrl,
  publicDocument,
  publicSharing,
} from './sharing';

// The public payload must never carry the secret, its hash, the share row id
// or the owner identity: a link holder learns the content, nothing else.

function shared(): Presentation {
  const doc = createPresentation('Deck');
  return {
    ...doc,
    ownerId: 'owner-1',
    sharing: {
      visibility: 'link',
      linkRole: 'comment',
      token: 'a'.repeat(43),
      tokenHash: 'b'.repeat(64),
      shareId: 'share-row-1',
      revokedAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  };
}

describe('public share payload', () => {
  it('strips the secret, the hash, the share id and the owner', () => {
    const pub = publicDocument(shared());
    expect(pub.ownerId).toBe('');
    expect(pub.sharing?.token).toBeUndefined();
    expect(pub.sharing?.tokenHash).toBeUndefined();
    expect(pub.sharing?.shareId).toBeUndefined();
    expect(pub.sharing?.revokedAt).toBeUndefined();
    // The role and the visibility survive: the viewer needs them.
    expect(pub.sharing?.visibility).toBe('link');
    expect(pub.sharing?.linkRole).toBe('comment');
    expect(pub.title).toBe('Deck');
  });

  it('never exposes the secret through the sharing summary either', () => {
    expect(publicSharing(shared())).toEqual({ visibility: 'link', linkRole: 'comment' });
  });
});

describe('public share URL', () => {
  it('uses the canonical route', () => {
    expect(PUBLIC_SHARE_PATH_PREFIX).toBe('/presentation/share');
    expect(publicSharePath('abc')).toBe('/presentation/share/abc');
    expect(publicSharePath('a/b')).toBe('/presentation/share/a%2Fb');
  });

  it('never hardcodes a deployment hostname', () => {
    const url = publicShareUrl('abc', 'https://example.test');
    expect(url).toBe('https://example.test/presentation/share/abc');
    // A trailing slash on the origin does not double up.
    expect(publicShareUrl('abc', 'https://example.test/')).toBe('https://example.test/presentation/share/abc');
  });
});
