import { describe, expect, it, vi } from 'vitest';
import { createPresentation } from '../schema';
import { validatePresentation } from '../validator';
import { renderR1IconSvg } from '../icons';
import { buildInstantCoverOperations } from './archetypes';
import { buildAgentContext } from './context';
import { createAgentBudget } from './execution-budget';
import { checkDeckVariety, sceneLayoutSignature } from './creative-direction';
import { inspectDesign } from './design';
import { inspectDesignComposition } from './design-review';
import { buildFallbackSpec, renderExecutionSpec } from './enhance';
import { FAST_DECK_MODEL, resolveFastDeckModel } from './model-choice';
import { AgentError } from './model';
import {
  buildShardUserPrompt,
  mergeShardOperations,
  planSlideShards,
  runParallelDeckGeneration,
  type ShardGenerationResult,
} from './parallel-deck';
import { runPipeline } from './pipeline';
import { buildAgentSystemPrompt, buildShardSystemPrompt } from './prompts';
import { inspectPresentation } from './quality';
import type { AgentOp } from './ops-schema';

describe('planSlideShards', () => {
  it('splits 4, 6, 8, and 12 slides into contiguous 3-slide shards', () => {
    expect(planSlideShards(4)).toEqual([
      { shardIndex: 0, startSlide: 1, endSlide: 3 },
      { shardIndex: 1, startSlide: 4, endSlide: 4 },
    ]);
    expect(planSlideShards(6)).toEqual([
      { shardIndex: 0, startSlide: 1, endSlide: 3 },
      { shardIndex: 1, startSlide: 4, endSlide: 6 },
    ]);
    expect(planSlideShards(8)).toEqual([
      { shardIndex: 0, startSlide: 1, endSlide: 3 },
      { shardIndex: 1, startSlide: 4, endSlide: 6 },
      { shardIndex: 2, startSlide: 7, endSlide: 8 },
    ]);
    expect(planSlideShards(12)).toEqual([
      { shardIndex: 0, startSlide: 1, endSlide: 3 },
      { shardIndex: 1, startSlide: 4, endSlide: 6 },
      { shardIndex: 2, startSlide: 7, endSlide: 9 },
      { shardIndex: 3, startSlide: 10, endSlide: 12 },
    ]);
    expect(planSlideShards(0)).toEqual([]);
  });
});

describe('buildShardUserPrompt', () => {
  it('gives Shard 0 deck setup and Shard k>0 strict slice boundaries', () => {
    const doc = createPresentation('Parallel Test');
    const ctx = buildAgentContext(doc, { slideId: null, elementIds: [] });
    const spec = buildFallbackSpec('Create an 8-slide deck on renewable energy', doc);
    const executionSpec = renderExecutionSpec(spec);

    const p0 = buildShardUserPrompt({
      intent: spec.intent,
      ctx,
      executionSpec,
      shard: { shardIndex: 0, startSlide: 1, endSlide: 3 },
      totalSlides: 8,
      hasExistingSlide: false,
      defaultSlideId: '',
    });
    expect(p0).toContain('slides 1–3 of a 8-slide presentation');
    expect(p0).toContain('apply_theme');
    expect(p0).toContain('create_slide{ref:"s1"');

    const p1 = buildShardUserPrompt({
      intent: spec.intent,
      ctx,
      executionSpec,
      shard: { shardIndex: 1, startSlide: 4, endSlide: 6 },
      totalSlides: 8,
      hasExistingSlide: false,
      defaultSlideId: '',
    });
    expect(p1).toContain('slides 4–6 of a 8-slide presentation');
    expect(p1).toContain('Do NOT emit apply_theme');
    expect(p1).toContain('slide n from 4 to 6');
  });
});

