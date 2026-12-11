import { describe, expect, it, vi } from 'vitest';
import type { ReferenceContextBundle } from '@/lib/files/agent-bridge';
import { createPresentation } from '../schema';
import { runPipeline } from './pipeline';
import {
  blueprintToCreativeDirection,
  buildDeterministicBlueprint,
  inferDesiredSlideCount,
  isDeckCreationRequest,
  planPresentationBlueprint,
  renderBlueprintForPrompt,
  type PresentationBlueprint,
} from './architect';
import { buildFallbackShardOperations } from './archetypes';

function sampleBundle(): ReferenceContextBundle {
  return {
    promptSection: 'AUTHORITATIVE SOURCE MATERIAL\nRevenue grew 42% YoY.',
    sources: [
      {
        fileId: 'doc-1',
        fileName: 'annual-report.pdf',
        kind: 'document',
        mimeType: 'application/pdf',
        chunkCount: 5,
        tableCount: 1,
        headings: ['Executive Overview', 'Clinical Efficacy', 'Safety Profile', 'Regional Expansion'],
        summaryExcerpt: 'Phase 3 endpoint achieved 68% triage speed improvement across 12 hospitals.',
      },
    ],
    tables: [
      {
        fileId: 'doc-1',
        fileName: 'annual-report.pdf',
        sheetName: 'Hospital Metrics',
        headers: ['Cohort', 'LatencyReduction'],
        rowCount: 3,
        sampleRows: [
          ['ICU', 68],
          ['ED', 54],
          ['Ward', 41],
        ],
        columnTypes: ['string', 'number'],
      },
    ],
    visualAssets: [
      {
        assetId: 'img-lab-1',
        fileName: 'clinic-diagram.png',
        mimeType: 'image/png',
        width: 1200,
        height: 800,
        aspect: '4:3',
        signedUrl: 'https://signed.example.com/clinic-diagram.png',
      },
    ],
    warnings: [],
    fileIds: ['doc-1', 'img-lab-1'],
  };
}

describe('architect intent & deck detection', () => {
  it('treats uncounted whole-deck asks as deck creation while excluding structural blank adds and single-slide edits', () => {
    expect(isDeckCreationRequest('Create a presentation about climate policy', 1, false)).toBe(true);
    expect(isDeckCreationRequest('Build a pitch deck from these notes', 1, true)).toBe(true);
    expect(isDeckCreationRequest('Summarize this PDF', 0, true)).toBe(false);
    expect(isDeckCreationRequest('Create a presentation', 0, false)).toBe(true);

    // Must not mistake blank structural add-slides commands or single-slide design tasks
    expect(isDeckCreationRequest('add two slides named Intro and Body', 1, false)).toBe(false);
    expect(isDeckCreationRequest('Design a premium dark title slide about optics', 1, false)).toBe(false);
  });

  it('infers purposeful slide counts for uncounted decks and respects explicit counts', () => {
    expect(inferDesiredSlideCount('Create an 8-slide deck on immunology')).toBe(8);
    expect(inferDesiredSlideCount('Create a presentation about immunology', undefined, 1)).toBe(6);
    expect(inferDesiredSlideCount('Build a presentation from the report', sampleBundle(), 1)).toBe(8);
    expect(inferDesiredSlideCount('Change the title color to blue', undefined, 3)).toBe(0);
  });
});

