import { describe, expect, it } from 'vitest';
import {
  OLDEST_SUPPORTED_SCHEMA_VERSION,
  PRESENTATION_SCHEMA_VERSION,
  SCHEMA_MIGRATIONS,
  migratePresentation,
  parsePresentation,
  readSchemaVersion,
} from './schema';
import { createPresentation } from './schema';
import { applyCommand } from './ops';
import { validatePresentation } from './validator';

function v1Deck() {
  let doc = createPresentation('Legacy deck');
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });
  doc = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId: doc.slides[0].id, kind: 'heading' } });
  return JSON.parse(JSON.stringify(doc)) as Record<string, unknown>;
}

describe('document format versioning', () => {
  it('reads and defaults the claimed format version', () => {
    expect(readSchemaVersion({ schemaVersion: 1 })).toBe(1);
    expect(readSchemaVersion({ schemaVersion: 7 })).toBe(7);
    // Pre-versioning documents are format v1.
    expect(readSchemaVersion({ slides: [] })).toBe(1);
    expect(readSchemaVersion({ schemaVersion: null })).toBe(1);
  });

  it('rejects malformed version claims', () => {
    for (const bad of [0, -1, 1.5, '1', true, {}]) {
      expect(() => readSchemaVersion({ schemaVersion: bad })).toThrow(/positive integer/);
    }
    expect(() => readSchemaVersion(null)).toThrow(/not a document/);
    expect(() => readSchemaVersion([])).toThrow(/not a document/);
    expect(() => readSchemaVersion('doc')).toThrow(/not a document/);
  });

  it('migrates v1 documents to v3 with build steps defaulted to auto and no source', () => {
    const raw = v1Deck();
    raw.schemaVersion = 1;
    const migrated = migratePresentation(raw);
    expect(PRESENTATION_SCHEMA_VERSION).toBe(3);
    expect(migrated.schemaVersion).toBe(3);
    expect(migrated.slides[0].buildMode).toBe('auto');
    // Legacy slides stay sourceless: they render native-only, exactly as before.
    expect(migrated.slides[0].source).toBeUndefined();
    expect(migrated.slides[0].narrative).toBeUndefined();
    expect(validatePresentation(migrated).valid).toBe(true);
    // Content and ids survive the bump untouched.
    expect(migrated.slides[0].id).toBe((raw as { slides: Array<{ id: string }> }).slides[0].id);
    expect(migrated.slides[0].elements).toHaveLength(1);
  });

  it('migrates v2 documents to v3 losslessly', () => {
    const raw = v1Deck();
    raw.schemaVersion = 2;
    const migrated = migratePresentation(raw);
    expect(migrated.schemaVersion).toBe(3);
    expect(migrated.slides[0].source).toBeUndefined();
    expect(validatePresentation(migrated).valid).toBe(true);
  });

  it('keeps slide source through the migration path', () => {
    const doc = createPresentation('Sourced deck');
    const withSlide = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });
    const sourced = applyCommand(withSlide, {
      type: 'set_slide_source', label: 's',
      payload: { slideId: withSlide.slides[0].id, source: { html: '<h1 data-r1-id="title-main">Hi</h1>', css: '', js: '' } },
    });
    const raw = JSON.parse(JSON.stringify(sourced)) as Record<string, unknown>;
    const migrated = migratePresentation(raw);
    expect(migrated.slides[0].source?.html).toContain('title-main');
    expect(migrated.slides[0].source?.sourceVersion).toBe(1);
    expect(validatePresentation(migrated).valid).toBe(true);
  });

  it('keeps an explicit build mode on current-format documents', () => {
    const doc = v1Deck() as unknown as { schemaVersion: number; slides: Array<Record<string, unknown>> };
    doc.schemaVersion = 2;
    (doc.slides[0] as Record<string, unknown>).buildMode = 'manual';
    expect(migratePresentation(doc).slides[0].buildMode).toBe('manual');
  });

  it('ignores a build mode smuggled into a v1 document', () => {
    // v1 has no buildMode: the v1 parser strips it, so v1 semantics (auto) apply.
    const raw = v1Deck() as unknown as { schemaVersion: number; slides: Array<Record<string, unknown>> };
    raw.schemaVersion = 1;
    (raw.slides[0] as Record<string, unknown>).buildMode = 'manual';
    expect(migratePresentation(raw).slides[0].buildMode).toBe('auto');
  });

  it('parses any supported format into the current shape', () => {
    const v1 = v1Deck();
    v1.schemaVersion = 1;
    expect(parsePresentation(v1).slides[0].buildMode).toBe('auto');
    expect(parsePresentation(v1Deck()).schemaVersion).toBe(PRESENTATION_SCHEMA_VERSION);
  });

  it('rejects an unknown build mode rather than coercing it', () => {
    const bad = v1Deck() as unknown as { schemaVersion: number; slides: Array<Record<string, unknown>> };
    bad.schemaVersion = 2;
    (bad.slides[0] as Record<string, unknown>).buildMode = 'stepwise-ish';
    expect(() => parsePresentation(bad)).toThrow(/Invalid presentation/);
  });

  it('refuses documents from a newer R1 instead of mangling them', () => {
    const future = { ...v1Deck(), schemaVersion: PRESENTATION_SCHEMA_VERSION + 1 };
    expect(() => parsePresentation(future)).toThrow(/newer than this R1 build/);
    expect(() => migratePresentation(future)).toThrow(/newer than this R1 build/);
    // Even a wildly future version is refused the same way.
    expect(() => parsePresentation({ ...future, schemaVersion: 99 })).toThrow(/newer than this R1 build/);
  });

  it('migrates current-format documents losslessly and deterministically', () => {
    const raw = v1Deck();
    const migrated = migratePresentation(raw);
    expect(migrated.schemaVersion).toBe(PRESENTATION_SCHEMA_VERSION);
    expect(migrated.slides[0].elements).toHaveLength(1);
    expect(validatePresentation(migrated).valid).toBe(true);
    expect(JSON.stringify(migratePresentation(raw))).toBe(JSON.stringify(migrated));
    // Ids and content are preserved exactly — migration never regenerates them.
    expect(migrated.slides[0].id).toBe((raw as { slides: Array<{ id: string }> }).slides[0].id);
    expect(migrated.title).toBe('Legacy deck');
  });

  it('opens pre-versioning (implicit v1) documents', () => {
    const raw = v1Deck();
    delete raw.schemaVersion;
    expect(migratePresentation(raw).schemaVersion).toBe(PRESENTATION_SCHEMA_VERSION);
    expect(parsePresentation(raw).title).toBe('Legacy deck');
  });

  it('keeps markup and forbidden keys rejected through the migration path', () => {
    const raw = v1Deck() as { metadata: Record<string, unknown> };
    raw.metadata = { evil: '<script>alert(1)</script>' };
    expect(() => migratePresentation(raw)).toThrow(/Structured presentation data only/);
    const injected = v1Deck() as Record<string, unknown>;
    (injected as Record<string, unknown>).__proto__ = { polluted: true };
    expect(() => migratePresentation(injected)).not.toThrow();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('refuses documents below the supported floor', () => {
    const raw = v1Deck();
    // v0 is not a valid version claim at all, and the floor guard additionally
    // protects builds whose oldest supported version is greater than 1.
    raw.schemaVersion = 0;
    expect(() => migratePresentation(raw)).toThrow(/positive integer|older than this R1 build/);
    expect(OLDEST_SUPPORTED_SCHEMA_VERSION).toBe(1);
  });

  it('exposes a migration chain with no gaps for the current version', () => {
    // Every version below the current one must have a registered step, otherwise
    // older documents would be unreachable. v1 is current, so the chain is empty.
    for (let v = OLDEST_SUPPORTED_SCHEMA_VERSION; v < PRESENTATION_SCHEMA_VERSION; v += 1) {
      expect(typeof SCHEMA_MIGRATIONS[v]).toBe('function');
    }
    expect(PRESENTATION_SCHEMA_VERSION).toBe(3);
  });

  it('produces a document that the normal parse path accepts', () => {
    const migrated = migratePresentation(v1Deck());
    expect(() => parsePresentation(JSON.parse(JSON.stringify(migrated)))).not.toThrow();
  });
});
