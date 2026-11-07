// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { classifyProperties, discoverElements, isRegistryValid, matchByGeometry } from './element-registry';
import type { PresentationElement } from '@/lib/presentations/schema';

function el(id: string, kind: string, x: number, y: number, w: number, h: number): PresentationElement {
  return { id, kind, x, y, w, h, layerIndex: 0, props: {} } as unknown as PresentationElement;
}

describe('classifyProperties', () => {
  it('marks text editing editable for text kinds, unsupported HTML patching for html', () => {
    const text = classifyProperties('paragraph');
    expect(text.find((p) => p.name === 'text')?.claim).toBe('editable');
    const html = classifyProperties('html');
    expect(html.find((p) => p.name === 'innerHTML')?.claim).toBe('unsupported');
  });

  it('marks image replacement only for image kinds', () => {
    expect(classifyProperties('image').some((p) => p.name === 'imageUrl' && p.claim === 'editable')).toBe(true);
    expect(classifyProperties('paragraph').some((p) => p.name === 'imageUrl')).toBe(false);
  });
});

describe('matchByGeometry (pure)', () => {
  it('matches rects to elements within tolerance, each once', () => {
    const elements = [el('a', 'paragraph', 0, 0, 100, 50), el('b', 'paragraph', 200, 200, 100, 50)];
    const rects = [
      { x: 0, y: 0, w: 100, h: 50 },
      { x: 200, y: 200, w: 100, h: 50 },
      { x: 900, y: 900, w: 10, h: 10 },
    ];
    const matched = matchByGeometry({ elements, rects });
    expect(matched).toEqual(['a', 'b', null]);
  });

  it('does not double-assign the same element', () => {
    const elements = [el('a', 'paragraph', 0, 0, 100, 50)];
    const rects = [
      { x: 0, y: 0, w: 100, h: 50 },
      { x: 5, y: 5, w: 100, h: 50 },
    ];
    const matched = matchByGeometry({ elements, rects });
    expect(matched.filter((m) => m === 'a').length).toBe(1);
  });
});

describe('discoverElements (jsdom)', () => {
  it('identifies elements by data-r1cc-editor', () => {
    const root = document.createElement('div');
    root.innerHTML = '<div data-r1cc-editor="el-1"></div><div data-r1cc-editor="el-2"></div>';
    const slides = [el('el-1', 'html', 0, 0, 100, 50), el('el-2', 'html', 0, 60, 100, 50)];
    const entries = discoverElements(root as unknown as Element, slides);
    expect(entries.length).toBe(2);
    expect(entries[0].identity).toBe('dom-id');
    expect(entries[0].elementId).toBe('el-1');
    expect(entries[0].properties.length).toBeGreaterThan(0);
  });

  it('reports unknown ids as unidentified (never guesses)', () => {
    const root = document.createElement('div');
    root.innerHTML = '<div data-r1cc-editor="ghost"></div>';
    const entries = discoverElements(root as unknown as Element, []);
    expect(entries[0].identity).toBe('unidentified');
    expect(entries[0].elementId).toBe('ghost');
    expect(isRegistryValid(entries[0], [])).toBe(false);
  });

  it('validates registry entries against the live document', () => {
    const root = document.createElement('div');
    root.innerHTML = '<div data-r1cc-editor="el-1"></div>';
    const slides = [el('el-1', 'paragraph', 0, 0, 100, 50)];
    const [entry] = discoverElements(root as unknown as Element, slides);
    expect(isRegistryValid(entry, slides)).toBe(true);
    expect(isRegistryValid(entry, [])).toBe(false);
  });
});
