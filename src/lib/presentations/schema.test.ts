import { describe, expect, it } from 'vitest';
import {
  createPresentation,
  createSlide,
  parsePresentation,
  parseTableCellKey,
  tableCellKey,
  tableCellStyle,
  tableKeyToCell,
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

  it('addresses table cells stably (row 0 is the header)', () => {
    expect(tableCellKey(0, 2)).toBe('0:2');
    expect(tableCellKey(3, 1)).toBe('3:1');
    expect(tableKeyToCell('0:2')).toEqual({ header: true, index: -1, col: 2 });
    expect(tableKeyToCell('3:1')).toEqual({ header: false, index: 2, col: 1 });
    expect(parseTableCellKey('nope')).toEqual([0, 0]);
  });

  it('resolves table cell colours: override, then band, then default', () => {
    const table = {
      style: { background: '#fff', color: '#111', headerBackground: '#eee', headerColor: '#222' },
      cells: { '2:0': { background: '#f00' } },
    };
    expect(tableCellStyle(table, true, 0, 0)).toEqual({ background: '#eee', color: '#222' });
    expect(tableCellStyle(table, false, 0, 1)).toEqual({ background: '#fff', color: '#111' });
    expect(tableCellStyle(table, false, 1, 0)).toEqual({ background: '#f00', color: '#111' });
    expect(tableCellStyle({ style: {}, cells: {} }, true, 0, 0)).toEqual({ background: '#f9fafb', color: undefined });
  });

  it('parses the extended slide transition vocabulary', () => {
    for (const transition of ['none', 'fade', 'slide', 'push', 'zoom', 'wipe'] as const) {
      const doc = createPresentation('T');
      const slide = createSlide('S');
      const parsed = parsePresentation({ ...doc, slides: [{ ...slide, transition }] });
      expect(parsed.slides[0].transition).toBe(transition);
    }
    const doc = createPresentation('T');
    const slide = createSlide('S');
    expect(() => parsePresentation({ ...doc, slides: [{ ...slide, transition: 'spin' }] })).toThrow();
  });

  it('accepts table style and cell overrides in validation', () => {
    const doc = createPresentation('T');
    const slide = createSlide('S');
    const withTable = {
      ...doc,
      slides: [{
        ...slide,
        elements: [{
          id: 'el-1', kind: 'table', x: 0, y: 0, w: 560, h: 240, layerIndex: 0,
          tableData: {
            headers: ['A'], rows: [['1']],
            style: { background: '#fff', borderColor: '#000', borderWidth: 2, fontSize: 16 },
            cells: { '1:0': { color: '#f00' } },
          },
        }],
      }],
    };
    expect(parsePresentation(withTable).slides[0].elements[0].tableData?.style?.borderWidth).toBe(2);
  });
});
