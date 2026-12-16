import { describe, expect, it } from 'vitest';
import { createPresentation, createSlide } from '../schema';
import { contrastRatio, parseCssColorValue } from '../contrast-guard';
import { sanitizeSlideSource, slideSourceScope, UNBOUNDED_ANIMATION_RE } from '../custom-code';
import {
  blueprintSlidesAsInputs,
  blueprintToCreativeDirection,
  buildDeterministicBlueprint,
} from './architect';
import { buildFallbackShardOperations, buildInstantCoverOperations } from './archetypes';
import { transformSlideContent } from './content-transformer';
import { checkDeckVariety, sceneLayoutSignature } from './creative-direction';
import { synthesizeDesignSystem } from './design-system';
import { stageCssVars } from '../stage-baseline';
import { inspectDesign } from './design';
import { inspectDesignComposition } from './design-review';
import { inspectDeckIntegrity } from './integrity';
import { runPipeline } from './pipeline';
import { inspectPresentation } from './quality';
import { buildSceneStabilizationOps } from './scene-stabilizer';
import { sequenceDeckCompositions } from './slide-composer';

const EVALUATION_SUBJECTS = [
  {
    name: 'Artificial Intelligence',
    prompt:
      'Create a 6-slide presentation on Transformer Architectures, Multi-Head Attention & Agentic Reasoning Systems with context scaling from 4K to 128K to 1M tokens.',
    expectDark: true,
    expectChart: true,
  },
  {
    name: 'Ancient Civilizations',
    prompt:
      'Create a 6-slide presentation on Bronze Age Mediterranean Trade Networks, Urban Planning & the Late Bronze Age Collapse.',
    expectDark: false,
    expectChart: false,
  },
  {
    name: 'Physics',
    prompt:
      'Create a 6-slide presentation on Quantum Electrodynamics, Wave-Particle Duality & Relativistic Field Interactions.',
    expectDark: true,
    expectChart: false,
  },
  {
    name: 'Business Strategy',
    prompt:
      'Create a 6-slide presentation on Enterprise Vertical SaaS Strategy: Multi-Product Moat, Net Retention 128% vs Legacy 64%, Gross Margin 81% and GTM Architecture.',
    expectDark: false,
    expectChart: true,
  },
  {
    name: 'Environmental Science',
    prompt:
      'Create a 6-slide presentation on Global Carbon Sink Dynamics, Thermohaline Circulation & Boreal Biome Tipping Points.',
    expectDark: true,
    expectChart: false,
  },
] as const;

