import { describe, expect, it } from 'vitest';
import { validatePresentation } from '../../validator';
import {
  IR_V4_SCHEMA_VERSION,
  createPresentationV4,
  createSlideV4,
  deserializePresentationIRv4,
  parsePresentationIRv4,
  serializePresentationIRv4,
  stripSharingSecretsV4,
  validatePresentationIRv4,
} from '../ir';
import { adaptV3ToV4, projectV4ToV3Compat, readPresentationAsV4, readV3Presentation } from '../v3-adapter';
import {
  createGoldenV1LegacyDeck,
  createGoldenV3HybridSourcedDeck,
  createGoldenV3NativeDeck,
} from '../__fixtures__/golden-v3';
import { createGoldenV4FhdDeck, createGoldenV4HdBundle } from '../__fixtures__/golden-v4';

describe('Presentation IR v4 & v3 Compatibility Adapter (Phase 1)', () => {
  it('validates and round-trips HD (1280x720) and FHD (1920x1080) golden IR v4 decks', () => {
    const { presentation } = createGoldenV4HdBundle();
    const check = validatePresentationIRv4(presentation, { strictAssetRefs: true });
    expect(check.valid).toBe(true);
    expect(check.issues).toEqual([]);

    // Deterministic serialization + deserialization round-trip
    const json1 = serializePresentationIRv4(presentation);
    const json2 = serializePresentationIRv4(deserializePresentationIRv4(json1));
    expect(json1).toBe(json2);

    const fhd = createGoldenV4FhdDeck();
    expect(fhd.stage.width).toBe(1920);
    expect(fhd.stage.height).toBe(1080);
    expect(validatePresentationIRv4(fhd, { strictAssetRefs: true }).valid).toBe(true);
  });

  it('creates clean empty IR v4 documents and enforces structural/security invariants', () => {
    const empty = createPresentationV4('Linear Algebra', { stagePreset: 'hd-720p' });
    const slide = createSlideV4('Intro');
    const doc = { ...empty, slides: [slide] };
    expect(doc.schemaVersion).toBe(IR_V4_SCHEMA_VERSION);
    expect(validatePresentationIRv4(doc).valid).toBe(true);

    // Future schema version (> 4) fails closed
    expect(() => parsePresentationIRv4({ ...doc, schemaVersion: 5 })).toThrow(/newer than this R1 Studio/);
    expect(readPresentationAsV4({ ...doc, schemaVersion: 99 }).ok).toBe(false);

    // Forbidden markup smuggling outside source/code fails immediately
    expect(() =>
      parsePresentationIRv4({ ...doc, title: '<script>alert(1)</script>' }),
    ).toThrow(/Structured presentation data only/);

    // Hostile HyperFrames scene script or external fetch rejected cleanly
    const { presentation } = createGoldenV4HdBundle();
    const evilScene = structuredClone(presentation);
    evilScene.slides[1].scene!.source = {
      html: '<div data-composition-id="evil"><script>alert(1)</script></div>',
      css: '',
      js: '',
      sourceVersion: 1,
    };
    const evilCheck = validatePresentationIRv4(evilScene);
    expect(evilCheck.valid).toBe(false);
    expect(evilCheck.issues.some((i) => i.path.includes('scene.source'))).toBe(true);

    // Non-monotonic fragment timestamps and unknown track targets fail validation
    const badTiming = structuredClone(presentation);
    badTiming.slides[0].animation!.fragments[1].timeMs = 0;
    badTiming.slides[0].animation!.fragments[0].timeMs = 500;
    badTiming.slides[0].animation!.tracks[0].targetId = 'missing-target-id';
    const timingCheck = validatePresentationIRv4(badTiming);
    expect(timingCheck.valid).toBe(false);
    expect(timingCheck.issues.length).toBeGreaterThanOrEqual(2);
  });

  it('losslessly reads and adapts v1 and v3 golden decks into IR v4 without touching v3 functionality', () => {
    // 1. v1 legacy deck
    const v1Raw = createGoldenV1LegacyDeck();
    const v1Read = readV3Presentation(v1Raw);
    expect(v1Read.ok).toBe(true);
    if (!v1Read.ok) return;
    expect(v1Read.sourceVersion).toBe(1);

    const v1Adapted = adaptV3ToV4(v1Read.doc, { sourceVersion: v1Read.sourceVersion });
    expect(validatePresentationIRv4(v1Adapted.doc).valid).toBe(true);
    expect(v1Adapted.doc.slides[0].elements).toHaveLength(2);
    expect(v1Adapted.doc.metadata.migratedFromSchemaVersion).toBe(1);

    // 2. v3 native deck (charts, tables, diagrams, groups, animations, manual build)
    const v3Native = createGoldenV3NativeDeck();
    const nativeViaUnified = readPresentationAsV4(v3Native);
    expect(nativeViaUnified.ok).toBe(true);
    if (!nativeViaUnified.ok) return;
    expect(nativeViaUnified.adaptedFromVersion).toBe(3);
    expect(validatePresentationIRv4(nativeViaUnified.doc).valid).toBe(true);
    expect(nativeViaUnified.doc.slides[0].animation?.fragments).toHaveLength(1);
    expect(nativeViaUnified.doc.slides[1].elements.find((e) => e.kind === 'bar-chart')?.chartData?.labels).toEqual([
      'Q1',
      'Q2',
      'Q3',
      'Q4',
    ]);
    expect(nativeViaUnified.doc.slides[1].transitionSpec?.kind).toBe('morph');

    // Round-trip back to v3 compatibility projection passes v3 validator cleanly
    const projectedNative = projectV4ToV3Compat(nativeViaUnified.doc);
    expect(validatePresentation(projectedNative.doc).valid).toBe(true);
    expect(projectedNative.doc.slides).toHaveLength(2);

    // 3. v3 hybrid deck (`slide.source` + `kind: 'html'` + sharing secrets)
    const v3Hybrid = createGoldenV3HybridSourcedDeck();
    const hybridRes = readPresentationAsV4(v3Hybrid);
    expect(hybridRes.ok).toBe(true);
    if (!hybridRes.ok) return;
    expect(validatePresentationIRv4(hybridRes.doc).valid).toBe(true);
    expect(hybridRes.doc.slides[0].scene?.engine).toBe('r1-html');
    expect(hybridRes.doc.slides[0].scene?.source?.html).toContain('Neural Scaling Laws');
    expect(hybridRes.doc.comments).toHaveLength(1);

    // Sharing secret is stripped cleanly for package exports
    const scrubbed = stripSharingSecretsV4(hybridRes.doc);
    expect(scrubbed.sharing.visibility).toBe('private');
    expect(scrubbed.sharing.token).toBeUndefined();
    expect(scrubbed.sharing.tokenHash).toBeUndefined();
    expect(scrubbed.sharing.shareId).toBeUndefined();

    // Compatibility projection preserves hybrid source & custom code back into valid v3
    const projectedHybrid = projectV4ToV3Compat(scrubbed);
    expect(validatePresentation(projectedHybrid.doc).valid).toBe(true);
    expect(projectedHybrid.doc.slides[0].source?.html).toContain('Neural Scaling Laws');
  });
});