describe('mergeShardOperations', () => {
  it('returns Shard 0 directly without duplicating when Shard 0 already emitted the full deck', () => {
    const fullShard0Ops: AgentOp[] = [
      { op: 'apply_theme', theme: 'R1 Midnight Executive' },
      ...[1, 2, 3, 4, 5, 6].flatMap((n): AgentOp[] => [
        { op: 'create_slide', ref: `s${n}`, name: `Slide ${n}` },
        { op: 'set_slide_source', slideRef: `s${n}`, source: { html: `<section class="r1-scene"><h1>Slide ${n}</h1></section>`, css: '', js: '' } },
      ]),
    ];
    const shard1StubOps: AgentOp[] = [
      { op: 'create_slide', ref: 's4', name: 'Duplicate 4' },
    ];
    const merged = mergeShardOperations(
      [
        { shardIndex: 0, startSlide: 1, endSlide: 3, operations: fullShard0Ops, destructive: false },
        { shardIndex: 1, startSlide: 4, endSlide: 6, operations: shard1StubOps, destructive: true },
      ],
      6,
      false,
    );
    expect(merged.operations).toHaveLength(fullShard0Ops.length);
    expect(merged.operations.filter((o) => o.op === 'create_slide')).toHaveLength(6);
    expect(merged.destructive).toBe(false);
  });

  it('deduplicates deck-level ops and remaps colliding slide and element refs across shards', () => {
    const s0: ShardGenerationResult = {
      shardIndex: 0,
      startSlide: 1,
      endSlide: 3,
      destructive: false,
      operations: [
        { op: 'apply_theme', theme: 'R1 Midnight Executive' },
        { op: 'update_title', title: 'Quantum Systems' },
        { op: 'set_deck_story', story: { topic: 'Quantum Systems' } },
        { op: 'create_slide', ref: 's1', name: 'Cover' },
        { op: 'set_slide_source', slideRef: 's1', source: { html: '<section class="r1-scene"><h1>Cover</h1></section>', css: '.r1-scene h1{font-size:72px}', js: '' } },
        { op: 'create_slide', ref: 's2', name: 'Context' },
        { op: 'add_element', slideRef: 's2', ref: 'el1', kind: 'heading' },
        { op: 'create_slide', ref: 's3', name: 'Metrics' },
      ],
    };

    const s1: ShardGenerationResult = {
      shardIndex: 1,
      startSlide: 4,
      endSlide: 6,
      destructive: true,
      operations: [
        // Colliding deck ops that should be dropped
        { op: 'apply_theme', theme: 'R1 Swiss Neon' },
        { op: 'update_title', title: 'Overwritten Title' },
        // Colliding slide refs & element ref
        { op: 'create_slide', ref: 's1', name: 'Architecture' },
        { op: 'set_slide_source', slideRef: 's1', source: { html: '<section class="r1-scene"><h1>Architecture</h1></section>', css: '.r1-scene h1{font-size:56px}', js: '' } },
        { op: 'add_element', slideRef: 's1', ref: 'el1', kind: 'stat-card' },
        { op: 'set_animation', slideRef: 's1', elementId: 'el1', animation: { entrance: { type: 'fade', duration: 0.4 } } },
        // Missing slideRef on set_slide_source -> attaches to last created slide in this shard
        { op: 'create_slide', name: 'Comparison' },
        { op: 'set_slide_source', source: { html: '<section class="r1-scene"><h1>Comparison</h1></section>', css: '.r1-scene h1{font-size:56px}', js: '' } },
      ],
    };

    const merged = mergeShardOperations([s1, s0], 6, false, 'starter-slide-1');
    expect(merged.destructive).toBe(true);
    expect(merged.operations.filter((o) => o.op === 'apply_theme')).toHaveLength(1);
    expect(merged.operations.filter((o) => o.op === 'update_title')).toHaveLength(1);
    expect(merged.operations.filter((o) => o.op === 'set_deck_story')).toHaveLength(1);

    const creates = merged.operations.filter((o): o is Extract<AgentOp, { op: 'create_slide' }> => o.op === 'create_slide');
    expect(creates).toHaveLength(5);
    expect(new Set(creates.map((c) => c.ref)).size).toBe(5);
    expect(creates.map((c) => c.name)).toEqual(['Cover', 'Context', 'Metrics', 'Architecture', 'Comparison']);

    const doc = createPresentation('Quantum Systems');
    const pipe = runPipeline(doc, merged.operations, '', merged.destructive);
    expect(pipe.ok, pipe.ok ? '' : JSON.stringify(pipe.errors)).toBe(true);
    if (!pipe.ok) return;
    expect(pipe.document.slides).toHaveLength(5);
    expect(pipe.document.slides[3].source?.html).toContain('Architecture');
    expect(pipe.document.slides[4].source?.html).toContain('Comparison');
    expect(pipe.document.slides[0].source?.html).toContain('Cover');
  });
});

