/**
 * Unit tests for canonical v3 element, theme, layout, alignment, and group operations.
 */

import { describe, expect, it } from '@jest/globals';

import type { DeckDocument } from '../deck-api';
import {
  addElementToSlide,
  addSlideWithLayout,
  alignElementsOnSlide,
  applyDeckTheme,
  applyLayoutToSlide,
  classifyElement,
  deleteElements,
  distributeElementsOnSlide,
  duplicateElements,
  elementsOf,
  findElement,
  getElementPlainText,
  getElementTextStyle,
  groupElementsOnSlide,
  R1_MOBILE_THEMES,
  reorderElementLayer,
  SLIDE_WIDTH,
  toggleElementHidden,
  toggleElementLock,
  ungroupElementsOnSlide,
  updateElementAppearance,
  updateElementGeometry,
  updateElementImage,
  updateElementText,
  updateElementTextStyle,
} from '../elements';

function baseDoc(): DeckDocument {
  return {
    schemaVersion: 3,
    id: 'deck-1',
    title: 'Test Deck',
    ownerId: 'u1',
    slides: [
      {
        id: 's1',
        name: 'Slide 1',
        background: { fill: '#FAF7F1' },
        elements: [],
        groups: [],
      },
    ],
  };
}

describe('elements engine', () => {
  it('inserts canonical heading, circle, and image elements with unique layerIndex and invariants', () => {
    let doc = baseDoc();
    const h = addElementToSlide(doc, 's1', 'heading');
    doc = h.document;
    const c = addElementToSlide(doc, 's1', 'circle');
    doc = c.document;
    const img = addElementToSlide(doc, 's1', 'image', { imageUrl: 'https://example.com/a.png' });
    doc = img.document;

    const slide = doc.slides[0];
    const els = elementsOf(slide);
    expect(els).toHaveLength(3);
    expect(els.map((e) => e.layerIndex)).toEqual([0, 1, 2]);

    const heading = findElement(slide, h.elementId)!;
    expect(classifyElement(heading)).toBe('text');
    expect(getElementPlainText(heading)).toBe('Heading');

    const circle = findElement(slide, c.elementId)!;
    expect(circle.w).toBe(circle.h);
    expect(circle.appearance?.radius).toBeUndefined();

    const imageEl = findElement(slide, img.elementId)!;
    expect(classifyElement(imageEl)).toBe('image');
    expect(imageEl.imageUrl).toBe('https://example.com/a.png');
  });

  it('enforces geometry min bounds, fixed circle aspect, and lock protection', () => {
    let doc = baseDoc();
    const c = addElementToSlide(doc, 's1', 'circle');
    doc = updateElementGeometry(c.document, 's1', c.elementId, {
      x: 100,
      y: 120,
      w: 220,
      h: 90,
      rotation: 45,
    });
    const circle = findElement(doc.slides[0], c.elementId)!;
    expect(circle.w).toBe(220);
    expect(circle.h).toBe(220);
    expect(circle.rotation).toBe(45);

    doc = toggleElementLock(doc, 's1', c.elementId);
    const lockedAttempt = updateElementGeometry(doc, 's1', c.elementId, { x: 500 });
    expect(findElement(lockedAttempt.slides[0], c.elementId)?.x).toBe(100);
  });

  it('updates text content and canonical run typography while setting styleTouched', () => {
    let doc = baseDoc();
    const h = addElementToSlide(doc, 's1', 'paragraph');
    doc = updateElementText(h.document, 's1', h.elementId, 'First line\nSecond line');
    doc = updateElementTextStyle(doc, 's1', h.elementId, {
      fontSize: 28,
      weight: 'bold',
      italic: true,
      underline: true,
      alignment: 'center',
      color: '#047857',
      lineHeight: 1.5,
      letterSpacing: 2,
    });

    const el = findElement(doc.slides[0], h.elementId)!;
    expect(getElementPlainText(el)).toBe('First line\nSecond line');
    expect(getElementTextStyle(el)).toMatchObject({
      fontSize: 28,
      bold: true,
      italic: true,
      underline: true,
      alignment: 'center',
      color: '#047857',
      lineHeight: 1.5,
      letterSpacing: 2,
    });
    expect(el.text?.paragraphs[0].runs[0].weight).toBe('bold');
    expect(el.metadata?.styleTouched).toBe(true);
  });

  it('updates appearance without emitting radius on circles/ellipses and updates image crop/flip', () => {
    let doc = baseDoc();
    const e = addElementToSlide(doc, 's1', 'ellipse');
    doc = updateElementAppearance(e.document, 's1', e.elementId, {
      fill: '#10B981',
      stroke: '#047857',
      strokeWidth: 4,
      radius: 24,
      opacity: 0.75,
    });
    const ellipse = findElement(doc.slides[0], e.elementId)!;
    expect(ellipse.appearance?.fill).toBe('#10B981');
    expect(ellipse.appearance?.opacity).toBe(0.75);
    expect(ellipse.appearance?.radius).toBeUndefined();

    const im = addElementToSlide(doc, 's1', 'image-slot');
    doc = updateElementImage(im.document, 's1', im.elementId, {
      imageUrl: 'https://example.com/photo.jpg',
      fit: 'fit',
      crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8, zoom: 1.5 },
      flipX: true,
    });
    const imgEl = findElement(doc.slides[0], im.elementId)!;
    expect(imgEl.imageUrl).toBe('https://example.com/photo.jpg');
    expect(imgEl.imageSlot?.status).toBe('filled');
    expect(imgEl.fit).toBe('fit');
    expect(imgEl.crop?.zoom).toBe(1.5);
    expect(imgEl.metadata?.flipX).toBe(true);
  });

  it('reorders layers, aligns, distributes, duplicates, groups/ungroups, and deletes cleanly', () => {
    let doc = baseDoc();
    const r1 = addElementToSlide(doc, 's1', 'rect', { x: 100, y: 100, w: 100, h: 100 });
    const r2 = addElementToSlide(r1.document, 's1', 'rect', { x: 400, y: 200, w: 100, h: 100 });
    const r3 = addElementToSlide(r2.document, 's1', 'rect', { x: 900, y: 300, w: 100, h: 100 });
    doc = r3.document;

    // Layer ordering
    doc = reorderElementLayer(doc, 's1', r1.elementId, 'front');
    expect(elementsOf(doc.slides[0]).find((e) => e.id === r1.elementId)?.layerIndex).toBe(2);

    // Align single to stage center
    doc = alignElementsOnSlide(doc, 's1', [r1.elementId], 'center');
    expect(findElement(doc.slides[0], r1.elementId)?.x).toBe((SLIDE_WIDTH - 100) / 2);

    // Distribute 3 elements horizontally
    doc = alignElementsOnSlide(doc, 's1', [r1.elementId], 'left');
    expect(findElement(doc.slides[0], r1.elementId)?.x).toBe(0);
    doc = distributeElementsOnSlide(doc, 's1', [r1.elementId, r2.elementId, r3.elementId], 'horizontal');
    expect(findElement(doc.slides[0], r2.elementId)?.x).toBe(450);

    // Group + ungroup
    const grouped = groupElementsOnSlide(doc, 's1', [r1.elementId, r2.elementId]);
    expect(grouped.groupId).toBeTruthy();
    expect(grouped.document.slides[0].groups).toHaveLength(1);
    const ungrouped = ungroupElementsOnSlide(grouped.document, 's1', grouped.groupId!);
    expect(ungrouped.slides[0].groups).toHaveLength(0);
    expect(findElement(ungrouped.slides[0], r1.elementId)?.groupId).toBeUndefined();

    // Hide + duplicate + delete
    doc = toggleElementHidden(ungrouped, 's1', r3.elementId);
    expect(findElement(doc.slides[0], r3.elementId)?.hidden).toBe(true);
    const dup = duplicateElements(doc, 's1', [r1.elementId]);
    expect(elementsOf(dup.document.slides[0])).toHaveLength(4);
    const del = deleteElements(dup.document, 's1', [dup.elementIds[0]]);
    expect(elementsOf(del.slides[0])).toHaveLength(3);
  });

  it('applies R1 themes respecting styleTouched and creates valid slide layouts without blank source', () => {
    let doc = baseDoc();
    doc = applyLayoutToSlide(doc, 's1', 'two-column');
    expect(elementsOf(doc.slides[0]).length).toBeGreaterThanOrEqual(5);
    expect(doc.slides[0].source).toBeUndefined();

    const firstEl = elementsOf(doc.slides[0])[0];
    doc = updateElementTextStyle(doc, 's1', firstEl.id, { color: '#B42318' });

    const darkTheme = R1_MOBILE_THEMES.find((t) => t.name === 'R1 Midnight Executive')!;
    doc = applyDeckTheme(doc, darkTheme);
    expect(doc.theme?.name).toBe('R1 Midnight Executive');
    expect(doc.slides[0].background).toMatchObject({ fill: darkTheme.tokens.bg });
    // styleTouched element preserved custom red color
    expect(getElementTextStyle(findElement(doc.slides[0], firstEl.id)).color).toBe('#B42318');

    const added = addSlideWithLayout(doc, 'metrics', 's1');
    expect(added.document.slides).toHaveLength(2);
    expect(added.document.slides[1].source).toBeUndefined();
    expect(elementsOf(added.document.slides[1]).length).toBeGreaterThanOrEqual(4);
  });
});