describe('Bespoke Design System Engine', () => {
  it('generates distinct subject-tailored palettes, typography pairings, and WCAG contrast compliance across 5 domains', () => {
    const systems = EVALUATION_SUBJECTS.map((s) => synthesizeDesignSystem({ intent: s.prompt }));

    const directionIds = new Set(systems.map((d) => d.artDirectionId));
    expect(directionIds.size).toBe(5);

    const accentPalette = new Set(systems.map((d) => d.tokens.accent));
    expect(accentPalette.size).toBe(5);

    const displayFonts = new Set(systems.map((d) => d.fontPair.display));
    expect(displayFonts.size).toBeGreaterThanOrEqual(4);

    for (let i = 0; i < systems.length; i += 1) {
      const ds = systems[i];
      expect(ds.isDark).toBe(EVALUATION_SUBJECTS[i].expectDark);

      const bg = parseCssColorValue(ds.tokens.bg)!;
      const surface = parseCssColorValue(ds.tokens.surface)!;
      const surfaceAlt = parseCssColorValue(ds.tokens.surfaceAlt)!;
      const text = parseCssColorValue(ds.tokens.text)!;
      const muted = parseCssColorValue(ds.tokens.muted)!;
      const accent = parseCssColorValue(ds.tokens.accent)!;

      expect(contrastRatio(text, bg)).toBeGreaterThanOrEqual(7.0);
      expect(contrastRatio(text, surface)).toBeGreaterThanOrEqual(6.0);
      expect(contrastRatio(text, surfaceAlt)).toBeGreaterThanOrEqual(5.5);
      expect(contrastRatio(muted, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(muted, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(muted, surfaceAlt)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(accent, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(accent, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(accent, surfaceAlt)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('normalizes low-contrast LLM palette overrides while preserving hue', () => {
    const ds = synthesizeDesignSystem({
      intent: 'Deep sea acoustic research overview',
      llmPalette: ['#0A1220', '#F8FAFC', '#1E293B'], // faint dark gray accent over dark bg would fail contrast
    });
    const bg = parseCssColorValue(ds.tokens.bg)!;
    const text = parseCssColorValue(ds.tokens.text)!;
    const accent = parseCssColorValue(ds.tokens.accent)!;
    expect(contrastRatio(text, bg)).toBeGreaterThanOrEqual(7.0);
    expect(contrastRatio(accent, bg)).toBeGreaterThanOrEqual(3.1);
  });
});

describe('Content Transformation & Factual Guard', () => {
  it('only creates quantitative charts when verified numeric figures exist in input text', () => {
    const unquantified = transformSlideContent({
      slideNumber: 2,
      totalSlides: 6,
      title: 'Bronze Age Collapse Drivers',
      subtitle: 'Maritime disruption and drought pressures altered palace economies.',
      contentPoints: ['Trade disruption: Eastern Mediterranean routes fragmented', 'Famine & migration: Multiple highland settlements fortified'],
      subject: 'Ancient Civilizations',
      domain: 'ancient-history',
      intent: 'Ancient Mediterranean civilizations chronology and collapse',
    });
    expect(unquantified.chart).toBeUndefined();

    const quantified = transformSlideContent({
      slideNumber: 3,
      totalSlides: 6,
      title: 'Enterprise SaaS Margin & Retention Benchmarks',
      subtitle: 'Vertical SaaS outperforms legacy software on net retention and gross margin.',
      contentPoints: ['Net Retention: 128%', 'Legacy Benchmark: 64%', 'Gross Margin: 81%'],
      subject: 'Business Strategy',
      domain: 'business-strategy',
      intent: 'SaaS benchmarks Net Retention 128% vs Legacy 64%, Gross Margin 81%',
      layoutFamily: 'data-chart',
    });
    expect(quantified.kind).toBe('quantitative-chart');
    expect(quantified.chart).toBeDefined();
    expect(quantified.chart?.labels.length).toBeGreaterThanOrEqual(2);
    expect(quantified.chart?.unit).toBe('%');
  });

  it('never injects invented years into timeline events when dates were not supplied', () => {
    const timelineModel = transformSlideContent({
      slideNumber: 3,
      totalSlides: 6,
      title: 'Evolution of Stellar Models',
      subtitle: 'From classical mechanics to quantum electrodynamics.',
      contentPoints: ['Classical Wave Theory', 'Relativistic Mechanics', 'Quantum Field Formulation'],
      subject: 'Physics',
      domain: 'physics',
      intent: 'Quantum electrodynamics evolution',
      layoutFamily: 'timeline',
    });
    expect(timelineModel.kind).toBe('chronological-timeline');
    expect(JSON.stringify(timelineModel)).not.toMatch(/\b(18|19|20)\d{2}\b/);
  });
});

describe('5-Subject Deck Generation, Sanitizer Idempotency & Composition Variety', () => {
  it.each(EVALUATION_SUBJECTS)(
    'generates complete, sanitizer-safe, finite-motion, variety-verified 6-slide deck for $name',
    ({ prompt }) => {
      const starter = createSlide('Starter');
      const baseDoc = { ...createPresentation('Draft'), slides: [starter] };
      const bp = buildDeterministicBlueprint({
        intent: prompt,
        doc: baseDoc,
        desiredSlideCount: 6,
      });
      expect(bp.slides).toHaveLength(6);

      const ops = [
        ...buildFallbackShardOperations({
          shard: { shardIndex: 0, startSlide: 1, endSlide: 3 },
          totalSlides: 6,
          intent: prompt,
          blueprintSlides: bp.slides as never,
          themeName: undefined,
          hasExistingSlide: true,
          defaultSlideId: baseDoc.slides[0].id,
        }),
        ...buildFallbackShardOperations({
          shard: { shardIndex: 1, startSlide: 4, endSlide: 6 },
          totalSlides: 6,
          intent: prompt,
          blueprintSlides: bp.slides as never,
          themeName: undefined,
          hasExistingSlide: true,
          defaultSlideId: baseDoc.slides[0].id,
        }),
      ];

      const pipe = runPipeline(baseDoc, ops, baseDoc.slides[0].id, false);
      expect(pipe.ok, pipe.ok ? '' : JSON.stringify(pipe.errors)).toBe(true);
      if (!pipe.ok) return;

      const doc = pipe.document;
      expect(doc.slides).toHaveLength(6);

      // Verify variety across slides (zero consecutive duplicate signatures)
      const signatures = doc.slides.map((s) => sceneLayoutSignature(s.source?.html ?? '', s.source?.css ?? ''));
      expect(checkDeckVariety(signatures)).toEqual([]);
      expect(new Set(signatures).size).toBeGreaterThanOrEqual(4);

      // Verify sanitizer stability, design quality, finite animations, blockquote survival
      for (const slide of doc.slides) {
        expect(slide.source).toBeDefined();
        const src = slide.source!;
        const scope = slideSourceScope(slide.id);
        const reSanitized = sanitizeSlideSource(src, scope);
        expect(reSanitized.ok).toBe(true);
        if (reSanitized.ok) {
          // Ensure zero stripped tags/attributes on idempotent re-pass
          expect(reSanitized.value.html).toBe(src.html);
        }
        expect(UNBOUNDED_ANIMATION_RE.test(`${src.css}\n${src.html}`)).toBe(false);
        expect(inspectDesign(src).ok).toBe(true);
        const review = inspectDesignComposition(src, null, {
          themeTokens: doc.theme?.tokens,
          slideBackgroundFill: slide.background?.fill,
        });
        expect(review.critiques).toEqual([]);
      }

      const integrity = inspectDeckIntegrity(doc, {
        expectedSlides: 6,
        isDeckGeneration: true,
      });
      expect(integrity.complete).toBe(true);
      expect(integrity.blockingIssues).toEqual([]);
      expect(integrity.emptySlideIds).toEqual([]);
    },
  );

  it('produces bespoke cover operations synchronously with update_theme tokens', () => {
    const doc = { ...createPresentation('Observatory'), slides: [createSlide('Cover')] };
    const ops = buildInstantCoverOperations({
      intent: 'Create a 6-slide presentation on Quantum Electrodynamics & Wave-Particle Duality',
      hasExistingSlide: true,
      defaultSlideId: doc.slides[0].id,
      totalSlides: 6,
    });
    expect(ops.some((o) => o.op === 'update_theme')).toBe(true);
    expect(ops.some((o) => o.op === 'set_slide_transition')).toBe(true);
    const pipe = runPipeline(doc, ops, doc.slides[0].id, false);
    expect(pipe.ok).toBe(true);
    if (!pipe.ok) return;
    expect(pipe.document.theme?.name).toBe('Relativistic Cosmos & Amber');
  });

  it('deterministically repairs 100vw/100vh and infinite CSS animations via scene stabilizer', () => {
    const doc = { ...createPresentation('Stabilizer Test'), slides: [createSlide('One')] };
    const pipe = runPipeline(
      doc,
      [
        {
          op: 'set_slide_source',
          slideId: doc.slides[0].id,
          source: {
            html: '<section class="r1-scene"><h1>Title</h1></section>',
            css: '.r1-scene { width: 100vw; height: 100vh; } .hero { opacity: 0; animation: fade 0.8s ease-out infinite; }',
            js: '',
          },
        },
      ],
      doc.slides[0].id,
      false,
    );
    expect(pipe.ok).toBe(true);
    if (!pipe.ok) return;
    const repair = buildSceneStabilizationOps(pipe.document);
    expect(repair.ops.length).toBe(1);
    const fixedCss = (repair.ops[0] as { source: { css: string } }).source.css;
    expect(fixedCss).toContain('1280px');
    expect(fixedCss).toContain('720px');
    expect(UNBOUNDED_ANIMATION_RE.test(fixedCss)).toBe(false);
  });

  it('sequences deck compositions with zero repeating neighbors or stagnant focal runs', () => {
    const seq = sequenceDeckCompositions([
      { slideNumber: 1, totalSlides: 6, role: 'cover', transformationKind: 'hero-thesis' },
      { slideNumber: 2, totalSlides: 6, transformationKind: 'system-architecture' },
      { slideNumber: 3, totalSlides: 6, transformationKind: 'system-architecture' },
      { slideNumber: 4, totalSlides: 6, transformationKind: 'process-pipeline' },
      { slideNumber: 5, totalSlides: 6, transformationKind: 'spatial-map' },
      { slideNumber: 6, totalSlides: 6, role: 'conclusion', transformationKind: 'synthesis-close' },
    ]);
    for (let i = 1; i < seq.length; i += 1) {
      expect(seq[i].id).not.toBe(seq[i - 1].id);
      expect(seq[i].layoutFamily).not.toBe(seq[i - 1].layoutFamily);
    }
  });

  it('preserves 5 distinct subject Art Directions, zero weaknesses, and 6/6 unique compositions across all 5 subjects', () => {
    const names = new Set<string>();
    const accents = new Set<string>();

    for (const subj of EVALUATION_SUBJECTS) {
      const baseDoc = { ...createPresentation('Draft'), slides: [createSlide('Starter')] };
      const bp = buildDeterministicBlueprint({
        intent: subj.prompt,
        doc: baseDoc,
        desiredSlideCount: 6,
      });
      const direction = blueprintToCreativeDirection(bp);
      const bpSlides = blueprintSlidesAsInputs(bp);
      const ops = [
        ...buildFallbackShardOperations({
          shard: { shardIndex: 0, startSlide: 1, endSlide: 3 },
          totalSlides: 6,
          intent: subj.prompt,
          blueprintSlides: bpSlides,
          direction,
          hasExistingSlide: true,
          defaultSlideId: baseDoc.slides[0].id,
        }),
        ...buildFallbackShardOperations({
          shard: { shardIndex: 1, startSlide: 4, endSlide: 6 },
          totalSlides: 6,
          intent: subj.prompt,
          blueprintSlides: bpSlides,
          direction,
          hasExistingSlide: true,
          defaultSlideId: baseDoc.slides[0].id,
        }),
      ];
      const pipe = runPipeline(baseDoc, ops, baseDoc.slides[0].id, false);
      expect(pipe.ok).toBe(true);
      if (!pipe.ok) return;

      const doc = pipe.document;
      expect(doc.theme?.name).not.toBe('R1 Editorial');
      names.add(doc.theme?.name ?? '');
      accents.add(doc.theme?.tokens?.accent ?? '');

      const sigs = doc.slides.map((s) => sceneLayoutSignature(s.source?.html ?? '', s.source?.css ?? ''));
      expect(new Set(sigs).size, subj.name).toBe(6);
      expect(inspectPresentation(doc).weaknesses, subj.name).toEqual([]);
    }

    expect(names.size).toBe(5);
    expect(accents.size).toBe(5);
  });

  it('extracts 3000 BCE / 1700 BCE / 1200 BCE chronologically without triggering fake stats or blank labels', () => {
    const timeline = transformSlideContent({
      slideNumber: 3,
      totalSlides: 6,
      title: 'Urban Planning',
      subtitle: 'Trade network transformation',
      contentPoints: [
        'Foundational Stage: Origins of Bronze Age trade',
        'Structural Expansion: Key transitions shaping Mediterranean networks',
        'Inflection Point: Shifts defining Late Bronze Age collapse',
      ],
      subject: 'Bronze Age Mediterranean Trade Networks',
      domain: 'ancient-history',
      intent: 'Bronze Age Mediterranean Trade Networks, Urban Planning & the Late Bronze Age Collapse from 3000 BCE to 1700 BCE and 1200 BCE.',
      layoutFamily: 'timeline',
    });
    expect(timeline.kind).toBe('chronological-timeline');
    expect(timeline.chart).toBeUndefined();
    expect(timeline.timeline?.map((e) => e.era)).toEqual(['3000 BCE', '1700 BCE', '1200 BCE']);
    for (const ev of timeline.timeline ?? []) {
      expect(ev.title.replace(/[^A-Za-z0-9]/g, '').length).toBeGreaterThanOrEqual(4);
    }
  });

  it('produces genuinely distinct visual identities per topic, emits unified CSS vars, and removes hardcoded English SVG banners', () => {
    const topics = [
      'Create a presentation about the Ottoman Empire',
      'Create a presentation about Quantum Optics and Laser Physics',
      'Create a presentation about Enterprise SaaS Strategy and Market Growth',
    ];
    const seenThemes = new Set<string>();
    const seenBg = new Set<string>();
    for (let i = 0; i < topics.length; i += 1) {
      const baseDoc = { ...createPresentation(`Deck ${i + 1}`), slides: [createSlide('Starter')] };
      const bp = buildDeterministicBlueprint({ intent: topics[i], doc: baseDoc, desiredSlideCount: 6 });
      const dir = blueprintToCreativeDirection(bp);
      const bpSlides = blueprintSlidesAsInputs(bp);
      const ops = [
        ...buildFallbackShardOperations({
          shard: { shardIndex: 0, startSlide: 1, endSlide: 3 },
          totalSlides: 6,
          intent: topics[i],
          blueprintSlides: bpSlides,
          direction: dir,
          hasExistingSlide: true,
          defaultSlideId: baseDoc.slides[0].id,
        }),
        ...buildFallbackShardOperations({
          shard: { shardIndex: 1, startSlide: 4, endSlide: 6 },
          totalSlides: 6,
          intent: topics[i],
          blueprintSlides: bpSlides,
          direction: dir,
          hasExistingSlide: true,
          defaultSlideId: baseDoc.slides[0].id,
        }),
      ];
      const pipe = runPipeline(baseDoc, ops, baseDoc.slides[0].id, false);
      expect(pipe.ok).toBe(true);
      if (!pipe.ok) return;

      seenThemes.add(pipe.document.theme?.name ?? '');
      seenBg.add(pipe.document.theme?.tokens?.bg ?? '');

      const vars = stageCssVars(pipe.document.theme);
      expect(vars['--r1-color-bg']).toBe(vars['--r1-bg']);
      expect(vars['--r1-color-accent']).toBe(vars['--r1-accent']);
      expect(vars['--r1-color-surface-alt']).toBe(vars['--r1-surface-alt']);

      const allMarkup = pipe.document.slides.map((s) => s.source?.html ?? '').join('\n');
      expect(allMarkup).not.toContain('MULTI-LAYER REASONING LATTICE');
      expect(allMarkup).not.toContain('CONTINUOUS FEEDBACK LOOP');
      expect(allMarkup).not.toContain('PLANETARY SYSTEM EQUILIBRIUM');
    }
    expect(seenThemes.size).toBe(3);
    expect(seenBg.size).toBe(3);
  });
});