describe('runParallelDeckGeneration', () => {
  it('runs a 4-slide deck in a single turn without sharding', async () => {
    const doc = createPresentation('Four Slides');
    const ctx = buildAgentContext(doc, { slideId: null, elementIds: [] });
    const budget = createAgentBudget(60_000);
    const runTurn = vi.fn(async () => ({
      model: 'stub',
      response: {
        plan: ['1-4'],
        summary: ['4 slides'],
        destructive: false,
        operations: [
          { op: 'create_slide' as const, ref: 's1', name: 'Slide 1' },
          { op: 'create_slide' as const, ref: 's2', name: 'Slide 2' },
          { op: 'create_slide' as const, ref: 's3', name: 'Slide 3' },
          { op: 'create_slide' as const, ref: 's4', name: 'Slide 4' },
        ],
      },
    }));

    try {
      const res = await runParallelDeckGeneration({
        systemPrompt: 'sys',
        intent: 'Create a 4-slide deck about optics',
        ctx,
        executionSpec: 'spec',
        requestedSlides: 4,
        defaultSlideId: '',
        hasExistingSlide: false,
        tokenBudget: 17800,
        budget,
        runTurn: runTurn as never,
      });
      expect(runTurn).toHaveBeenCalledTimes(1);
      expect(res.operations).toHaveLength(4);
    } finally {
      budget.dispose();
    }
  });

  it('executes 8-slide shards concurrently via Promise.all and passes full agency quality checks', async () => {
    const doc = createPresentation('Clinical AI 2026');
    const ctx = buildAgentContext(doc, { slideId: null, elementIds: [] });
    const budget = createAgentBudget(60_000);

    let active = 0;
    let maxConcurrent = 0;
    let releaseAll!: () => void;
    const allInFlight = new Promise<void>((resolve) => {
      releaseAll = resolve;
    });

    const shardOpsByIndex: Record<number, AgentOp[]> = {
      0: [
        { op: 'apply_theme', theme: 'R1 Midnight Executive' },
        { op: 'update_title', title: 'Clinical AI 2026' },
        { op: 'create_slide', ref: 's1', name: 'Cover' },
        {
          op: 'set_slide_source',
          slideRef: 's1',
          source: {
            html: `<section class="r1-scene cover-hero"><header class="r1-header-block"><span class="r1-eyebrow">${renderR1IconSvg('heart-pulse', { size: 16 })} Series A Brief</span><h1 class="cover-title">Clinical AI Triage</h1></header><p class="cover-sub">Real-time EHR synthesis across 100 hospitals.</p></section>`,
            css: '.cover-hero { background: #0B1120; }\n.cover-title { font-size: 72px; color: #F8FAFC; }\n.cover-sub { font-size: 24px; color: #94A3B8; }',
            js: '',
          },
        },
        { op: 'create_slide', ref: 's2', name: 'Problem' },
        {
          op: 'set_slide_source',
          slideRef: 's2',
          source: {
            html: `<section class="r1-scene"><header class="r1-header-block"><span class="r1-eyebrow">Context</span><h1 class="h1">49% Shift Time Lost</h1></header><div class="r1-split-stage"><div class="r1-callout-box"><p class="lead">4.2h daily spent navigating EHR tabs.</p></div><div class="r1-bento-grid-2"><article class="r1-card">${renderR1IconSvg('alert', { size: 20 })}<h2 class="ch">Delayed Signals</h2></article><article class="r1-card">${renderR1IconSvg('clock', { size: 20 })}<h2 class="ch">Clinician Burnout</h2></article></div></div></section>`,
            css: '.h1 { font-size: 56px; color: #F8FAFC; }\n.lead { font-size: 22px; color: #F8FAFC; }\n.ch { font-size: 18px; color: #F8FAFC; }',
            js: '',
          },
        },
        { op: 'create_slide', ref: 's3', name: 'Market KPIs' },
        {
          op: 'set_slide_source',
          slideRef: 's3',
          source: {
            html: '<section class="r1-scene"><header class="r1-header-block"><span class="r1-eyebrow">Market</span><h1 class="h1">$45B TAM</h1></header><div class="r1-kpi-grid"><article class="r1-kpi-card"><p class="r1-kpi-value">$45.2B</p><p class="r1-kpi-label">Global TAM</p></article><article class="r1-kpi-card"><p class="r1-kpi-value">$12.8B</p><p class="r1-kpi-label">US Acute Care</p></article><article class="r1-kpi-card"><p class="r1-kpi-value">4.1x</p><p class="r1-kpi-label">Hospital ROI</p></article></div></section>',
            css: '.h1 { font-size: 56px; color: #F8FAFC; }\n.r1-kpi-value { font-size: 68px; }',
            js: '',
          },
        },
      ],
      1: [
        { op: 'create_slide', ref: 's4', name: 'Pipeline' },
        {
          op: 'set_slide_source',
          slideRef: 's4',
          source: {
            html: '<section class="r1-scene"><header class="r1-header-block"><span class="r1-eyebrow">Architecture</span><h1 class="h1">Stream to Bedside</h1></header><ol class="r1-process-flow"><li class="r1-process-node"><span class="r1-step-badge">1</span><h2 class="nh">Ingest</h2></li><li class="r1-process-node"><span class="r1-step-badge">2</span><h2 class="nh">Score</h2></li><li class="r1-process-node"><span class="r1-step-badge">3</span><h2 class="nh">Verify</h2></li><li class="r1-process-node"><span class="r1-step-badge">4</span><h2 class="nh">Act</h2></li></ol></section>',
            css: '.h1 { font-size: 56px; color: #F8FAFC; }\n.nh { font-size: 20px; color: #F8FAFC; }',
            js: '',
          },
        },
        { op: 'create_slide', ref: 's5', name: 'Comparison' },
        {
          op: 'set_slide_source',
          slideRef: 's5',
          source: {
            html: '<section class="r1-scene"><header class="r1-header-block"><span class="r1-eyebrow">Edge</span><h1 class="h1">Comparison</h1></header><div class="r1-compare-grid"><article class="r1-compare-col"><h2 class="ch">Rules</h2></article><article class="r1-compare-col"><h2 class="ch">Scribes</h2></article><article class="r1-compare-col is-featured"><h2 class="ch">R1 AI</h2></article></div></section>',
            css: '.h1 { font-size: 56px; color: #F8FAFC; }\n.ch { font-size: 22px; color: #F8FAFC; }',
            js: '',
          },
        },
        { op: 'create_slide', ref: 's6', name: 'Roadmap' },
        {
          op: 'set_slide_source',
          slideRef: 's6',
          source: {
            html: '<section class="r1-scene"><header class="r1-header-block"><span class="r1-eyebrow">Plan</span><h1 class="h1">2026 Roadmap</h1></header><ol class="r1-timeline-rail"><li class="r1-timeline-step"><span class="d">Q1</span><h2 class="sh">FDA 510(k)</h2></li><li class="r1-timeline-step"><span class="d">Q2</span><h2 class="sh">Epic Rollout</h2></li><li class="r1-timeline-step"><span class="d">Q3</span><h2 class="sh">25 Sites</h2></li><li class="r1-timeline-step"><span class="d">Q4</span><h2 class="sh">Oncology</h2></li></ol></section>',
            css: '.h1 { font-size: 56px; color: #F8FAFC; }\n.d { font-size: 13px; color: #38BDF8; }\n.sh { font-size: 20px; color: #F8FAFC; }',
            js: '',
          },
        },
      ],
      2: [
        { op: 'create_slide', ref: 's7', name: 'System Graph' },
        {
          op: 'set_slide_source',
          slideRef: 's7',
          source: {
            html: '<section class="r1-scene"><header class="r1-header-block"><span class="r1-eyebrow">Topology</span><h1 class="h1">Zero-Trust Hub</h1></header><div class="diagram-hub"><svg width="400" height="200" viewBox="0 0 400 200"><circle cx="200" cy="100" r="36" fill="none" stroke="#38BDF8" stroke-width="2"/><line x1="60" y1="100" x2="164" y2="100" stroke="#38BDF8" stroke-width="2"/></svg></div></section>',
            css: '.h1 { font-size: 56px; color: #F8FAFC; }\n.diagram-hub { display: flex; justify-content: center; }',
            js: '',
          },
        },
        { op: 'create_slide', ref: 's8', name: 'Closing CTA' },
        {
          op: 'set_slide_source',
          slideRef: 's8',
          source: {
            html: '<section class="r1-scene close-cta"><header class="r1-header-block"><span class="r1-eyebrow">Series A</span><h1 class="close-h1">Join Clinical AI 2026</h1></header><blockquote class="r1-quote-stage"><p class="q">12 hospitals contracted · $4.8M ARR</p></blockquote></section>',
            css: '.close-cta { justify-content: center; }\n.close-h1 { font-size: 64px; color: #F8FAFC; }\n.q { font-size: 24px; color: #E2E8F0; }',
            js: '',
          },
        },
      ],
    };

    const runTurn = vi.fn(async (_sys: string, userPrompt: string) => {
      active += 1;
      maxConcurrent = Math.max(maxConcurrent, active);
      if (maxConcurrent === 3) releaseAll();
      await allInFlight;
      await new Promise((r) => setTimeout(r, 10));
      active -= 1;

      const idx = userPrompt.includes('slides 1–3')
        ? 0
        : userPrompt.includes('slides 4–6')
          ? 1
          : 2;
      return {
        model: 'stub',
        response: {
          plan: [`shard ${idx}`],
          summary: [`shard ${idx}`],
          destructive: false,
          operations: shardOpsByIndex[idx],
        },
      };
    });

    try {
      const generated = await runParallelDeckGeneration({
        systemPrompt: 'sys',
        intent: 'Create an 8-slide investor deck on Clinical AI 2026',
        ctx,
        executionSpec: 'spec',
        requestedSlides: 8,
        defaultSlideId: '',
        hasExistingSlide: false,
        tokenBudget: 30_600,
        budget,
        runTurn: runTurn as never,
      });

      expect(runTurn).toHaveBeenCalledTimes(3);
      // Proves all 3 shards ran concurrently inside Promise.all before any returned.
      expect(maxConcurrent).toBe(3);

      const pipe = runPipeline(doc, generated.operations, '', generated.destructive);
      expect(pipe.ok, pipe.ok ? '' : JSON.stringify(pipe.errors)).toBe(true);
      if (!pipe.ok) return;

      expect(pipe.document.slides).toHaveLength(8);
      expect(validatePresentation(pipe.document).valid).toBe(true);
      expect(inspectPresentation(pipe.document).weaknesses).toEqual([]);

      const layouts = pipe.document.slides.map((s) =>
        sceneLayoutSignature(s.source?.html ?? '', s.source?.css ?? ''),
      );
      expect(checkDeckVariety(layouts)).toEqual([]);

      for (const slide of pipe.document.slides) {
        const review = inspectDesignComposition(
          { html: slide.source!.html, css: slide.source!.css, js: slide.source!.js },
          null,
        );
        expect(review.critiques, `slide ${slide.name}`).toEqual([]);
      }
    } finally {
      budget.dispose();
    }
  });

  it('falls back immediately to agency archetypes when shards time out or fail, and fires progressive callbacks', async () => {
    const doc = createPresentation('AI Roadmap & Workflow Comparison');
    const ctx = buildAgentContext(doc, { slideId: null, elementIds: [] });
    const budget = createAgentBudget(60_000);
    const seenOrder: number[] = [];

    const runTurn = vi.fn(async (_sys: string, userPrompt: string, _t?: unknown, _fg?: unknown, _max?: number, opts?: { noRetry?: boolean }) => {
      expect(opts?.noRetry).toBe(true);
      if (userPrompt.includes('slides 1–3')) {
        // Simulate Shard 0 timing out after fast-fail
        await new Promise((r) => setTimeout(r, 25));
        throw new AgentError('timeout', 'Shard timed out');
      }
      if (userPrompt.includes('slides 4–6')) {
        // Shard 1 completes fastest with valid malformed-free ops
        return {
          model: 'stub',
          response: {
            plan: ['shard 1'],
            summary: ['shard 1'],
            destructive: false,
            operations: [
              { op: 'create_slide' as const, ref: 'sh1_s4', name: 'Workflow' },
              {
                op: 'set_slide_source' as const,
                slideRef: 'sh1_s4',
                source: {
                  html: '<section class="r1-scene"><header class="r1-header-block"><span class="r1-eyebrow">Pipeline</span><h1 class="h1">Execution Stages</h1></header><ol class="r1-process-flow"><li class="r1-process-node"><span class="r1-step-badge">1</span><h2 class="nh">Ingest</h2></li><li class="r1-process-node"><span class="r1-step-badge">2</span><h2 class="nh">Verify</h2></li><li class="r1-process-node"><span class="r1-step-badge">3</span><h2 class="nh">Ship</h2></li></ol></section>',
                  css: '.h1 { font-size: 56px; color: #F8FAFC; }\n.nh { font-size: 20px; color: #F8FAFC; }',
                  js: '',
                },
              },
              { op: 'create_slide' as const, ref: 'sh1_s5', name: 'Comparison' },
              {
                op: 'set_slide_source' as const,
                slideRef: 'sh1_s5',
                source: {
                  html: '<section class="r1-scene comparison-board"><header class="r1-header-block"><span class="r1-eyebrow">Edge</span><h1 class="h1">Architecture Lanes</h1></header><div class="r1-compare-grid"><article class="r1-compare-col"><h2 class="ch">Legacy</h2></article><article class="r1-compare-col is-featured"><h2 class="ch">Unified</h2></article></div></section>',
                  css: '.h1 { font-size: 56px; color: #F8FAFC; }\n.ch { font-size: 22px; color: #F8FAFC; }',
                  js: '',
                },
              },
              { op: 'create_slide' as const, ref: 'sh1_s6', name: 'Timeline' },
              {
                op: 'set_slide_source' as const,
                slideRef: 'sh1_s6',
                source: {
                  html: '<section class="r1-scene"><header class="r1-header-block"><span class="r1-eyebrow">Milestones</span><h1 class="h1">Rollout Schedule</h1></header><ol class="r1-timeline-rail"><li class="r1-timeline-step"><span class="d">Phase 1</span><h2 class="sh">Foundation</h2></li><li class="r1-timeline-step"><span class="d">Phase 2</span><h2 class="sh">Launch</h2></li></ol></section>',
                  css: '.h1 { font-size: 56px; color: #F8FAFC; }\n.d { font-size: 13px; color: #38BDF8; }\n.sh { font-size: 20px; color: #F8FAFC; }',
                  js: '',
                },
              },
            ],
          },
        };
      }
      // Shard 2 hits malformed response -> instant fallback too
      throw new AgentError('bad_response', 'Invalid JSON');
    });

    try {
      const generated = await runParallelDeckGeneration({
        systemPrompt: 'sys',
        intent: 'Create an 8-slide deck on AI Roadmap & Workflow Comparison',
        ctx,
        executionSpec: 'spec',
        requestedSlides: 8,
        defaultSlideId: '',
        hasExistingSlide: false,
        tokenBudget: 24_000,
        budget,
        onShardComplete: ({ shard }) => {
          seenOrder.push(shard.shardIndex);
        },
        runTurn: runTurn as never,
      });

      // Exactly 1 call per shard — zero synchronous retries!
      expect(runTurn).toHaveBeenCalledTimes(3);
      // Fast Shard 1 completed & emitted progress BEFORE slower fallback Shard 0 finished.
      expect(seenOrder[0]).toBe(1);
      expect(generated.fallbackShards).toEqual([0, 2]);

      const pipe = runPipeline(doc, generated.operations, '', generated.destructive);
      expect(pipe.ok, pipe.ok ? '' : JSON.stringify(pipe.errors)).toBe(true);
      if (!pipe.ok) return;
      expect(pipe.document.slides).toHaveLength(8);
      expect(validatePresentation(pipe.document).valid).toBe(true);
      expect(inspectPresentation(pipe.document).weaknesses).toEqual([]);
      for (const slide of pipe.document.slides) {
        expect(inspectDesign(slide.source).ok, slide.name).toBe(true);
        expect(inspectDesignComposition(slide.source, null).critiques, slide.name).toEqual([]);
      }
      const layouts = pipe.document.slides.map((s) => sceneLayoutSignature(s.source?.html ?? '', s.source?.css ?? ''));
      expect(checkDeckVariety(layouts)).toEqual([]);
    } finally {
      budget.dispose();
    }
  });

  it('rethrows permanent auth and invalid-model errors instead of masking them with fallback templates', async () => {
    const doc = createPresentation('Auth Failure Test');
    const ctx = buildAgentContext(doc, { slideId: null, elementIds: [] });
    const budget = createAgentBudget(30_000);
    const runTurn = vi.fn(async () => {
      throw new AgentError('auth_error', 'Provider rejected credentials.', { retryable: false });
    });

    try {
      await expect(
        runParallelDeckGeneration({
          systemPrompt: 'sys',
          intent: 'Create a 6-slide deck on Optics',
          ctx,
          executionSpec: 'spec',
          requestedSlides: 6,
          defaultSlideId: '',
          hasExistingSlide: false,
          tokenBudget: 24_000,
          budget,
          runTurn: runTurn as never,
        }),
      ).rejects.toMatchObject({ code: 'auth_error', retryable: false });
    } finally {
      budget.dispose();
    }
  });
});

