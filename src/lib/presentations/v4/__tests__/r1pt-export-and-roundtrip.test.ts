import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { applyCommand } from '../../ops';
import { SLIDE_HEIGHT, SLIDE_WIDTH, createPresentation, textFromString } from '../../schema';
import type { AgentOp } from '../../agent/ops-schema';
import {
  createGoldenV4FhdDeck,
  createGoldenV4HdBundle,
} from '../__fixtures__/golden-v4';
import {
  FakePlaybackClock,
  PresentationPlaybackController,
  createDefaultStageConfig,
  createTrustStore,
  exportAgentResultToR1pt,
  exportPresentationToR1pt,
  extractR1ptPackage,
  generateEd25519KeyPair,
  runStudio4AgentPipeline,
} from '../index';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'r1pt-phase5-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe('.r1pt Packaging, Round-Trip Extraction & Offline Playback Readiness (Phase 5)', () => {
  it('exports, writes to temp .r1pt file, extracts, validates manifest/IR/theme/timeline, and drives PlaybackController offline', async () => {
    const keys = generateEd25519KeyPair();
    const trustStore = createTrustStore([
      {
        keyId: 'r1-official-2026',
        algorithm: 'Ed25519',
        publicKeyPem: keys.publicKeyPem,
        trustLevel: 'official-r1',
        label: 'R1 Official Signing Key',
        status: 'active',
      },
    ]);

    const { presentation, registry } = createGoldenV4HdBundle();
    const exported = await exportPresentationToR1pt({
      presentation,
      registry,
      signing: {
        mode: 'required',
        keyId: 'r1-official-2026',
        privateKeyPem: keys.privateKeyPem,
        publicKeyPem: keys.publicKeyPem,
        signedAt: '2026-12-07T10:00:00.000Z',
      },
    });

    expect(exported.ok).toBe(true);
    if (!exported.ok) return;

    expect(exported.signingStatus).toBe('signed');
    expect(exported.filename).toBe('Studio 4.0 Motion Blueprint.r1pt');
    expect(exported.manifest.format).toBe('r1pt');
    expect(exported.manifest.entrypoints).toMatchObject({
      ir: 'presentation.json',
      theme: 'theme/theme.json',
      themeCss: 'theme/theme.css',
      themeBrief: 'theme/frame.md',
      timeline: 'timeline/timeline.json',
      choreography: 'timeline/choreography.json',
      integrity: 'integrity/integrity.json',
      fontLicenses: 'META-INF/licenses/fonts.json',
    });
    expect(exported.presentation.sharing.visibility).toBe('private');

    // Write actual .r1pt package to a temporary file on disk and read back cleanly
    const dir = await makeTempDir();
    const pkgFilePath = join(dir, exported.filename);
    await writeFile(pkgFilePath, exported.buffer);
    const diskBytes = new Uint8Array(await readFile(pkgFilePath));

    const extracted = await extractR1ptPackage(diskBytes, {
      trustStore,
      profile: 'desktop',
      now: new Date('2026-12-07T10:05:00.000Z'),
    });

    expect(extracted.ok).toBe(true);
    if (!extracted.ok) return;

    try {
      expect(extracted.trustState).toBe('verified-trusted');
      expect(extracted.integrityReport.verified).toBe(true);
      expect(extracted.integrityReport.filesVerified).toBe(exported.manifest.files.length);
      expect(extracted.authenticity).toMatchObject({
        status: 'verified-publisher',
        keyId: 'r1-official-2026',
        trustLevel: 'official-r1',
      });

      // IR v4, theme, timeline & offline readiness audit
      expect(extracted.presentation.id).toBe(presentation.id);
      expect(extracted.presentation.slides.length).toBe(presentation.slides.length);
      expect(extracted.compiledTheme.metadata.id).toBe(exported.compiledTheme.metadata.id);
      expect(extracted.themeCss).toContain('--r1-color-bg');
      expect(extracted.themeBrief).toContain('Theme Identity');
      expect(extracted.timeline.totalDurationMs).toBe(exported.timeline.totalDurationMs);
      expect(extracted.fontLicenses?.fonts.length).toBe(1);
      expect(extracted.integrityArtifact?.offlineReady).toBe(true);

      expect(extracted.offlineAudit.offlineReady).toBe(true);
      expect(extracted.offlineAudit.issues).toEqual([]);
      expect(extracted.offlineAudit.resolvedAssetCount).toBeGreaterThanOrEqual(3);
      expect(extracted.offlineAudit.loadedFontCount).toBe(1);

      // Zero-script host sandbox policy confirmed
      expect(extracted.sandboxPolicy.sandbox).toBe('allow-scripts');
      expect(extracted.sandboxPolicy.csp).toContain("connect-src 'none'");

      // Extracted timeline drives Phase 3 PresentationPlaybackController smoothly offline
      const clock = new FakePlaybackClock(0);
      const controller = new PresentationPlaybackController({
        timeline: extracted.timeline,
        clock,
      });
      controller.play();
      clock.advanceBy(600, 50);
      const snapMid = controller.getSnapshot();
      expect(snapMid.slideIndex).toBe(0);
      expect(snapMid.globalTimeMs).toBeGreaterThan(0);

      controller.goToSlide(1);
      const snapSlide2 = controller.getSnapshot();
      expect(snapSlide2.slideIndex).toBe(1);
      expect(extracted.timeline.slides[1].scene?.compositionId).toBe('comp-main-2');
      controller.dispose();
    } finally {
      extracted.assetLoader.dispose();
    }
  });

  it('preserves 1920x1080 FHD stage and exports Agent R Studio 4.0 pipeline output into verified .r1pt', async () => {
    // 1. Export FHD 1080p deck (using registry binaries matching the golden fixture)
    const { registry } = createGoldenV4HdBundle();
    const fhdDoc = createGoldenV4FhdDeck();
    const fhdExport = await exportPresentationToR1pt({
      presentation: fhdDoc,
      registry,
      signing: { mode: 'none' },
    });
    expect(fhdExport.ok).toBe(true);
    if (!fhdExport.ok) return;
    expect(fhdExport.manifest.presentation.stage).toEqual({
      width: 1920,
      height: 1080,
      aspectRatio: '16:9',
    });

    const fhdExtracted = await extractR1ptPackage(fhdExport.buffer, {
      trustStore: createTrustStore([]),
      allowUnsignedLocal: true,
    });
    expect(fhdExtracted.ok).toBe(true);
    if (fhdExtracted.ok) {
      expect(fhdExtracted.compiledTheme.metadata.stagePreset).toBe('fhd-1080p');
      fhdExtracted.assetLoader.dispose();
    }

    // 2. End-to-end Agent R (Phase 4) -> Studio 4.0 Enrichment -> .r1pt Export (Phase 5)
    let doc = createPresentation('Agent R Export Deck', 'owner-1');
    doc = applyCommand(doc, {
      type: 'create_slide',
      label: 'slide 1',
      payload: { slideId: 'slide-1', name: 'Intro' },
    });
    const slide1 = doc.slides[0];
    doc = applyCommand(doc, {
      type: 'add_element',
      label: 'heading',
      payload: {
        slideId: slide1.id,
        kind: 'heading',
        x: 64,
        y: 64,
        w: 900,
        h: 96,
        props: { text: textFromString('Autonomous Renewable Grids') },
      },
    });

    const ops: AgentOp[] = [
      {
        op: 'create_slide',
        slideId: 'slide-2',
        ref: 's2',
        name: 'Metrics',
      },
      {
        op: 'set_slide_transition',
        slideRef: 's2',
        transition: 'reveal',
      },
      {
        op: 'add_element',
        slideRef: 's2',
        kind: 'stat-card',
        x: 80,
        y: 140,
        w: 320,
        h: 180,
        props: {
          text: textFromString('98.4% Renewable Uptime Across 14 Regions'),
        },
      },
    ];

    const agentRes = runStudio4AgentPipeline({
      doc,
      ops,
      defaultSlideId: slide1.id,
      intent: 'Create a measured technical briefing on renewable microgrids',
      requestedThemeName: 'R1 Midnight Executive',
      stage: createDefaultStageConfig('hd-720p'),
    });
    expect(agentRes.ok).toBe(true);
    if (!agentRes.ok) return;

    const agentExport = await exportAgentResultToR1pt(agentRes.studio4, {
      signing: { mode: 'none' },
      deterministicTimestamp: '2026-12-07T12:00:00.000Z',
    });
    expect(agentExport.ok).toBe(true);
    if (!agentExport.ok) return;

    const agentExtracted = await extractR1ptPackage(agentExport.buffer, {
      trustStore: createTrustStore([]),
      allowUnsignedLocal: true,
    });
    expect(agentExtracted.ok).toBe(true);
    if (!agentExtracted.ok) return;

    try {
      expect(agentExtracted.presentation.slides.length).toBe(2);
      expect(agentExtracted.timeline.slides[1].tracks.length).toBeGreaterThan(0);
      expect(agentExtracted.offlineAudit.offlineReady).toBe(true);
      expect(agentExtracted.compiledTheme.metadata.name).toBe('R1 Midnight Executive');
      expect(agentExtracted.presentation.stage.width).toBe(SLIDE_WIDTH);
      expect(agentExtracted.presentation.stage.height).toBe(SLIDE_HEIGHT);
    } finally {
      agentExtracted.assetLoader.dispose();
    }
  });

  it('produces byte-for-byte identical deterministic .r1pt buffers on repeated exports', async () => {
    const keys = generateEd25519KeyPair();
    const { presentation, registry } = createGoldenV4HdBundle();

    const first = await exportPresentationToR1pt({
      presentation,
      registry,
      deterministicTimestamp: '2026-12-07T08:00:00.000Z',
      signing: {
        mode: 'required',
        keyId: 'r1-det-key',
        privateKeyPem: keys.privateKeyPem,
        publicKeyPem: keys.publicKeyPem,
        signedAt: '2026-12-07T08:00:00.000Z',
      },
    });
    const second = await exportPresentationToR1pt({
      presentation,
      registry,
      deterministicTimestamp: '2026-12-07T08:00:00.000Z',
      signing: {
        mode: 'required',
        keyId: 'r1-det-key',
        privateKeyPem: keys.privateKeyPem,
        publicKeyPem: keys.publicKeyPem,
        signedAt: '2026-12-07T08:00:00.000Z',
      },
    });

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) return;

    expect(first.packageSha256).toBe(second.packageSha256);
    expect(Buffer.compare(first.buffer, second.buffer)).toBe(0);
    expect(first.signature?.signature).toBe(second.signature?.signature);
  });
});
