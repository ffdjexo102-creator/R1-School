import { describe, expect, it, vi } from 'vitest';
import { applyCommand } from '../ops';
import { createPresentation } from '../schema';
import { validatePresentation } from '../validator';

vi.mock('@/lib/ai/resolve-key', () => ({ resolveAiKey: vi.fn(async () => 'test-key') }));
vi.mock('@/lib/ai/store', () => ({ hasUsableProviderConnection: vi.fn(async () => false) }));
import { buildFallbackShardOperations } from './archetypes';
import {
  PresentationBlueprintSchema,
  blueprintToCreativeDirection,
  buildDeterministicBlueprint,
  planPresentationBlueprint,
} from './architect';
import { buildAgentContext } from './context';
import {
  CreativeDirectionSchema,
  planCreativeDirection,
} from './creative-direction';
import { DesignPlanSchema, parseDesignArtifact } from './design';
import { createAgentBudget } from './execution-budget';
import { AgentError, runAgentTurn, type ModelTransport } from './model';
import {
  AgentOpSchema,
  CANONICAL_OP_NAMES,
  STORY_TONE_MAX,
  normalizeStoryTone,
  parseAgentOp,
  parseAgentResponse,
  type AgentOp,
} from './ops-schema';
import { runParallelDeckGeneration } from './parallel-deck';
import { runPipeline } from './pipeline';
import {
  buildAgentSystemPrompt,
  buildRefinementUserPrompt,
  buildShardSystemPrompt,
} from './prompts';
import { COMPOSITION_BLUEPRINTS } from './slide-composer';
import { createRefScope, translateOp } from './translate';