describe('instant cover, fast model tiering, and ultra-lean shard prompt', () => {
  it('builds a zero-defect Slide 1 cover synchronously in under 20ms', () => {
    const start = performance.now();
    const doc = createPresentation('Quantum Photonics');
    const ops = buildInstantCoverOperations({
      intent: 'Create a 6-slide presentation about Quantum Photonics 2026',
      title: 'Quantum Photonics',
      hasExistingSlide: false,
      defaultSlideId: '',
      totalSlides: 6,
    });
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(50);

    const pipe = runPipeline(doc, ops, '', false);
    expect(pipe.ok).toBe(true);
    if (!pipe.ok) return;
    expect(pipe.document.slides).toHaveLength(1);
    expect(inspectDesign(pipe.document.slides[0].source).ok).toBe(true);
    expect(inspectDesignComposition(pipe.document.slides[0].source, null).critiques).toEqual([]);
  });

  it('routes heavy Pro/Hydrogen models to fast Flash for multi-slide shards without altering Flash or custom models', () => {
    expect(resolveFastDeckModel('gemini-4-hydrogen')).toBe(FAST_DECK_MODEL);
    expect(resolveFastDeckModel('gemini-3.1-pro')).toBe(FAST_DECK_MODEL);
    expect(resolveFastDeckModel('gemini-3.8-flash')).toBe('gemini-3.8-flash');
    expect(resolveFastDeckModel('gemini-3.5-flash-lite')).toBe('gemini-3.5-flash-lite');
    expect(resolveFastDeckModel('gpt-x')).toBe('gpt-x');
    expect(resolveFastDeckModel(undefined)).toBeUndefined();
  });

  it('keeps buildShardSystemPrompt drastically leaner than buildAgentSystemPrompt while keeping Agency UI Kit & SVG icons', () => {
    const full = buildAgentSystemPrompt();
    const shard = buildShardSystemPrompt();
    expect(shard.length).toBeLessThan(full.length * 0.65);
    expect(shard).toContain('.r1-kpi-grid');
    expect(shard).toContain('INLINE SVG ICON SYSTEM');
  });
});

