/**
 * Deck mutation model — the pure state layer under the slide editor.
 *
 * Every function here is immutable and total, so the property worth pinning is
 * that a stray tap can never corrupt a deck: invalid targets, moves past either
 * end, and deleting the last slide all leave the document untouched.
 */

import { describe, expect, it } from '@jest/globals';

import type { DeckDocument, Slide } from '../deck-api';
import {
  addSlide,
  canDeleteSlide,
  deleteSlide,
  deleteSlides,
  duplicateSlide,
  findSlide,
  moveSlide,
  nextVisibleIndex,
  previousVisibleIndex,
  renameSlide,
  reorderSlideToIndex,
  setBackground,
  setSlideNotes,
  setSlideSource,
  slideCount,
  slideIndex,
  slidesOf,
  toggleHidden,
  setTitle,
  visibleSlides,
} from '../deck';

function slide(id: string, extra: Partial<Slide> = {}): Slide {
  return { id, source: { html: `<p>${id}</p>`, css: '', js: '' }, ...extra };
}

function deck(slides: Slide[], title = 'Deck'): DeckDocument {
  return { schemaVersion: 1, id: 'deck-1', title, ownerId: 'user-1', slides };
}

const three = () => deck([slide('a'), slide('b'), slide('c')]);

describe('reads', () => {
  it('tolerates a document with no slides array (server-created decks start empty)', () => {
    const bare = { schemaVersion: 1, id: 'd', title: 'T', ownerId: 'u' } as DeckDocument;
    expect(slidesOf(bare)).toEqual([]);
    expect(slideCount(bare)).toBe(0);
    expect(slidesOf(null)).toEqual([]);
  });

  it('finds slides and their indexes', () => {
    expect(findSlide(three(), 'b')?.id).toBe('b');
    expect(findSlide(three(), 'missing')).toBeNull();
    expect(slideIndex(three(), 'c')).toBe(2);
    expect(slideIndex(three(), 'missing')).toBe(-1);
  });
});

describe('mutations are immutable', () => {
  it('renaming returns a new document and leaves the original untouched', () => {
    const original = three();
    const next = renameSlide(original, 'b', 'Intro');

    expect(next).not.toBe(original);
    expect(next.slides).not.toBe(original.slides);
    expect(original.slides[1].name).toBeUndefined();
    expect(next.slides[1].name).toBe('Intro');
    expect(slideIndex(next, 'a')).toBe(0);
  });

  it('returns the same reference when the target does not exist', () => {
    const original = three();
    expect(renameSlide(original, 'zz', 'x')).toBe(original);
    expect(setSlideNotes(original, 'zz', 'n')).toBe(original);
    expect(setSlideSource(original, 'zz', { html: '' })).toBe(original);
    expect(toggleHidden(original, 'zz')).toBe(original);
    expect(deleteSlide(original, 'zz')).toBe(original);
    expect(moveSlide(original, 'zz', 1)).toBe(original);
  });
});

