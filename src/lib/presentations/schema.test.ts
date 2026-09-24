import { describe, expect, it } from 'vitest';
import {
  createPresentation,
  createSlide,
  parsePresentation,
  textFromString,
  textToPlain,
} from './schema';

describe('presentation schema', () => {
  it('creates a valid empty presentation', () => {
    const doc = createPresentation('Ottoman Empire');
    expect(doc.title).toBe('Ottoman Empire');
    expect(doc.slides).toEqual([]);
    expect(parsePresentation(doc).id).toBe(doc.id);
  });

  it('rejects negative dimensions', () => {
    const doc = createPresentation('T');
    const slide = createSlide('S');
    expect(() =>
      parsePresentation({
        ...doc,
        slides: [{ ...slide, elements: [{ id: 'el-1', kind: 'rect', x: 0, y: 0, w: -5, h: 10, layerIndex: 0 }] }],
      }),
    ).toThrow();
  });

  it('rejects unknown component kinds', () => {
    const doc = createPresentation('T');
    const slide = createSlide('S');
    expect(() =>
      parsePresentation({
        ...doc,
        slides: [{ ...slide, elements: [{ id: 'el-1', kind: 'marquee-3d', x: 0, y: 0, w: 5, h: 10, layerIndex: 0 }] }],
      }),
    ).toThrow();
  });

  it('rejects raw markup payloads', () => {
    const doc = createPresentation('T');
    expect(() => parsePresentation({ ...doc, slides: [], '<div>': 'x' })).toThrow();
    expect(() =>
      parsePresentation({ ...doc, title: '<svg onload=x></svg>' }),
    ).toThrow();
  });

  it('migrates plain strings to rich text losslessly', () => {
    const t = textFromString('Hello');
    expect(textToPlain(t)).toBe('Hello');
    expect(t.paragraphs[0].runs[0].weight).toBe('normal');
  });
});