describe('buildDeterministicBlueprint & LLM planPresentationBlueprint', () => {
  it('builds a non-repeating source-grounded blueprint with verified imageAssetId binding', () => {
    const bp = buildDeterministicBlueprint({
      intent: 'Create a 6-slide executive briefing on hospital triage outcomes',
      doc: createPresentation('Hospital Triage'),
      sourceBundle: sampleBundle(),
    });

    expect(bp.slides).toHaveLength(6);
    expect(bp.slides[0]?.layoutFamily).toBe('hero');
    expect(bp.slides[bp.slides.length - 1]?.layoutFamily).toBe('close');

    // No two consecutive slides share a layout family
    for (let i = 1; i < bp.slides.length; i += 1) {
      expect(bp.slides[i]?.layoutFamily).not.toBe(bp.slides[i - 1]?.layoutFamily);
    }

    // Verified visual asset and table data propagated into slides
    expect(bp.slides.some((s) => s.imageAssetId === 'img-lab-1')).toBe(true);
    expect(bp.slides.some((s) => Boolean(s.dataVisual))).toBe(true);

    const shardSlicePrompt = renderBlueprintForPrompt(bp, { startSlide: 1, endSlide: 3 });
    expect(shardSlicePrompt).toContain('Slide 1');
    expect(shardSlicePrompt).toContain('Slide 3');
    expect(shardSlicePrompt).not.toContain('Slide 5 [');

    const cd = blueprintToCreativeDirection(bp);
    expect(cd.slides).toHaveLength(6);
    expect(cd.palette.length).toBeGreaterThanOrEqual(3);
  });

  it('validates LLM Architect output, strips hallucinated assetIds, deduplicates adjacent layouts, and falls back on errors', async () => {
    const llmBlueprint: PresentationBlueprint = {
      intentProfile: {
        topic: 'Quantum Networking',
        audience: 'university faculty',
        purpose: 'explain architecture and error budgets',
        tone: 'clear and analytical',
        language: 'English',
        desiredSlideCount: 4,
        isDeckCreation: true,
        visualDirection: 'editorial',
        designDirectives: ['clean grids'],
        contentConstraints: [],
        groundedInFiles: true,
      },
      deckTitle: 'Quantum Networking Systems',
      themeName: 'R1 Midnight Executive',
      narrativeArc: 'Thesis -> Physical layer -> Protocol -> Deployment',
      designSystem: {
        paletteHint: '#0B1120 / #38BDF8',
        typographyHierarchy: '56px display / 18px body',
        spacingDiscipline: '64px margins',
        visualMotif: 'precision diagram',
        motionPolicy: 'static',
      },
      slides: [
        {
          slideNumber: 1,
          title: 'Quantum Networking Systems',
          role: 'cover',
          layoutFamily: 'hero',
          composition: 'asymmetric-hero',
          keyMessage: 'Entanglement distribution scales across metro fiber.',
          contentPoints: ['Metro-scale links', 'Repeater timing'],
          visualEvidence: 'Cover visual',
          sourceCitations: ['annual-report.pdf'],
          density: 'low',
        },
        {
          slideNumber: 2,
          title: 'Repeaters & Links',
          role: 'editorial',
          layoutFamily: 'diagram',
          composition: 'diagram-board',
          keyMessage: 'Nodes swap entanglement cleanly.',
          contentPoints: ['Bell state swap'],
          visualEvidence: 'Uploaded diagram',
          imageAssetId: 'img-lab-1',
          sourceCitations: [],
          density: 'medium',
        },
        {
          slideNumber: 3,
          title: 'Hallucinated Asset Slide',
          role: 'editorial',
          layoutFamily: 'diagram',
          composition: 'diagram-board',
          keyMessage: 'Repeated layout and fake asset should be cleaned.',
          contentPoints: ['Point A'],
          visualEvidence: 'Diagram',
          imageAssetId: 'hallucinated-foreign-id',
          sourceCitations: [],
          density: 'medium',
        },
      ],
    };

    const runArchitect = vi.fn().mockResolvedValue(llmBlueprint);
    const out = await planPresentationBlueprint({
      intent: 'Create a 4-slide presentation about quantum networking',
      doc: createPresentation('Draft'),
      sourceBundle: sampleBundle(),
      runArchitect,
    });

    expect(out.source).toBe('llm');
    expect(out.blueprint.slides).toHaveLength(4);
    expect(out.blueprint.slides[1]?.imageAssetId).toBe('img-lab-1');
    expect(out.blueprint.slides[2]?.imageAssetId).toBeUndefined();
    // Duplicate adjacent 'diagram' layout resolved automatically
    expect(out.blueprint.slides[2]?.layoutFamily).not.toBe('diagram');

    const failingArchitect = vi.fn().mockRejectedValue(new Error('network timeout'));
    const fallbackOut = await planPresentationBlueprint({
      intent: 'Create a 4-slide presentation about quantum networking',
      doc: createPresentation('Draft'),
      sourceBundle: sampleBundle(),
      runArchitect: failingArchitect,
    });
    expect(fallbackOut.source).toBe('deterministic');
    expect(fallbackOut.blueprint.slides).toHaveLength(4);
  });

  it('distributes multiple uploaded images across cover, body, and close without boilerplate filler', () => {
    const bundle = sampleBundle();
    bundle.visualAssets = [
      {
        assetId: 'img-campus-1',
        fileName: 'campus-hero.png',
        mimeType: 'image/png',
        width: 1600,
        height: 900,
        aspect: '16:9',
        signedUrl: 'https://signed.example.com/campus-hero.png',
      },
      {
        assetId: 'img-lab-2',
        fileName: 'robot-arm.png',
        mimeType: 'image/png',
        width: 1200,
        height: 900,
        aspect: '4:3',
        signedUrl: 'https://signed.example.com/robot-arm.png',
      },
    ];
    bundle.fileIds = ['doc-1', 'img-campus-1', 'img-lab-2'];

    const bp = buildDeterministicBlueprint({
      intent: 'Create a 5-slide presentation on Robotics Laboratory Innovation',
      doc: createPresentation('Robotics'),
      sourceBundle: bundle,
    });
    const assigned = bp.slides.map((s) => s.imageAssetId).filter(Boolean);
    expect(assigned).toContain('img-campus-1');
    expect(assigned).toContain('img-lab-2');

    const ops = buildFallbackShardOperations({
      shard: { shardIndex: 0, startSlide: 1, endSlide: 5 },
      totalSlides: 5,
      intent: 'Create a 5-slide presentation on Robotics Laboratory Innovation',
      blueprintSlides: bp.slides,
      allowedAssetIds: new Set(['img-campus-1', 'img-lab-2']),
      hasExistingSlide: false,
      defaultSlideId: '',
    });

    const res = runPipeline(createPresentation('Robotics'), ops, '');
    expect(res.ok, res.ok ? '' : JSON.stringify(res.errors)).toBe(true);
    if (!res.ok) return;

    const allHtml = res.document.slides.map((s) => s.source?.html ?? '').join('\n');
    expect(allHtml).toContain('/api/files/img-campus-1/raw');
    expect(allHtml).toContain('/api/files/img-lab-2/raw');

    const lowerHtml = allHtml.toLowerCase();
    for (const banned of [
      'core transformation pathway',
      'feedback stabilization & control',
      'observable system-level output',
      'coupled boundaries',
      'interfacing distinct modules',
      'seamless component integration',
      '....',
    ]) {
      expect(lowerHtml).not.toContain(banned);
    }
  });
});