function sampleOpFor(op: AgentOp['op']): Record<string, unknown> {
  switch (op) {
    case 'create_slide':
      return { op, ref: 's1', name: 'Intro' };
    case 'duplicate_slide':
      return { op, slideId: 'slide-1' };
    case 'delete_slide':
      return { op, slideId: 'slide-1' };
    case 'reorder_slide':
      return { op, slideId: 'slide-1', toIndex: 0 };
    case 'rename_slide':
      return { op, slideId: 'slide-1', name: 'Renamed' };
    case 'set_slide_background':
      return { op, slideId: 'slide-1', fill: '#090E1A' };
    case 'set_slide_notes':
      return { op, slideId: 'slide-1', notes: 'Speaker note' };
    case 'toggle_slide_hidden':
      return { op, slideId: 'slide-1', hidden: false };
    case 'set_slide_transition':
      return { op, slideId: 'slide-1', transition: 'morph', duration: 0.8 };
    case 'update_media':
      return { op, slideId: 'slide-1', elementId: 'm1', media: { autoplay: true, muted: true } };
    case 'set_slide_source':
      return {
        op,
        slideId: 'slide-1',
        source: { html: '<section class="r1-stage"><h1>Hi</h1></section>', css: '.r1-stage{color:#fff}', js: '' },
        narrative: { purpose: 'Hook', keyMessage: 'One crisp point', role: 'cover' },
      };
    case 'add_element':
      return { op, slideId: 'slide-1', kind: 'heading', ref: 'h1', x: 80, y: 80, w: 600, h: 100 };
    case 'duplicate_element':
      return { op, slideId: 'slide-1', elementIds: ['el-1'] };
    case 'remove_element':
      return { op, slideId: 'slide-1', elementIds: ['el-1'] };
    case 'move_element':
      return { op, slideId: 'slide-1', moves: { 'el-1': { x: 100, y: 120 } } };
    case 'resize_element':
      return { op, slideId: 'slide-1', elementId: 'el-1', w: 400, h: 200 };
    case 'rotate_element':
      return { op, slideId: 'slide-1', elementId: 'el-1', rotation: 15 };
    case 'update_text':
      return {
        op,
        slideId: 'slide-1',
        elementId: 'el-1',
        text: { paragraphs: [{ runs: [{ text: 'Updated' }] }] },
      };
    case 'update_run':
      return {
        op,
        slideId: 'slide-1',
        elementId: 'el-1',
        paragraph: 0,
        run: 0,
        patch: { weight: 'bold' },
      };
    case 'update_appearance':
      return { op, slideId: 'slide-1', elementIds: ['el-1'], appearance: { fill: '#111827' } };
    case 'set_layer':
      return { op, slideId: 'slide-1', elementId: 'el-1', layerOp: 'front' };
    case 'set_lock':
      return { op, slideId: 'slide-1', elementIds: ['el-1'], locked: true };
    case 'set_hidden':
      return { op, slideId: 'slide-1', elementIds: ['el-1'], hidden: false };
    case 'update_slot':
      return { op, slideId: 'slide-1', elementId: 'el-1', subject: 'Solar array' };
    case 'set_crop':
      return { op, slideId: 'slide-1', elementId: 'el-1', crop: { x: 0, y: 0, w: 1, h: 1 } };
    case 'group':
      return { op, slideId: 'slide-1', elementIds: ['a', 'b'] };
    case 'ungroup':
      return { op, slideId: 'slide-1', groupId: 'g-1' };
    case 'align':
      return { op, slideId: 'slide-1', elementIds: ['a', 'b'], alignOp: 'left' };
    case 'distribute':
      return { op, slideId: 'slide-1', elementIds: ['a', 'b', 'c'], orientation: 'horizontal' };
    case 'stack':
      return { op, slideId: 'slide-1', elementIds: ['a', 'b'], direction: 'row', gap: 16 };
    case 'update_data':
      return { op, slideId: 'slide-1', elementId: 'el-1', field: 'chartData', value: { labels: ['A'], series: [{ name: 'S', values: [1] }] } };
    case 'set_custom_code':
      return { op, slideId: 'slide-1', elementId: 'el-1', code: { html: '<div>Box</div>', css: '', js: '' } };
    case 'apply_theme':
      return { op, theme: 'R1 Midnight Executive' };
    case 'update_theme':
      return { op, theme: { name: 'Custom Dark', variant: 'hero', tokens: { bg: '#090E1A', canvasGradient: 'linear-gradient(142deg, #090E1A 0%, #17284A 58%, #090E1A 100%)' } } };
    case 'update_title':
      return { op, title: 'Quarterly Architecture Review' };
    case 'set_deck_story':
      return { op, story: { topic: 'AI', audience: 'Engineers', goal: 'Align', tone: 'crisp, technical' } };
    case 'set_animation':
      return { op, slideId: 'slide-1', elementId: 'el-1', animation: { entrance: { type: 'fade', duration: 0.4 } } };
  }
}