describe('slide lifecycle', () => {
  it('adds a slide after the given slide', () => {
    const { document, slideId } = addSlide(three(), 'a');
    expect(slideIndex(document, slideId)).toBe(1);
    expect(slideCount(document)).toBe(4);
  });

  it('appends when no anchor is given and trims the title', () => {
    const { document, slideId } = addSlide(deck([slide('a')]));
    expect(slideIndex(document, slideId)).toBe(1);
    expect(findSlide(document, slideId)?.name).toBe('Slide 2');
  });

  it('duplicates a slide next to the original with fresh source', () => {
    const original = deck([slide('a'), slide('b', { name: 'Why leaves turn' }), slide('c')]);
    const { document, slideId } = duplicateSlide(original, 'b');

    expect(slideCount(document)).toBe(4);
    expect(slideIndex(document, slideId)).toBe(2);
    expect(findSlide(document, slideId)?.name).toBe('Why leaves turn copy');
    // The clone must own its source object, or editing the copy edits the original.
    expect(findSlide(document, slideId)?.source).not.toBe(findSlide(original, 'b')?.source);
  });

  it('duplicates an unnamed slide without inventing a name', () => {
    const { document, slideId } = duplicateSlide(three(), 'b');
    expect(findSlide(document, slideId)?.name).toBeUndefined();
  });

  it('refuses to delete the last remaining slide', () => {
    const last = deck([slide('only')]);
    expect(canDeleteSlide(last, 'only')).toBe(false);
    expect(deleteSlide(last, 'only')).toBe(last);
  });

  it('allows deleting when more than one slide exists', () => {
    expect(canDeleteSlide(three(), 'b')).toBe(true);
    expect(slideCount(deleteSlide(three(), 'b'))).toBe(2);
  });

  it('merges source updates into the existing source object', () => {
    const next = setSlideSource(three(), 'a', { html: '<h1>Hi</h1>' });
    expect(findSlide(next, 'a')?.source).toMatchObject({ html: '<h1>Hi</h1>', css: '', js: '' });
  });

  it('creates canonical server-compatible slides with object background, no blank source, and preserves imageUrl in setBackground', () => {
    const { document, slideId } = addSlide(three());
    const added = findSlide(document, slideId);
    expect(added?.background).toEqual({ fill: '#ffffff' });
    expect(added?.elements).toEqual([]);
    expect(added?.source).toBeUndefined();

    const withBg = setBackground(
      deck([slide('a', { background: { fill: '#ffffff', imageUrl: 'https://example.com/a.png' } })]),
      'a',
      '#1C1917',
    );
    expect(findSlide(withBg, 'a')?.background).toEqual({
      fill: '#1C1917',
      imageUrl: 'https://example.com/a.png',
    });
  });

  it('drops blank slide source rather than persisting invalid empty HTML', () => {
    const cleaned = setSlideSource(three(), 'a', { html: '   ', css: '', js: '' });
    expect(findSlide(cleaned, 'a')?.source).toBeUndefined();
  });

  it('reorders slide directly to target index and guards multi-delete against emptying deck', () => {
    const reordered = reorderSlideToIndex(three(), 'c', 0);
    expect(slidesOf(reordered).map((s) => s.id)).toEqual(['c', 'a', 'b']);

    const bulk = deleteSlides(three(), ['a', 'b', 'c']);
    expect(slideCount(bulk)).toBe(1);
  });
});

describe('ordering and visibility', () => {
  it('moves a slide and clamps at both ends', () => {
    expect(slidesOf(moveSlide(three(), 'c', 1)).map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(slidesOf(moveSlide(three(), 'a', -1)).map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(slidesOf(moveSlide(three(), 'a', 1)).map((s) => s.id)).toEqual(['b', 'a', 'c']);
    expect(slidesOf(moveSlide(three(), 'c', -2)).map((s) => s.id)).toEqual(['c', 'a', 'b']);
  });

  it('hides and shows slides', () => {
    const hidden = toggleHidden(three(), 'b');
    expect(visibleSlides(hidden).map((s) => s.id)).toEqual(['a', 'c']);
    expect(visibleSlides(toggleHidden(hidden, 'b')).map((s) => s.id)).toEqual(['a', 'b', 'c']);
  });

  it('walks only visible slides in present mode', () => {
    const doc = toggleHidden(three(), 'b');
    expect(nextVisibleIndex(doc, 0)).toBe(1); // a → c, skipping hidden b
    expect(previousVisibleIndex(doc, 1)).toBe(0);
  });

  it('reports the end of the deck', () => {
    expect(nextVisibleIndex(three(), 2)).toBe(-1);
    expect(previousVisibleIndex(three(), 0)).toBe(0);
  });

  it('starts at the first slide when the current index is unknown', () => {
    expect(nextVisibleIndex(three(), 99)).toBe(0);
    expect(previousVisibleIndex(three(), 99)).toBe(0);
  });

  it('returns -1 for an empty deck instead of throwing', () => {
    expect(nextVisibleIndex(deck([]), 0)).toBe(-1);
  });
});

describe('metadata', () => {
  it('ignores a blank or unchanged title', () => {
    const doc = three();
    expect(setTitle(doc, '   ')).toBe(doc);
    expect(setTitle(doc, 'Deck')).toBe(doc);
  });

  it('trims a new title', () => {
    expect(setTitle(three(), '  Photosynthesis  ').title).toBe('Photosynthesis');
  });

  it('trims a slide name', () => {
    expect(findSlide(renameSlide(three(), 'a', '  Intro  '), 'a')?.name).toBe('Intro');
  });
});