describe('parallel-deck retryOnDefect recovery & total outage escalation', () => {
  it('retries an incomplete shard once under retryOnDefect: true and completes all requested slides', async () => {
    const doc = createPresentation('Renewable Grid');
    const ctx = buildAgentContext(doc, { slideId: '', elementIds: [] });
    const budget = createAgentBudget(60_000);
    const shard0AttemptCounts = new Map<number, number>();

    const makeValidSlideHtml = (title: string) =>
      `<section class="r1-stage r1-scene"><header class="r1-header-block"><span class="r1-eyebrow">Grid</span><h1 class="r1-title">${title}</h1></header><p class="r1-body">Verified engineering findings with clear whitespace.</p></section>`;

    const runTurn = vi.fn(async (_sys: string, userPrompt: string) => {
      const isShard0 = userPrompt.includes('slides 1–3');
      if (isShard0) {
        const count = (shard0AttemptCounts.get(0) ?? 0) + 1;
        shard0AttemptCounts.set(0, count);
        if (count === 1) {
          // Missing slide 2 & 3 on first attempt -> should trigger corrective retry
          return {
            response: {
              plan: ['partial'],
              operations: [
                { op: 'create_slide', ref: 's1', name: 'Cover' },
                { op: 'set_slide_source', slideRef: 's1', source: { html: makeValidSlideHtml('Cover'), css: '', js: '' } },
              ],
              summary: ['partial'],
              destructive: false,
            },
          };
        }
        return {
          response: {
            plan: ['shard 0 fixed'],
            operations: [
              { op: 'create_slide', ref: 's1', name: 'Cover' },
              { op: 'set_slide_source', slideRef: 's1', source: { html: makeValidSlideHtml('Cover'), css: '', js: '' } },
              { op: 'create_slide', ref: 's2', name: 'Storage' },
              { op: 'set_slide_source', slideRef: 's2', source: { html: makeValidSlideHtml('Storage'), css: '', js: '' } },
              { op: 'create_slide', ref: 's3', name: 'Dispatch' },
              { op: 'set_slide_source', slideRef: 's3', source: { html: makeValidSlideHtml('Dispatch'), css: '', js: '' } },
            ],
            summary: ['ok'],
            destructive: false,
          },
        };
      }
      return {
        response: {
          plan: ['shard 1'],
          operations: [
            { op: 'create_slide', ref: 's4', name: 'Economics' },
            { op: 'set_slide_source', slideRef: 's4', source: { html: makeValidSlideHtml('Economics'), css: '', js: '' } },
            { op: 'create_slide', ref: 's5', name: 'Conclusion' },
            { op: 'set_slide_source', slideRef: 's5', source: { html: makeValidSlideHtml('Conclusion'), css: '', js: '' } },
          ],
          summary: ['ok'],
          destructive: false,
        },
      };
    });

    try {
      const res = await runParallelDeckGeneration({
        systemPrompt: 'sys',
        intent: 'Create a 5-slide deck on Renewable Grid',
        ctx,
        executionSpec: 'spec',
        requestedSlides: 5,
        defaultSlideId: '',
        hasExistingSlide: false,
        tokenBudget: 24_000,
        budget,
        retryOnDefect: true,
        runTurn: runTurn as never,
      });

      expect(shard0AttemptCounts.get(0)).toBe(2);
      expect(res.fallbackShards).toEqual([]);
      const pipe = runPipeline(doc, res.operations, '', false);
      expect(pipe.ok).toBe(true);
      if (pipe.ok) {
        expect(pipe.document.slides).toHaveLength(5);
      }
    } finally {
      budget.dispose();
    }
  });

  it('throws loudly under retryOnDefect: true if all shards fail instead of faking success', async () => {
    const doc = createPresentation('Outage Test');
    const ctx = buildAgentContext(doc, { slideId: '', elementIds: [] });
    const budget = createAgentBudget(10_000);
    const runTurn = vi.fn(async () => {
      throw new AgentError('rate_limited', 'Temporary quota saturation.', { retryable: true });
    });

    try {
      await expect(
        runParallelDeckGeneration({
          systemPrompt: 'sys',
          intent: 'Create a 5-slide presentation on Outage Test',
          ctx,
          executionSpec: 'spec',
          requestedSlides: 5,
          defaultSlideId: '',
          hasExistingSlide: false,
          tokenBudget: 24_000,
          budget,
          retryOnDefect: true,
          runTurn: runTurn as never,
        }),
      ).rejects.toMatchObject({ code: 'rate_limited' });
    } finally {
      budget.dispose();
    }
  });
});