describe('runtime contract alignment (BUG 1 + BUG 2 + pipeline contracts)', () => {
  it('validates every single canonical operation discriminator in AgentOpSchema', () => {
    const schemaNames = AgentOpSchema.options.map((opt) => opt.shape.op.value);
    expect(CANONICAL_OP_NAMES).toEqual(schemaNames);
    expect(CANONICAL_OP_NAMES).toContain('update_media');
    expect(CANONICAL_OP_NAMES).toHaveLength(37);

    for (const opName of CANONICAL_OP_NAMES) {
      const sample = sampleOpFor(opName);
      const parsed = parseAgentResponse({
        plan: ['Execute step'],
        operations: [sample],
        summary: ['Done'],
        destructive: false,
      });
      expect(parsed.operations[0].op).toBe(opName);
    }
  });

  it('rejects unsupported or invented operation names loudly while naming what was sent', () => {
    for (const bad of ['teleport_element', 'exec_js', 'fix_slide', 'repair_slide', 'frobnicate']) {
      expect(() =>
        parseAgentResponse({
          plan: [],
          operations: [{ op: bad, elementId: 'x' }],
          summary: [],
          destructive: false,
        }),
      ).toThrow(new RegExp(bad));

      expect(() => parseAgentOp({ op: bad, elementId: 'x' })).toThrow(new RegExp(bad));
    }
  });

  it('normalizes unambiguous legacy aliases, casing, and discriminator key drift at operations[0] without dropping creative ops', () => {
    const raw = {
      plan: 'Build an art-directed deck',
      operations: [
        { type: 'set_theme', theme: 'R1 Midnight Executive' },
        { action: 'setTheme', theme: { name: 'Bespoke Cyan', variant: 'dark', tokens: { bg: '#090E1A', canvasGradient: 'linear-gradient(142deg, #090E1A 0%, #17284A 58%, #090E1A 100%)' }, fontPair: { display: 'Space Grotesk, sans-serif', body: 'Inter, sans-serif', mono: 'Consolas, monospace' } } },
        { op: 'setTitle', title: 'Distributed Consensus' },
        { op: 'updateStory', topic: 'Consensus', purpose: 'Teach Raft', tone: 'clear, technical', narrative: 'From failures to safety', designLanguage: 'Observatory cyan' },
        { op: 'add_slide', ref: 's1', name: 'Cover' },
        { op: 'update_slide_source', slideRef: 's1', source: { html: '<section class="r1-stage"><h1>Raft</h1></section>', css: null, js: null }, narrative: { purpose: 'Hook', role: 'cover' } },
        { op: 'setBackground', slideRef: 's1', fill: '#090E1A (deep obsidian bg)' },
        { op: 'setTransition', slideRef: 's1', transition: 'morph', duration: 0.7 },
        { op: 'deleteElement', slideRef: 's1', elementId: 'old-1' },
      ],
      summary: 'Deck created',
      destructive: false,
    };

    const parsed = parseAgentResponse(raw);
    expect(parsed.plan).toEqual(['Build an art-directed deck']);
    expect(parsed.summary).toEqual(['Deck created']);
    expect(parsed.operations.map((o) => o.op)).toEqual([
      'apply_theme',
      'update_theme',
      'update_title',
      'set_deck_story',
      'create_slide',
      'set_slide_source',
      'set_slide_background',
      'set_slide_transition',
      'remove_element',
    ]);
    const themeOp = parsed.operations[1];
    expect(themeOp.op === 'update_theme' && themeOp.theme.variant).toBe('hero');
    expect(themeOp.op === 'update_theme' && themeOp.theme.fontPair?.mono).toBe('Consolas, monospace');
    const storyOp = parsed.operations[3];
    expect(storyOp.op === 'set_deck_story' && storyOp.story.goal).toBe('Teach Raft');
    expect(storyOp.op === 'set_deck_story' && storyOp.story.narrativeArc).toBe('From failures to safety');
    const sourceOp = parsed.operations[5];
    expect(sourceOp.op === 'set_slide_source' && sourceOp.source.js).toBe('');
    const bgOp = parsed.operations[6];
    expect(bgOp.op === 'set_slide_background' && bgOp.fill).toBe('#090E1A');
  });

  it('preserves strict property rejection even after op normalization', () => {
    expect(() =>
      parseAgentResponse({
        plan: [],
        operations: [{ op: 'update_text', elementId: 'a', text: { paragraphs: [{ runs: [{ text: 'hi' }] }] }, css: 'color:red' }],
        summary: [],
      }),
    ).toThrow(/Unrecognized key/i);

    expect(() =>
      parseAgentResponse({
        plan: [],
        operations: [],
        summary: [],
      }),
    ).toThrow(/operations/);
  });

  it('semantically normalizes long story.tone (>120 and >200 chars) across set_deck_story, apply, Architect, CreativeDirection, and deterministic fallback', async () => {
    const longTone =
      'Deep midnight observatory clarity — pairs razor-sharp geometric grotesk typography with luminous cyan telemetry accents for technical executives across distributed systems workshops';
    expect(longTone.length).toBeGreaterThan(180);

    const concise = normalizeStoryTone(longTone);
    expect(concise.length).toBeLessThanOrEqual(STORY_TONE_MAX);
    expect(concise).toBe('Deep midnight observatory clarity');

    const response = parseAgentResponse({
      plan: ['Story'],
      operations: [
        { op: 'set_deck_story', story: { topic: 'Systems', tone: longTone } },
      ],
      summary: ['Ok'],
    });
    expect(response.operations[0].op).toBe('set_deck_story');
    if (response.operations[0].op === 'set_deck_story') {
      expect(response.operations[0].story.tone!.length).toBeLessThanOrEqual(STORY_TONE_MAX);
    }

    const applyOp = parseAgentOp({ op: 'set_deck_story', story: { tone: `${'analytical precision '.repeat(9)}finish` } });
    expect(applyOp.op).toBe('set_deck_story');
    if (applyOp.op === 'set_deck_story') {
      expect(applyOp.story.tone!.length).toBeLessThanOrEqual(STORY_TONE_MAX);
      expect(applyOp.story.tone).not.toMatch(/\bfini$/);
    }

    const missingMeta = parseAgentResponse({
      plan: [],
      operations: [{ op: 'set_deck_story', story: { tone: null } }],
      summary: [],
    });
    expect(missingMeta.operations[0]).toEqual({ op: 'set_deck_story', story: {} });

    const cd = await planCreativeDirection('A deck on AI compilers', async () => ({
      audience: 'Compiler engineers',
      purpose: 'Explain IR lowering',
      language: '',
      narrative: 'Source AST -> SSA IR -> Machine code',
      tone: longTone,
      designLanguage: 'Dark computational precision',
      palette: ['#090E1A', '#11192C', '#F4F7FB', '#38BDF8'],
      typePairing: { display: 'Space Grotesk', body: 'Inter' },
      shapeVocabulary: ['tensor gridlines'],
      imageStrategy: 'Inline SVG dataflow graphs',
      motionStrategy: 'Finite reveals settling 1x both',
      transitionStrategy: 'fade',
      layoutVariety: 'No consecutive repeats',
      slides: [{ title: 'IR Lowering', visualConcept: 'Pipeline SVG', composition: 'process-flow-pipeline', layoutClass: 'process' }],
      enrichment: [],
    }));
    expect(cd.tone.length).toBeLessThanOrEqual(STORY_TONE_MAX);
    expect(cd.slides[0].composition).toBe('flow');
    expect(CreativeDirectionSchema.safeParse(cd).success).toBe(true);
  });

  it('keeps deterministic Blueprint + CreativeDirection + fallback shard ops strictly schema-valid across all 8 domains', () => {
    const prompts = [
      'Create a 6-slide presentation on transformer neural architectures for ML engineers',
      'Create a 6-slide lecture on Bronze Age Mediterranean trade networks for university students',
      'Create a 6-slide briefing on quantum electrodynamics and laser optics for physicists',
      'Create a 6-slide Q4 SaaS revenue and GTM board deck for executives',
      'Create a 6-slide environmental science deck on ocean thermohaline circulation',
      'Create a 6-slide architecture presentation on timber cantilever structural systems',
      'Create a 6-slide biomedical presentation on immunology cell pathways for clinicians',
      'Create a 6-slide humanities seminar on Enlightenment philosophy and print culture',
    ];

    for (const intent of prompts) {
      const bp = buildDeterministicBlueprint({ intent, doc: createPresentation('Test') });
      expect(PresentationBlueprintSchema.safeParse(bp).success).toBe(true);
      expect(bp.intentProfile.tone.length).toBeLessThanOrEqual(STORY_TONE_MAX);

      const dir = blueprintToCreativeDirection(bp);
      expect(CreativeDirectionSchema.safeParse(dir).success).toBe(true);
      expect(dir.tone.length).toBeLessThanOrEqual(STORY_TONE_MAX);

      const ops = buildFallbackShardOperations({
        shard: { shardIndex: 0, startSlide: 1, endSlide: 3 },
        totalSlides: 6,
        intent,
        blueprintSlides: bp.slides,
        direction: dir,
        hasExistingSlide: true,
        defaultSlideId: 'slide-1',
      });
      for (const op of ops) {
        expect(AgentOpSchema.safeParse(op).success).toBe(true);
      }
    }
  });

  it('normalizes LLM Architect role/layoutFamily aliases and long tone instead of silently dropping creative blueprints', async () => {
    const llmBp = {
      intentProfile: {
        topic: 'Distributed Databases',
        audience: 'Backend Engineers',
        purpose: 'Compare consensus protocols',
        tone: 'Technical depth and architectural clarity — engineered for distributed systems builders evaluating replication trade-offs under partition faults',
        language: '',
        desiredSlideCount: 3,
        isDeckCreation: true,
        visualDirection: 'dark-technical',
        designDirectives: ['Observatory dark'],
        contentConstraints: [],
        groundedInFiles: false,
      },
      deckTitle: 'Consensus Protocols',
      themeName: 'R1 Midnight Executive',
      narrativeArc: 'Problem -> Raft -> Closing trade-offs',
      designSystem: {
        artDirectionName: 'Observatory Lattice',
        paletteHint: '#090E1A / #38BDF8',
        paletteColors: ['#090E1A', '#11192C', '#38BDF8', '#A78BFA', '#F4F7FB'],
        fontPair: { display: 'Space Grotesk', body: 'Inter' },
        typographyHierarchy: '62 / 44 / 16 px',
        spacingDiscipline: '1280x720 stage',
        visualMotif: 'neural-lattice',
        motionPolicy: 'Finite 1x both',
      },
      slides: [
        { slideNumber: 1, title: 'Consensus at Scale', role: 'hero', layoutFamily: 'cover', composition: 'asymmetric-hero', keyMessage: 'Quorums survive crashes', contentPoints: ['Byzantine vs crash'], visualEvidence: 'Hero lattice SVG', density: 'low' },
        { slideNumber: 2, title: 'Raft Quorum Flow', role: 'diagram', layoutFamily: 'architecture', composition: 'diagram', keyMessage: 'Leader election in ticks', contentPoints: ['Term counter', 'Majority vote'], visualEvidence: 'Leader-follower SVG', density: 'medium' },
        { slideNumber: 3, title: 'Decision Matrix', role: 'closing', layoutFamily: 'conclusion', composition: 'comparison-grid', keyMessage: 'Match model to latency SLA', contentPoints: ['CP vs AP latency'], visualEvidence: 'Two-column table', density: 'medium' },
      ],
    };

    const res = await planPresentationBlueprint({
      intent: 'Create a 3 slide presentation on distributed databases',
      doc: createPresentation('Blank'),
      desiredSlideCount: 3,
      runArchitect: (async () => llmBp) as never,
    });
    expect(res.source).toBe('llm');
    expect(res.blueprint.slides[0].role).toBe('cover');
    expect(res.blueprint.slides[1].layoutFamily).toBe('diagram');
    expect(res.blueprint.slides[2].role).toBe('conclusion');
    expect(res.blueprint.intentProfile.tone.length).toBeLessThanOrEqual(STORY_TONE_MAX);
  });

  it('supports Art Direction names on apply_theme, deep-merges update_theme tokens/mono fonts, and runs through pipeline + validator', () => {
    const doc = applyCommand(createPresentation('Theme Test'), {
      type: 'create_slide',
      label: 'init',
      payload: { name: 'Slide 1' },
    });
    const slideId = doc.slides[0].id;
    const ops = [
      parseAgentOp({ op: 'apply_theme', theme: 'Computational Midnight Lattice' }),
      parseAgentOp({
        op: 'update_theme',
        theme: {
          name: 'Bespoke Lattice',
          variant: 'dark',
          tokens: {
            accent: '#22D3EE',
            canvasGradient: 'linear-gradient(142deg, #090E1A 0%, #17284A 58%, #090E1A 100%)',
          },
          fontPair: { mono: 'Cascadia Code, monospace' },
        },
      }),
    ];

    const pipe = runPipeline(doc, ops, slideId, false);
    expect(pipe.ok).toBe(true);
    if (pipe.ok) {
      expect(pipe.summary.themeChanged).toBe(true);
      expect(pipe.summary.lines.some((l) => l.includes('Bespoke Lattice'))).toBe(true);
      expect(pipe.document.theme?.name).toBe('Bespoke Lattice');
      expect(pipe.document.theme?.tokens?.bg).toBe('#0B1120');
      expect(pipe.document.theme?.tokens?.accent).toBe('#22D3EE');
      expect(pipe.document.theme?.tokens?.canvasGradient).toContain('linear-gradient');
      expect(pipe.document.theme?.fontPair?.mono).toBe('Cascadia Code, monospace');
      expect(pipe.document.theme?.fontPair?.display).toBeTruthy();
      expect(validatePresentation(pipe.document).valid).toBe(true);
    }

    const scope = createRefScope();
    expect(() =>
      translateOp(doc, { op: 'apply_theme', theme: 'Totally Nonexistent Theme' }, scope, slideId),
    ).toThrow(/Unknown theme/i);

    const directUpdate = applyCommand(doc, {
      type: 'update_theme',
      label: 'merge',
      payload: { theme: { tokens: { accent: '#38BDF8' } } },
    });
    expect(directUpdate.theme?.tokens?.bg).toBe(doc.theme?.tokens?.bg);
    expect(directUpdate.theme?.tokens?.accent).toBe('#38BDF8');
  });

  it('handles multi-slide parallel shard generation with legacy alias at operations[0] and long story.tone', async () => {
    const doc = applyCommand(createPresentation('Parallel Runtime Fix'), {
      type: 'create_slide',
      label: 'init',
      payload: { name: 'Slide 1' },
    });
    const slideId = doc.slides[0].id;
    const ctx = buildAgentContext(doc, { slideId, elementIds: [] });
    const bp = buildDeterministicBlueprint({ intent: 'Create a 6-slide presentation on climate ocean circulation', doc, desiredSlideCount: 6 });
    const dir = blueprintToCreativeDirection(bp);
    const budget = createAgentBudget(120_000);

    const longTone =
      'Urgent ecological systems journalism — pairing deep canopy greens and bioluminescent mint telemetry accents for oceanographers and climate analysts';

    const mockRunTurn = (async (_sys: string, userPrompt: string) => {
      if (userPrompt.includes('slides 1–3')) {
        return {
          model: 'gemini-test',
          response: parseAgentResponse({
            plan: ['Build slides 1-3'],
            operations: [
              { type: 'set_theme', theme: 'R1 Ink' },
              { op: 'setTitle', title: 'Ocean Thermohaline Circulation' },
              { op: 'set_deck_story', story: { topic: 'AMOC', tone: longTone } },
              { op: 'rename_slide', slideId, name: 'Cover' },
              { op: 'set_slide_source', slideId, source: { html: '<section class="r1-stage"><h1>AMOC</h1></section>', css: '.r1-stage{width:1280px;height:720px}', js: null } },
              { op: 'add_slide', ref: 's2', name: 'Mechanism' },
              { op: 'update_slide_source', slideRef: 's2', source: { html: '<section class="r1-stage"><h2>Pump</h2></section>', css: '.r1-stage{width:1280px;height:720px}', js: null } },
              { op: 'create_slide', ref: 's3', name: 'Flux' },
              { op: 'set_slide_source', slideRef: 's3', source: { html: '<section class="r1-stage"><h2>Flux</h2></section>', css: '.r1-stage{width:1280px;height:720px}', js: null } },
            ],
            summary: ['Built 1-3'],
            destructive: false,
          }),
        };
      }
      return {
        model: 'gemini-test',
        response: parseAgentResponse({
          plan: ['Build slides 4-6'],
          operations: [4, 5, 6].flatMap((n) => [
            { op: 'create_slide', ref: `s${n}`, name: `Slide ${n}` },
            { op: 'set_slide_source', slideRef: `s${n}`, source: { html: `<section class="r1-stage"><h2>Section ${n}</h2></section>`, css: '.r1-stage{width:1280px;height:720px}', js: null } },
          ]),
          summary: ['Built 4-6'],
          destructive: false,
        }),
      };
    }) as never;

    const parallel = await runParallelDeckGeneration({
      systemPrompt: buildShardSystemPrompt(),
      intent: bp.intentProfile.topic,
      ctx,
      executionSpec: '',
      blueprint: bp,
      requestedSlides: 6,
      defaultSlideId: slideId,
      hasExistingSlide: true,
      tokenBudget: 8000,
      budget,
      direction: dir,
      runTurn: mockRunTurn,
    });

    expect(parallel.fallbackShards).toEqual([]);
    const applied = runPipeline(doc, parallel.operations, slideId, parallel.destructive);
    expect(applied.ok).toBe(true);
    if (applied.ok) {
      expect(applied.document.slides).toHaveLength(6);
      expect(applied.document.story?.tone?.length).toBeLessThanOrEqual(STORY_TONE_MAX);
    }
  });

  it('keeps DesignPlanSchema compatible with all 16 blueprint composition IDs while rejecting unknown compositions', () => {
    for (const id of Object.keys(COMPOSITION_BLUEPRINTS)) {
      const parsed = DesignPlanSchema.safeParse({
        purpose: 'Explain system',
        slidePurpose: 'Show topology',
        contentShape: 'relationship',
        composition: id,
        visualEvidence: 'Layered SVG diagram',
        visualDirection: 'dark-technical',
        palette: ['#090E1A', '#F4F7FB', '#38BDF8'],
        typeScale: '62 / 44 / 16 px',
        layoutStructure: ['kicker', 'diagram'],
        hierarchy: 'Diagram first',
        spacingSystem: '64px margin',
        backgroundTreatment: 'Dark stage',
        alignmentSystem: 'Left aligned',
        dominantVisual: 'Vector diagram',
        informationDensity: 'medium',
        compositionStrategy: '60/40 split',
        motion: 'Finite reveal 1x both',
        notThis: 'Wall of text',
      });
      expect(parsed.success, `Blueprint composition ${id} failed DesignPlanSchema`).toBe(true);
    }

    expect(() =>
      parseDesignArtifact({
        plan: {
          purpose: 'x',
          slidePurpose: 'y',
          contentShape: 'statement',
          composition: 'invented-marquee-xyz',
          visualEvidence: 'z',
          visualDirection: 'editorial',
          palette: ['#000000', '#ffffff'],
          typeScale: '60 / 16',
          layoutStructure: ['title'],
          hierarchy: 'top',
          spacingSystem: 'grid',
          backgroundTreatment: 'flat',
          alignmentSystem: 'left',
          dominantVisual: 'title',
          informationDensity: 'low',
          compositionStrategy: 'minimal',
          notThis: 'bullets',
        },
        design: { html: '<section class="s"><h1>Hi</h1></section>', css: null, js: null },
      }),
    ).toThrow(/Invalid design response/);
  });

  it('surfaces exact bad op value on noRetry failure and aligns prompt constraints & shard length ratio', async () => {
    const t = (async () => ({
      plan: [],
      operations: [{ op: 'teleport_element', elementId: 'x' }],
      summary: [],
      destructive: false,
    })) as unknown as ModelTransport;

    const err = await runAgentTurn('sys', 'user', t, undefined, 2000, { noRetry: true }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AgentError);
    expect((err as AgentError).message).toContain('teleport_element');

    const fullSys = buildAgentSystemPrompt();
    const shardSys = buildShardSystemPrompt();
    expect(shardSys.length).toBeLessThan(fullSys.length * 0.65);
    expect(fullSys).toContain('update_media');
    expect(fullSys).toContain('<=120 chars');
    expect(shardSys).toContain('rename_slide');
    expect(buildRefinementUserPrompt('report', [])).toContain('never invent ops like fix_slide');
  });
});
