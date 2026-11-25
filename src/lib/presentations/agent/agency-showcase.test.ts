import { describe, expect, it } from 'vitest';
import { createPresentation } from '../schema';
import { R1_THEMES } from '../themes';
import { STAGE_BASELINE_CSS, stageCssVars } from '../stage-baseline';
import { exportStandaloneHtml } from '../export-html';
import { validatePresentation } from '../validator';
import { renderR1IconSvg } from '../icons';
import { runPipeline } from './pipeline';
import { inspectPresentation } from './quality';
import { inspectDesignComposition } from './design-review';
import { checkDeckVariety, sceneLayoutSignature } from './creative-direction';
import { buildAgentSystemPrompt } from './prompts';
import { buildDesignSystemPrompt } from './design';
import { buildFallbackSpec } from './enhance';
import type { AgentOp } from './ops-schema';

describe('agency presentation upgrade integration', () => {
  it('registers all 8 agency themes and exposes complete stage CSS vars', () => {
    const names = R1_THEMES.map((t) => t.name);
    expect(names).toContain('R1 Midnight Executive');
    expect(names).toContain('R1 Swiss Neon');
    expect(names).toContain('R1 Obsidian Keynote');
    expect(names).toContain('R1 Parchment');

    const vars = stageCssVars(R1_THEMES.find((t) => t.name === 'R1 Midnight Executive'));
    expect(vars['--r1-bg']).toBe('#0B1120');
    expect(vars['--r1-accent']).toBe('#38BDF8');
    expect(STAGE_BASELINE_CSS).toContain('.r1-kpi-grid');
    expect(STAGE_BASELINE_CSS).toContain('.r1-compare-grid');
    expect(STAGE_BASELINE_CSS).toContain('.r1-timeline-rail');
    expect(STAGE_BASELINE_CSS).toContain('.r1-process-flow');
  });

  it('equips both agent prompts and fallback spec with the Agency UI Kit and SVG icon catalog', () => {
    const agentSys = buildAgentSystemPrompt();
    expect(agentSys).toContain('R1 AGENCY SLIDE UI KIT');
    expect(agentSys).toContain('.r1-kpi-grid');
    expect(agentSys).toContain('INLINE SVG ICON SYSTEM');

    const designSys = buildDesignSystemPrompt();
    expect(designSys).toContain('SHARED R1 AGENCY UI KIT CLASSES');
    expect(designSys).toContain('INLINE SVG ICON SYSTEM');

    const spec = buildFallbackSpec('Create a 7-slide investor deck on AI in Healthcare 2026', null);
    expect(spec.slidePlan).toHaveLength(7);
    expect(spec.technicalNotes).toContain('.r1-kpi-grid');
  });

  it('builds a full 7-slide investor deck cleanly through runPipeline with zero layout or variety defects', () => {
    const base = createPresentation('AI in Healthcare 2026');
    const ops: AgentOp[] = [
      { op: 'apply_theme', theme: 'R1 Midnight Executive' },
      { op: 'create_slide', ref: 's1', name: 'Cover' },
      {
        op: 'set_slide_source',
        slideRef: 's1',
        source: {
          html: `<section class="r1-scene cover-hero"><header class="r1-header-block"><span class="r1-eyebrow">${renderR1IconSvg('heart-pulse', { size: 16 })} Series A Investor Brief · 2026</span><h1 class="cover-title">Clinical AI That Cuts Triage Latency by 68%</h1></header><p class="cover-sub">Autonomous EHR synthesis, real-time sepsis alerts, and zero-trust hospital deployment.</p></section>`,
          css: `.cover-hero { justify-content: center; gap: 28px; background-color: #0B1120; background-image: radial-gradient(circle at 80% 20%, rgba(56,189,248,0.18), transparent 48%); }\n.cover-title { font-size: 72px; line-height: 1.16; max-width: 960px; color: #F8FAFC; }\n.cover-sub { font-size: 24px; color: #94A3B8; max-width: 780px; }`,
          js: '',
        },
      },
      { op: 'create_slide', ref: 's2', name: 'The Problem' },
      {
        op: 'set_slide_source',
        slideRef: 's2',
        source: {
          html: `<section class="r1-scene"><header class="r1-header-block"><span class="r1-eyebrow">The Bottleneck</span><h1 class="slide-h1">Clinicians Spend 49% of Shifts Inside EHR Clicks</h1></header><div class="r1-split-stage"><div class="r1-callout-box"><p class="lead-stat">4.2 hours lost per physician daily to manual chart synthesis and fragmented lab handoffs.</p></div><div class="r1-bento-grid-2"><article class="r1-card">${renderR1IconSvg('alert', { size: 22 })}<h2 class="card-h2">Delayed Escalation</h2><p class="card-p">Early deterioration signals buried across 14 tabs.</p></article><article class="r1-card">${renderR1IconSvg('clock', { size: 22 })}<h2 class="card-h2">Burnout Surge</h2><p class="card-p">After-hours charting drives 34% annual turnover.</p></article></div></div></section>`,
          css: `.slide-h1 { font-size: 56px; line-height: 1.16; color: #F8FAFC; }\n.lead-stat { font-size: 24px; line-height: 1.35; color: #F8FAFC; }\n.card-h2 { font-size: 20px; color: #F8FAFC; }\n.card-p { font-size: 16px; color: #94A3B8; }`,
          js: '',
        },
      },
      { op: 'create_slide', ref: 's3', name: 'Market Size' },
      {
        op: 'set_slide_source',
        slideRef: 's3',
        source: {
          html: `<section class="r1-scene"><header class="r1-header-block"><span class="r1-eyebrow">Market Opportunity</span><h1 class="slide-h1">A \$45B Clinical AI Market Compounding at 38% CAGR</h1></header><div class="r1-kpi-grid"><article class="r1-kpi-card"><p class="r1-kpi-value">\$45.2B</p><p class="r1-kpi-label">2026 Global TAM</p><p class="r1-kpi-delta">+38% YoY growth</p></article><article class="r1-kpi-card"><p class="r1-kpi-value">\$12.8B</p><p class="r1-kpi-label">US Acute Care SAM</p><p class="r1-kpi-delta">6,120 hospitals</p></article><article class="r1-kpi-card"><p class="r1-kpi-value">4.1x</p><p class="r1-kpi-label">Payback ROI</p><p class="r1-kpi-delta">Under 90 days</p></article></div></section>`,
          css: `.slide-h1 { font-size: 56px; line-height: 1.16; color: #F8FAFC; }\n.r1-kpi-value { font-size: 72px; }`,
          js: '',
        },
      },
      { op: 'create_slide', ref: 's4', name: 'How It Works' },
      {
        op: 'set_slide_source',
        slideRef: 's4',
        source: {
          html: `<section class="r1-scene"><header class="r1-header-block"><span class="r1-eyebrow">Architecture</span><h1 class="slide-h1">Real-Time Clinical Pipeline From HL7 Stream to Bedside</h1></header><ol class="r1-process-flow"><li class="r1-process-node"><span class="r1-step-badge">1</span><h2 class="node-h2">Ingest</h2><p class="node-p">FHIR & HL7 streams normalized under 120ms.</p></li><li class="r1-process-node"><span class="r1-step-badge">2</span><h2 class="node-h2">Synthesize</h2><p class="node-p">Multimodal vitals + labs scored with citations.</p></li><li class="r1-process-node"><span class="r1-step-badge">3</span><h2 class="node-h2">Verify</h2><p class="node-p">Deterministic guardrails check contraindications.</p></li><li class="r1-process-node"><span class="r1-step-badge">4</span><h2 class="node-h2">Act</h2><p class="node-p">One-click order sets pushed back to Epic.</p></li></ol></section>`,
          css: `.slide-h1 { font-size: 56px; line-height: 1.16; color: #F8FAFC; }\n.r1-process-flow { list-style: none; padding: 0; margin: 0; }\n.node-h2 { font-size: 22px; color: #F8FAFC; }\n.node-p { font-size: 16px; color: #94A3B8; }`,
          js: '',
        },
      },
      { op: 'create_slide', ref: 's5', name: 'Competitor Comparison' },
      {
        op: 'set_slide_source',
        slideRef: 's5',
        source: {
          html: `<section class="r1-scene"><header class="r1-header-block"><span class="r1-eyebrow">Competitive Edge</span><h1 class="slide-h1">Why Hospitals Replace Legacy Scribes With R1 Clinical</h1></header><div class="r1-compare-grid"><article class="r1-compare-col"><h2 class="col-h2">Legacy EHR Rules</h2><p class="col-p">Static thresholds, 64% false-alarm rate, zero context.</p></article><article class="r1-compare-col"><h2 class="col-h2">Ambient Scribes</h2><p class="col-p">Notes only, no real-time clinical decision support.</p></article><article class="r1-compare-col is-featured"><span class="r1-pill">Our Platform</span><h2 class="col-h2">Autonomous Triage</h2><p class="col-p">Live EHR reasoning, cited alerts, 14-day deployment.</p></article></div></section>`,
          css: `.slide-h1 { font-size: 56px; line-height: 1.16; color: #F8FAFC; }\n.col-h2 { font-size: 24px; color: #F8FAFC; }\n.col-p { font-size: 17px; color: #94A3B8; }`,
          js: '',
        },
      },
      { op: 'create_slide', ref: 's6', name: 'Roadmap' },
      {
        op: 'set_slide_source',
        slideRef: 's6',
        source: {
          html: `<section class="r1-scene"><header class="r1-header-block"><span class="r1-eyebrow">Execution Plan</span><h1 class="slide-h1">12-Month Path to 100 Health Systems</h1></header><ol class="r1-timeline-rail"><li class="r1-timeline-step"><span class="step-date">Q1 2026</span><h2 class="step-h2">FDA 510(k)</h2><p class="step-p">Sepsis & ICU triage clearance.</p></li><li class="r1-timeline-step"><span class="step-date">Q2 2026</span><h2 class="step-h2">Epic App Orchard</h2><p class="step-p">Native single-click rollout.</p></li><li class="r1-timeline-step"><span class="step-date">Q3 2026</span><h2 class="step-h2">25 Live Sites</h2><p class="step-p">\$14M ARR milestone.</p></li><li class="r1-timeline-step"><span class="step-date">Q4 2026</span><h2 class="step-h2">Oncology Module</h2><p class="step-p">Trial matching engine live.</p></li></ol></section>`,
          css: `.slide-h1 { font-size: 56px; line-height: 1.16; color: #F8FAFC; }\n.r1-timeline-rail { list-style: none; padding-left: 0; margin: 0; }\n.step-date { font-size: 13px; font-weight: 700; color: #38BDF8; }\n.step-h2 { font-size: 22px; color: #F8FAFC; }\n.step-p { font-size: 16px; color: #94A3B8; }`,
          js: '',
        },
      },
      { op: 'create_slide', ref: 's7', name: 'Closing CTA' },
      {
        op: 'set_slide_source',
        slideRef: 's7',
        source: {
          html: `<section class="r1-scene close-cta"><header class="r1-header-block"><span class="r1-eyebrow">Series A · \$18M Raise</span><h1 class="close-h1">Join Us in Eliminating Preventable Diagnostic Delay</h1></header><div class="r1-glass-card"><p class="close-p">12 hospital systems signed · \$4.8M contracted ARR · Contact founders for clinical trial data room.</p></div></section>`,
          css: `.close-cta { justify-content: center; gap: 32px; background-color: #0B1120; background-image: linear-gradient(135deg, #0B1120 0%, #172554 100%); }\n.close-h1 { font-size: 64px; line-height: 1.16; max-width: 980px; color: #F8FAFC; }\n.close-p { font-size: 22px; color: #E2E8F0; }`,
          js: '',
        },
      },
    ];

    const res = runPipeline(base, ops, '', true);
    expect(res.ok, res.ok ? '' : JSON.stringify(res.errors)).toBe(true);
    if (!res.ok) return;

    const doc = res.document;
    expect(doc.slides).toHaveLength(7);
    expect(validatePresentation(doc).valid).toBe(true);
    expect(inspectPresentation(doc).weaknesses).toEqual([]);

    const layouts = doc.slides.map((s) => sceneLayoutSignature(s.source?.html ?? '', s.source?.css ?? ''));
    expect(checkDeckVariety(layouts)).toEqual([]);

    for (const s of doc.slides) {
      const review = inspectDesignComposition({ html: s.source!.html, css: s.source!.css, js: s.source!.js }, null);
      expect(review.critiques, `slide ${s.name}`).toEqual([]);
    }

    const exported = exportStandaloneHtml(doc);
    expect(exported).toContain('.r1-kpi-grid');
    expect(exported).toContain('Clinical AI That Cuts Triage Latency by 68%');
  });
});
