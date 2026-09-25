import { describe, expect, it } from 'vitest';
import {
  OLDEST_SUPPORTED_SCHEMA_VERSION,
  PRESENTATION_SCHEMA_VERSION,
  createPresentation,
  migratePresentation,
  parsePresentation,
  readSchemaVersion,
} from './schema';
import { applyCommand } from './ops';
import { validatePresentation } from './validator';
import { exportStandaloneHtml } from './export-html';
import { parsePortableDocument } from './portable';

function docAt(version: number) {
  let doc = { ...createPresentation('Matrix deck'), schemaVersion: version };
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });
  const slideId = doc.slides[0].id;
  doc = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId, kind: 'heading' } });
  doc = applyCommand(doc, { type: 'set_slide_notes', label: 'n', payload: { slideId, notes: 'Note text.' } });
  doc = applyCommand(doc, { type: 'set_animation', label: 'm', payload: { slideId, elementId: doc.slides[0].elements[0].id, animation: { entrance: { type: 'fade' } } } });
  return JSON.parse(JSON.stringify(doc)) as Record<string, unknown>;
}

describe('format compatibility matrix (M9 release gate)', () => {
  const supported = Array.from(
    { length: PRESENTATION_SCHEMA_VERSION - OLDEST_SUPPORTED_SCHEMA_VERSION + 1 },
    (_, i) => OLDEST_SUPPORTED_SCHEMA_VERSION + i,
  );

  it('every supported format opens through every entry point', () => {
    for (const version of supported) {
      const raw = docAt(version);
      expect(readSchemaVersion(raw)).toBe(version);

      const migrated = migratePresentation(raw);
      expect(migrated.schemaVersion).toBe(PRESENTATION_SCHEMA_VERSION);
      expect(validatePresentation(migrated).valid).toBe(true);
      expect(migrated.slides[0].buildMode).toBe('auto');
      expect(migrated.slides[0].notes).toBe('Note text.');

      // Parse normalises to the current shape.
      expect(parsePresentation(raw).schemaVersion).toBe(PRESENTATION_SCHEMA_VERSION);

      // Portable import accepts it.
      const imported = parsePortableDocument(raw);
      expect(imported.ok).toBe(true);

      // Export is deterministic from a migrated document.
      const html = exportStandaloneHtml(migrated);
      expect(html).toBe(exportStandaloneHtml(migratePresentation(raw)));
      expect(html).toContain('data-slide-id');
    }
  });

  it('documents with no version field are treated as the oldest supported format', () => {
    const raw = docAt(OLDEST_SUPPORTED_SCHEMA_VERSION);
    delete raw.schemaVersion;
    expect(readSchemaVersion(raw)).toBe(OLDEST_SUPPORTED_SCHEMA_VERSION);
    expect(migratePresentation(raw).schemaVersion).toBe(PRESENTATION_SCHEMA_VERSION);
    expect(parsePortableDocument(raw).ok).toBe(true);
  });

  it('every unsupported future format fails closed everywhere', () => {
    for (const version of [PRESENTATION_SCHEMA_VERSION + 1, PRESENTATION_SCHEMA_VERSION + 7, 99]) {
      const raw = docAt(version);
      expect(() => parsePresentation(raw)).toThrow(/newer than this R1 build/);
      expect(() => migratePresentation(raw)).toThrow(/newer than this R1 build/);
      const imported = parsePortableDocument(raw);
      expect(imported.ok).toBe(false);
      if (imported.ok) return;
      expect(imported.error).toMatch(/newer than this R1 build/);
    }
  });

  it('malformed version claims are rejected without leaking state', () => {
    for (const bad of [0, -3, 2.5, '2', true, {}]) {
      const raw = docAt(PRESENTATION_SCHEMA_VERSION);
      raw.schemaVersion = bad;
      expect(() => parsePresentation(raw)).toThrow(/positive integer|not a document/);
      expect(parsePortableDocument(raw).ok).toBe(false);
    }
  });
});
