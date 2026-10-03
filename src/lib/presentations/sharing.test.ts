import { describe, expect, it } from 'vitest';
import { createPresentation } from './schema';
import type { Presentation } from './schema';
import {
  appendComment,
  buildComment,
  canComment,
  canEdit,
  canView,
  getSharing,
  isShareRole,
  isValidShareToken,
  newShareToken,
  publicDocument,
  publicSharing,
} from './sharing';

function docWithSharing(sharing: Presentation['sharing']): Presentation {
  const doc = createPresentation('Shared');
  return { ...doc, sharing };
}

describe('link sharing model', () => {
  it('mints unguessable unique tokens', () => {
    const a = newShareToken();
    const b = newShareToken();
    expect(a).toHaveLength(64);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe(b);
  });

  it('defaults to private with no token', () => {
    const s = getSharing(createPresentation('T'));
    expect(s.visibility).toBe('private');
    expect(s.token).toBeUndefined();
    expect(isValidShareToken(createPresentation('T'), 'anything')).toBe(false);
  });

  it('validates tokens only when link sharing is enabled', () => {
    const token = newShareToken();
    const linked = docWithSharing({ visibility: 'link', linkRole: 'view', token, updatedAt: '' });
    expect(isValidShareToken(linked, token)).toBe(true);
    expect(isValidShareToken(linked, `${token}x`)).toBe(false);
    expect(isValidShareToken(linked, '')).toBe(false);
    const priv = docWithSharing({ visibility: 'private', linkRole: 'view', token, updatedAt: '' });
    expect(isValidShareToken(priv, token)).toBe(false);
  });

  it('gates capabilities by role', () => {
    expect(isShareRole('view')).toBe(true);
    expect(isShareRole('owner')).toBe(false);
    expect(canView('view')).toBe(true);
    expect(canComment('view')).toBe(false);
    expect(canComment('comment')).toBe(true);
    expect(canEdit('comment')).toBe(false);
    expect(canEdit('edit')).toBe(true);
  });

  it('strips the secret and owner identity from public payloads', () => {
    const token = newShareToken();
    const doc: Presentation = {
      ...docWithSharing({ visibility: 'link', linkRole: 'comment', token, updatedAt: '' }),
      ownerId: 'owner-1',
    };
    expect(publicSharing(doc)).toEqual({ visibility: 'link', linkRole: 'comment' });
    const pub = publicDocument(doc);
    expect(pub.ownerId).toBe('');
    expect(pub.sharing?.token).toBeUndefined();
    expect(pub.title).toBe(doc.title);
  });

  it('validates comment submissions', () => {
    expect(buildComment({ body: '  ', author: 'A' }, null).error).toBeTruthy();
    expect(buildComment({ body: 'Hi', author: '  ' }, null).error).toBeTruthy();
    const ok = buildComment({ body: ' Nice slide! ', author: 'Sam' }, null);
    expect(ok.error).toBeUndefined();
    expect(ok.comment?.body).toBe('Nice slide!');
    expect(ok.comment?.author).toBe('Sam');
    expect(ok.comment?.id.startsWith('c-')).toBe(true);
    // overlong bodies are trimmed, not rejected
    const long = buildComment({ body: 'x'.repeat(5000), author: 'Sam' }, null);
    expect(long.comment?.body).toHaveLength(2000);
  });

  it('caps stored comments FIFO', () => {
    const many = Array.from({ length: 250 }, (_, i) => ({
      id: `c-${i}`, author: 'A', body: `m${i}`, createdAt: '',
    }));
    const next = appendComment(many, { id: 'c-new', author: 'A', body: 'new', createdAt: '' });
    expect(next).toHaveLength(200);
    expect(next[next.length - 1]?.id).toBe('c-new');
    expect(next[0]?.id).toBe('c-51');
  });
});
