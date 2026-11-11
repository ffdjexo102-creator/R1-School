import { describe, expect, it } from 'vitest';
import { mergePresentationDocuments } from './merge';
import type { Presentation } from './schema';

// Three-way merge of two concurrent revisions of the same deck. The contract
// under test: no change from either side is ever dropped silently — an
// independent change is incorporated, an overlapping change is kept as the
// local copy AND reported so the caller stops instead of overwriting.

function slide(id: string, text: string): Record<string, unknown> {
  return { id, name: text, text };
}

function doc(fields: Record<string, unknown>): Presentation {
  return {
    schemaVersion: 1,
    id: 'pres-1',
    title: 'Deck',
    ownerId: 'user-1',
    metadata: {},
    theme: {},
    settings: {},
    story: '',
    slides: [],
    ...(fields as Record<string, unknown>),
  } as unknown as Presentation;
}

function texts(d: Presentation): string[] {
  return (d.slides as unknown as Array<{ text: string }>).map((s) => s.text);
}

describe('mergePresentationDocuments', () => {
  it('takes the remote slide when only the remote side changed it', () => {
    const base = doc({ slides: [slide('a', 'original')] });
    const ours = doc({ slides: [slide('a', 'original')] });
    const theirs = doc({ slides: [slide('a', 'remote edit')] });

    const r = mergePresentationDocuments(base, ours, theirs);
    expect(texts(r.document)).toEqual(['remote edit']);
    expect(r.conflicts).toHaveLength(0);
    expect(r.incorporatedRemote).toBe(true);
  });

  it('keeps the local slide when only the local side changed it', () => {
    const base = doc({ slides: [slide('a', 'original')] });
    const ours = doc({ slides: [slide('a', 'local edit')] });
    const theirs = doc({ slides: [slide('a', 'original')] });

    const r = mergePresentationDocuments(base, ours, theirs);
    expect(texts(r.document)).toEqual(['local edit']);
    expect(r.conflicts).toHaveLength(0);
    expect(r.incorporatedRemote).toBe(false);
  });

  it('keeps both sides when they edited DIFFERENT slides', () => {
    const base = doc({ slides: [slide('a', 'A'), slide('b', 'B')] });
    const ours = doc({ slides: [slide('a', 'A local'), slide('b', 'B')] });
    const theirs = doc({ slides: [slide('a', 'A'), slide('b', 'B remote')] });

    const r = mergePresentationDocuments(base, ours, theirs);
    expect(texts(r.document)).toEqual(['A local', 'B remote']);
    expect(r.conflicts).toHaveLength(0);
    expect(r.incorporatedRemote).toBe(true);
  });

  it('reports an overlap on the same slide and keeps the local copy', () => {
    const base = doc({ slides: [slide('a', 'original')] });
    const ours = doc({ slides: [slide('a', 'mine')] });
    const theirs = doc({ slides: [slide('a', 'theirs')] });

    const r = mergePresentationDocuments(base, ours, theirs);
    // Local is preserved in the output AND the conflict is surfaced so the
    // caller stops rather than writing either copy over the other.
    expect(texts(r.document)).toEqual(['mine']);
    expect(r.conflicts).toEqual([{ slideId: 'a' }]);
    expect(r.incorporatedRemote).toBe(false);
  });

  it('keeps a slide created locally and one created remotely', () => {
    const base = doc({ slides: [slide('a', 'A')] });
    const ours = doc({ slides: [slide('a', 'A'), slide('new-local', 'L')] });
    const theirs = doc({ slides: [slide('a', 'A'), slide('new-remote', 'R')] });

    const r = mergePresentationDocuments(base, ours, theirs);
    expect(texts(r.document)).toEqual(['A', 'L', 'R']);
    expect(r.conflicts).toHaveLength(0);
    expect(r.incorporatedRemote).toBe(true);
  });

  it('honours a remote deletion of an untouched slide', () => {
    const base = doc({ slides: [slide('a', 'A'), slide('b', 'B')] });
    const ours = doc({ slides: [slide('a', 'A'), slide('b', 'B')] });
    const theirs = doc({ slides: [slide('a', 'A')] });

    const r = mergePresentationDocuments(base, ours, theirs);
    expect(texts(r.document)).toEqual(['A']);
    expect(r.conflicts).toHaveLength(0);
  });

  it('reports a remote deletion of a slide the local side edited', () => {
    const base = doc({ slides: [slide('a', 'A'), slide('b', 'B')] });
    const ours = doc({ slides: [slide('a', 'A'), slide('b', 'B edited')] });
    const theirs = doc({ slides: [slide('a', 'A')] });

    const r = mergePresentationDocuments(base, ours, theirs);
    // Both changed it: the edited local copy survives and the clash is flagged.
    expect(texts(r.document)).toEqual(['A', 'B edited']);
    expect(r.conflicts).toEqual([{ slideId: 'b' }]);
  });

  it('reports a local deletion of a slide the remote side edited', () => {
    const base = doc({ slides: [slide('a', 'A'), slide('b', 'B')] });
    const ours = doc({ slides: [slide('a', 'A')] });
    const theirs = doc({ slides: [slide('a', 'A'), slide('b', 'B remote')] });

    const r = mergePresentationDocuments(base, ours, theirs);
    expect(r.conflicts).toEqual([{ slideId: 'b' }]);
    expect(texts(r.document)).toEqual(['A']);
  });

  it('adopts a deck field only the remote side changed', () => {
    const base = doc({ title: 'Original', slides: [slide('a', 'A')] });
    const ours = doc({ title: 'Original', slides: [slide('a', 'A')] });
    const theirs = doc({ title: 'Renamed remotely', slides: [slide('a', 'A')] });

    const r = mergePresentationDocuments(base, ours, theirs);
    expect(r.document.title).toBe('Renamed remotely');
    expect(r.conflicts).toHaveLength(0);
    expect(r.incorporatedRemote).toBe(true);
  });

  it('keeps the local deck field when both sides changed it, without a conflict flag', () => {
    const base = doc({ title: 'Original', slides: [slide('a', 'A')] });
    const ours = doc({ title: 'Mine', slides: [slide('a', 'A')] });
    const theirs = doc({ title: 'Theirs', slides: [slide('a', 'A')] });

    const r = mergePresentationDocuments(base, ours, theirs);
    expect(r.document.title).toBe('Mine');
    // Deck-level ties resolve in favour of what the user is editing; slides are
    // where conflicts are surfaced.
    expect(r.conflicts).toHaveLength(0);
  });

  it('always takes sharing from the server so the link secret survives', () => {
    const base = doc({
      slides: [slide('a', 'A')],
      sharing: { visibility: 'private', linkRole: 'view', token: 'base-token' },
    });
    const ours = doc({
      slides: [slide('a', 'A')],
      sharing: { visibility: 'private', linkRole: 'view', token: 'stale-client-token' },
    });
    const theirs = doc({
      slides: [slide('a', 'A')],
      sharing: { visibility: 'link', linkRole: 'view', token: 'server-token' },
    });

    const r = mergePresentationDocuments(base, ours, theirs);
    expect((r.document as unknown as Record<string, unknown>).sharing).toEqual({
      visibility: 'link', linkRole: 'view', token: 'server-token',
    });
  });

  it('is pure: neither input is mutated', () => {
    const base = doc({ title: 'Original', slides: [slide('a', 'original')] });
    const ours = doc({ title: 'Mine', slides: [slide('a', 'mine')] });
    const theirs = doc({ title: 'Theirs', slides: [slide('a', 'theirs')] });
    const before = JSON.stringify({ base, ours, theirs });

    const r = mergePresentationDocuments(base, ours, theirs);
    expect(JSON.stringify({ base, ours, theirs })).toBe(before);
    // The result is a new object, not an alias of ours.
    expect(r.document).not.toBe(ours);
  });

  it('reports incorporatedRemote=false when the two sides already agree', () => {
    const base = doc({ title: 'Same', slides: [slide('a', 'A')] });
    const ours = doc({ title: 'Same', slides: [slide('a', 'A')] });
    const theirs = doc({ title: 'Same', slides: [slide('a', 'A')] });

    const r = mergePresentationDocuments(base, ours, theirs);
    expect(r.incorporatedRemote).toBe(false);
    expect(r.conflicts).toHaveLength(0);
  });
});
