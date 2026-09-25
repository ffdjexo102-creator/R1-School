import { describe, expect, it } from 'vitest';
import { MAX_PORTABLE_BYTES, parsePortableDocument, portableFilename, portableFormatVersion } from './portable';
import { PRESENTATION_SCHEMA_VERSION, createPresentation, newId } from './schema';
import { applyCommand } from './ops';

function seeded() {
  let doc = createPresentation('Portable');
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'S1' } });
  const slideId = doc.slides[0].id;
  doc = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId, kind: 'heading' } });
  return doc;
}

describe('portable document format', () => {
  it('accepts a canonical document (round-trips the M4 export)', () => {
    const doc = seeded();
    const res = parsePortableDocument(JSON.parse(JSON.stringify(doc)));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.doc.slides[0].elements).toHaveLength(1);
    expect(res.doc.title).toBe('Portable');
  });

  it('rejects foreign JSON that merely shares the extension', () => {
    expect(parsePortableDocument({ hello: 'world' })).toEqual({ ok: false, error: 'Not an R1 presentation document.' });
    expect(parsePortableDocument([1, 2, 3])).toEqual({ ok: false, error: 'Not a presentation document.' });
    expect(parsePortableDocument(null)).toEqual({ ok: false, error: 'Not a presentation document.' });
    expect(parsePortableDocument('a string')).toEqual({ ok: false, error: 'Not a presentation document.' });
  });

  it('rejects documents with a valid envelope but broken content', () => {
    const doc = seeded() as unknown as Record<string, unknown>;
    (doc.slides as Array<Record<string, unknown>>)[0].elements = [
      { id: 'el-1', kind: 'heading', x: 10_000, y: 10_000, w: -5, h: 0, rotation: 0, layerIndex: 0 },
    ];
    const res = parsePortableDocument(doc);
    expect(res.ok).toBe(false);
  });

  it('never lets a payload pollute Object.prototype', () => {
    const doc = JSON.parse(JSON.stringify(seeded())) as Record<string, unknown>;
    (doc as Record<string, unknown>)['__proto__'] = { polluted: true };
    (doc.slides as Array<Record<string, unknown>>)[0]['constructor'] = { prototype: { polluted: true } };
    const res = parsePortableDocument(doc);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype).not.toHaveProperty('polluted');
    if (res.ok) {
      expect((res.doc as unknown as Record<string, unknown>).polluted).toBeUndefined();
      expect(JSON.stringify(res.doc)).not.toContain('polluted');
    }
  });

  it('opens current-format and pre-versioning files (v1 compatibility)', () => {
    const current = seeded() as unknown as Record<string, unknown>;
    expect(parsePortableDocument(current).ok).toBe(true);

    const legacy = seeded() as unknown as Record<string, unknown>;
    delete legacy.schemaVersion;
    const res = parsePortableDocument(legacy);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.doc.schemaVersion).toBe(PRESENTATION_SCHEMA_VERSION);
    expect(res.doc.slides[0].elements).toHaveLength(1);
  });

  it('refuses a file authored by a newer R1 build', () => {
    const future = { ...(seeded() as unknown as Record<string, unknown>), schemaVersion: PRESENTATION_SCHEMA_VERSION + 1 };
    const res = parsePortableDocument(future);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toMatch(/newer than this R1 build/);
    expect(portableFormatVersion(future)).toBe(PRESENTATION_SCHEMA_VERSION + 1);
  });

  it('caps payload size and normalizes filenames', () => {
    expect(MAX_PORTABLE_BYTES).toBe(2_000_000);
    expect(portableFilename('My: Deck / v2')).toBe('My- Deck - v2.r1presentation.json');
    expect(portableFilename('')).toBe('presentation.r1presentation.json');
    expect(portableFilename('x'.repeat(200)).length).toBeLessThanOrEqual(80 + '.r1presentation.json'.length);
  });

  it('is deterministic: same file bytes, same accepted document', () => {
    const doc = seeded();
    const bytes = JSON.stringify(doc);
    const a = parsePortableDocument(JSON.parse(bytes));
    const b = parsePortableDocument(JSON.parse(bytes));
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(JSON.stringify(a.doc)).toBe(JSON.stringify(b.doc));
    expect(a.doc.id).not.toBe('');
    expect(a.doc.slides[0].id).not.toBe(newId('x'));
  });
});
