// ─── R1 Presentation Agent: pre-compiled agency slide archetypes ──────────────
//
// Deterministic, <1ms HTML/CSS/SVG slide generators used for two jobs:
//   1. Instant Cover Draft: emitted on NDJSON event #1 so Slide 1 renders
//      immediately while parallel shards stream in behind it.
//   2. Zero-Hang Shard Fallback: if any parallel shard worker times out or
//      returns unusable output, the shard resolves immediately to these
//      agency-grade, theme-matched archetypes rather than stalling on retries.
//
// Every archetype uses semantic HTML, .r1-* Agency UI Kit classes backed by
// theme CSS variables, explicit px typography hierarchy (>=56px headlines),
// inline Lucide SVG icons, zero emojis, zero clichés, and zero invented facts.

import { inferIconForText, renderR1IconSvg } from '../icons';
import { getTheme, type ThemeDef } from '../themes';
import type { CreativeDirection } from './creative-direction';
import type { AgentOp } from './ops-schema';

export type ArchetypeFamily =
  | 'hero'
  | 'metric'
  | 'process'
  | 'comparison'
  | 'timeline'
  | 'diagram'
  | 'grid'
  | 'close';

const MIDDLE_ROTATION: readonly ArchetypeFamily[] = [
  'grid',
  'metric',
  'process',
  'comparison',
  'timeline',
  'diagram',
];

const BANNED_COPY_RE =
  /\b(unlock|elevate|empower|dive into|the art of|in today'?s fast-paced world|game-changer|welcome to|take it to the next level|revolutioni[sz]e|lorem ipsum|title goes here|feature 1|slide title|headline goes here|subtitle text)\b/gi;

function escHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function scrubCopy(raw: string, maxLen = 84): string {
  const cleaned = String(raw ?? '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(BANNED_COPY_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

/** Extract a concise deck subject phrase from a natural-language request. */
export function deriveSubjectPhrase(intent: string, fallbackTitle?: string): string {
  if (fallbackTitle && fallbackTitle.trim().length > 2) {
    const clean = scrubCopy(fallbackTitle, 72);
    if (clean) return clean;
  }
  const stripped = String(intent ?? '')
    .replace(/^(please\s+)?(create|build|make|generate|design|produce|draft|write)\s+(a|an|me)?\s*/i, '')
    .replace(/^\d+\s*[- ]?slides?\s*(deck|presentation|keynote)?\s*(about|on|for|covering)?\s*/i, '')
    .replace(/^(deck|presentation|keynote|slides?)\s*(about|on|for|covering)?\s*/i, '')
    .split(/[.;\n]/)[0]
    ?.trim() ?? '';
  const candidate = scrubCopy(stripped, 68);
  return candidate || 'Strategic Briefing';
}

/** Pick the highest-contrast R1 theme matching the brief when none was explicitly forced. */
export function pickAgencyThemeName(intent: string, currentThemeName?: string): string {
  const lowered = String(intent ?? '').toLowerCase();
  if (/\b(neon|cyber|futur|crypto|devtool|fintech|terminal)\b/.test(lowered)) {
    return 'R1 Swiss Neon';
  }
  if (/\b(keynote|product launch|hardware|apple|luxury|cinema)\b/.test(lowered)) {
    return 'R1 Obsidian Keynote';
  }
  if (/\b(parchment|humanities|history|culture|literary|classic)\b/.test(lowered)) {
    return 'R1 Parchment';
  }
  if (/\b(data|analytics|benchmark|metrics|research report|audit)\b/.test(lowered)) {
    return 'R1 Data';
  }
  if (/\b(editorial|academic|lecture|university|essay|magazine)\b/.test(lowered)) {
    return 'R1 Editorial';
  }
  if (/\b(minimal|clean|white)\b/.test(lowered)) {
    return 'R1 Minimal';
  }
  if (/\b(investor|pitch|saas|ai|cloud|enterprise|executive|series [abc]|roadmap)\b/.test(lowered)) {
    return 'R1 Midnight Executive';
  }
  if (currentThemeName && currentThemeName.trim().length > 0) {
    return getTheme(currentThemeName).name;
  }
  return 'R1 Midnight Executive';
}

function slideTopicFromPlan(
  slideNumber: number,
  totalSlides: number,
  subject: string,
  slidePlan?: string[],
  direction?: CreativeDirection,
): { title: string; subtitle: string; family: ArchetypeFamily } {
  const dirSlide = direction?.slides?.[slideNumber - 1];
  const rawPlanLine = slidePlan?.[slideNumber - 1] ?? dirSlide?.title ?? '';
  const strippedPlan = rawPlanLine
    .replace(/^slide\s*\d+\s*:\s*/i, '')
    .replace(/^close\s*:\s*/i, '')
    .replace(/—\s*[^—]+$/, '')
    .trim();

  let family: ArchetypeFamily;
  if (slideNumber === 1) {
    family = 'hero';
  } else if (totalSlides > 1 && slideNumber === totalSlides) {
    family = 'close';
  } else {
    family = MIDDLE_ROTATION[(slideNumber - 2) % MIDDLE_ROTATION.length];
  }

  const defaultTitles: Record<ArchetypeFamily, string> = {
    hero: subject,
    metric: 'Key Metrics & Target Baseline',
    process: 'Core Operating Workflow',
    comparison: 'Strategic Options & Trade-Offs',
    timeline: 'Phased Execution Milestones',
    diagram: 'Core System Topology',
    grid: 'Foundational Architecture Pillars',
    close: 'Decisive Next Steps',
  };

  const usablePlan =
    strippedPlan &&
    !/develop the next part|open with the single idea|takeaway or call to action/i.test(strippedPlan)
      ? scrubCopy(strippedPlan, 64)
      : '';

  const title = usablePlan || scrubCopy(defaultTitles[family], 64) || subject;
  const subtitle = scrubCopy(
    dirSlide?.visualConcept && !/carry beat|open on the single claim/i.test(dirSlide.visualConcept)
      ? dirSlide.visualConcept
      : `Structured view covering ${title}`,
    96,
  );

  return { title, subtitle, family };
}

function themeStyleBlock(theme: ThemeDef): string {
  return [
    `--slide-bg: var(--r1-bg, ${theme.tokens.bg});`,
    `--slide-surface: var(--r1-surface, ${theme.tokens.surface});`,
    `--slide-text: var(--r1-text, ${theme.tokens.text});`,
    `--slide-muted: var(--r1-muted, ${theme.tokens.muted});`,
    `--slide-accent: var(--r1-accent, ${theme.tokens.accent});`,
    `--slide-line: var(--r1-line, ${theme.tokens.line});`,
  ].join('\n  ');
}

function renderArchetypeScene(args: {
  family: ArchetypeFamily;
  slideNumber: number;
  totalSlides: number;
  title: string;
  subtitle: string;
  subject: string;
  theme: ThemeDef;
}): { html: string; css: string; js: string; narrative: { purpose: string; keyMessage: string; visualFocus: string } } {
  const { family, slideNumber, totalSlides, title, subtitle, subject, theme } = args;
  const icon = inferIconForText(`${subject} ${title}`);
  const safeTitle = escHtml(title);
  const safeSub = escHtml(subtitle);
  const safeSubject = escHtml(subject);
  const vars = themeStyleBlock(theme);
  const accent = theme.tokens.accent ?? '#38BDF8';
  const line = theme.tokens.line ?? '#334155';

  switch (family) {
    case 'hero': {
      const iconSvg = renderR1IconSvg(icon, { size: 18, color: 'currentColor' });
      const html = [
        `<section class="r1-scene cover-hero">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">${iconSvg} ${safeSubject}</span>`,
        `    <h1 class="cover-headline">${safeTitle}</h1>`,
        `  </header>`,
        `  <p class="cover-thesis">${safeSub}</p>`,
        `  <footer class="r1-glass-card cover-footer">`,
        `    <p class="cover-meta">Slide 1 of ${totalSlides} · Executive Briefing · Visual System: ${escHtml(theme.name)}</p>`,
        `  </footer>`,
        `</section>`,
      ].join('\n');
      const css = [
        `.cover-hero {`,
        `  ${vars}`,
        `  justify-content: center;`,
        `  gap: 28px;`,
        `  background-color: var(--slide-bg);`,
        `  background-image: radial-gradient(circle at 84% 18%, color-mix(in srgb, var(--slide-accent) 18%, transparent), transparent 52%);`,
        `}`,
        `.cover-headline {`,
        `  font-size: 72px;`,
        `  line-height: 1.12;`,
        `  max-width: 980px;`,
        `  color: var(--slide-text);`,
        `}`,
        `.cover-thesis {`,
        `  font-size: 24px;`,
        `  line-height: 1.4;`,
        `  max-width: 780px;`,
        `  color: var(--slide-muted);`,
        `}`,
        `.cover-footer {`,
        `  max-width: 720px;`,
        `  padding: 14px 20px;`,
        `}`,
        `.cover-meta {`,
        `  font-size: 15px;`,
        `  font-weight: 600;`,
        `  color: var(--slide-text);`,
        `  margin: 0;`,
        `}`,
      ].join('\n');
      return {
        html,
        css,
        js: '',
        narrative: { purpose: 'Opening cover claim', keyMessage: title, visualFocus: '72px display headline' },
      };
    }

    case 'metric': {
      const i1 = renderR1IconSvg('chart', { size: 22, color: 'currentColor' });
      const i2 = renderR1IconSvg('target', { size: 22, color: 'currentColor' });
      const i3 = renderR1IconSvg('trend-up', { size: 22, color: 'currentColor' });
      const html = [
        `<section class="r1-scene metric-board">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">Measurement · Slide ${slideNumber}</span>`,
        `    <h1 class="scene-heading">${safeTitle}</h1>`,
        `  </header>`,
        `  <div class="r1-kpi-grid">`,
        `    <article class="r1-kpi-card">`,
        `      <span class="kpi-icon">${i1}</span>`,
        `      <div class="r1-kpi-value">01</div>`,
        `      <h2 class="r1-kpi-label">Primary Baseline</h2>`,
        `      <span class="r1-kpi-delta">Measured signal anchored to scope</span>`,
        `    </article>`,
        `    <article class="r1-kpi-card">`,
        `      <span class="kpi-icon">${i2}</span>`,
        `      <div class="r1-kpi-value">02</div>`,
        `      <h2 class="r1-kpi-label">Target Threshold</h2>`,
        `      <span class="r1-kpi-delta">Operational goal benchmark slot</span>`,
        `    </article>`,
        `    <article class="r1-kpi-card">`,
        `      <span class="kpi-icon">${i3}</span>`,
        `      <div class="r1-kpi-value">03</div>`,
        `      <h2 class="r1-kpi-label">Adoption Lever</h2>`,
        `      <span class="r1-kpi-delta">Longitudinal outcome tracking</span>`,
        `    </article>`,
        `  </div>`,
        `</section>`,
      ].join('\n');
      const css = [
        `.metric-board {`,
        `  ${vars}`,
        `  background-color: var(--slide-bg);`,
        `}`,
        `.scene-heading {`,
        `  font-size: 56px;`,
        `  line-height: 1.15;`,
        `  color: var(--slide-text);`,
        `}`,
        `.kpi-icon {`,
        `  font-size: 16px;`,
        `  color: var(--slide-accent);`,
        `}`,
        `.r1-kpi-value {`,
        `  font-size: 64px;`,
        `  color: var(--slide-text);`,
        `}`,
        `.r1-kpi-label {`,
        `  font-size: 20px;`,
        `  color: var(--slide-text);`,
        `}`,
        `.r1-kpi-delta {`,
        `  font-size: 15px;`,
        `  color: var(--slide-muted);`,
        `}`,
      ].join('\n');
      return {
        html,
        css,
        js: '',
        narrative: { purpose: 'Quantitative framing', keyMessage: title, visualFocus: '3-column KPI grid' },
      };
    }

    case 'process': {
      const i1 = renderR1IconSvg('layers', { size: 20, color: 'currentColor' });
      const i2 = renderR1IconSvg('cpu', { size: 20, color: 'currentColor' });
      const i3 = renderR1IconSvg('shield', { size: 20, color: 'currentColor' });
      const i4 = renderR1IconSvg('rocket', { size: 20, color: 'currentColor' });
      const html = [
        `<section class="r1-scene process-canvas">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">Workflow · Slide ${slideNumber}</span>`,
        `    <h1 class="scene-heading">${safeTitle}</h1>`,
        `  </header>`,
        `  <ol class="r1-process-flow">`,
        `    <li class="r1-process-node">`,
        `      <span class="r1-step-badge">1</span>`,
        `      <span class="node-icon">${i1}</span>`,
        `      <h2 class="node-title">Inputs</h2>`,
        `      <p class="node-copy">Gather domain context and core constraints.</p>`,
        `    </li>`,
        `    <li class="r1-process-node">`,
        `      <span class="r1-step-badge">2</span>`,
        `      <span class="node-icon">${i2}</span>`,
        `      <h2 class="node-title">Synthesis</h2>`,
        `      <p class="node-copy">Translate requirements into structured architecture.</p>`,
        `    </li>`,
        `    <li class="r1-process-node">`,
        `      <span class="r1-step-badge">3</span>`,
        `      <span class="node-icon">${i3}</span>`,
        `      <h2 class="node-title">Validation</h2>`,
        `      <p class="node-copy">Verify deterministic quality and reliability gates.</p>`,
        `    </li>`,
        `    <li class="r1-process-node">`,
        `      <span class="r1-step-badge">4</span>`,
        `      <span class="node-icon">${i4}</span>`,
        `      <h2 class="node-title">Delivery</h2>`,
        `      <p class="node-copy">Ship repeatable outcomes with full traceability.</p>`,
        `    </li>`,
        `  </ol>`,
        `</section>`,
      ].join('\n');
      const css = [
        `.process-canvas {`,
        `  ${vars}`,
        `  background-color: var(--slide-bg);`,
        `}`,
        `.scene-heading {`,
        `  font-size: 56px;`,
        `  line-height: 1.15;`,
        `  color: var(--slide-text);`,
        `}`,
        `.r1-process-flow {`,
        `  list-style: none;`,
        `  padding: 0;`,
        `  margin: 0;`,
        `}`,
        `.node-icon {`,
        `  font-size: 16px;`,
        `  color: var(--slide-accent);`,
        `}`,
        `.node-title {`,
        `  font-size: 22px;`,
        `  color: var(--slide-text);`,
        `}`,
        `.node-copy {`,
        `  font-size: 16px;`,
        `  color: var(--slide-muted);`,
        `}`,
      ].join('\n');
      return {
        html,
        css,
        js: '',
        narrative: { purpose: 'Process mechanics', keyMessage: title, visualFocus: '4-step ordered pipeline' },
      };
    }

    case 'comparison': {
      const i1 = renderR1IconSvg('alert', { size: 20, color: 'currentColor' });
      const i2 = renderR1IconSvg('compass', { size: 20, color: 'currentColor' });
      const i3 = renderR1IconSvg('award', { size: 20, color: 'currentColor' });
      const html = [
        `<section class="r1-scene comparison-board">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">Comparison · Slide ${slideNumber}</span>`,
        `    <h1 class="scene-heading">${safeTitle}</h1>`,
        `  </header>`,
        `  <div class="r1-compare-grid">`,
        `    <article class="r1-compare-col">`,
        `      <span class="col-icon">${i1}</span>`,
        `      <h2 class="col-title">Legacy Baseline</h2>`,
        `      <p class="col-copy">Manual coordination, high friction, limited visibility across teams.</p>`,
        `    </article>`,
        `    <article class="r1-compare-col">`,
        `      <span class="col-icon">${i2}</span>`,
        `      <h2 class="col-title">Point Solutions</h2>`,
        `      <p class="col-copy">Partial automation with fragmented ownership and handoff gaps.</p>`,
        `    </article>`,
        `    <article class="r1-compare-col is-featured">`,
        `      <span class="r1-pill">${i3} Recommended</span>`,
        `      <h2 class="col-title">Unified Approach</h2>`,
        `      <p class="col-copy">Integrated execution built around clear ownership.</p>`,
        `    </article>`,
        `  </div>`,
        `</section>`,
      ].join('\n');
      const css = [
        `.comparison-board {`,
        `  ${vars}`,
        `  background-color: var(--slide-bg);`,
        `}`,
        `.scene-heading {`,
        `  font-size: 56px;`,
        `  line-height: 1.15;`,
        `  color: var(--slide-text);`,
        `}`,
        `.col-icon {`,
        `  font-size: 16px;`,
        `  color: var(--slide-accent);`,
        `}`,
        `.col-title {`,
        `  font-size: 24px;`,
        `  color: var(--slide-text);`,
        `}`,
        `.col-copy {`,
        `  font-size: 17px;`,
        `  line-height: 1.45;`,
        `  color: var(--slide-muted);`,
        `}`,
      ].join('\n');
      return {
        html,
        css,
        js: '',
        narrative: { purpose: 'Strategic trade-offs', keyMessage: title, visualFocus: '3-lane comparison' },
      };
    }

    case 'timeline': {
      const i1 = renderR1IconSvg('clock', { size: 16, color: 'currentColor' });
      const html = [
        `<section class="r1-scene timeline-board">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">${i1} Sequence · Slide ${slideNumber}</span>`,
        `    <h1 class="scene-heading">${safeTitle}</h1>`,
        `  </header>`,
        `  <ol class="r1-timeline-rail">`,
        `    <li class="r1-timeline-step">`,
        `      <span class="tl-phase">Phase 01</span>`,
        `      <h2 class="tl-title">Foundation</h2>`,
        `      <p class="tl-copy">Align scope, baseline audit, and success criteria.</p>`,
        `    </li>`,
        `    <li class="r1-timeline-step">`,
        `      <span class="tl-phase">Phase 02</span>`,
        `      <h2 class="tl-title">Core Build</h2>`,
        `      <p class="tl-copy">Establish key workflows and instrument telemetry.</p>`,
        `    </li>`,
        `    <li class="r1-timeline-step">`,
        `      <span class="tl-phase">Phase 03</span>`,
        `      <h2 class="tl-title">Pilot Rollout</h2>`,
        `      <p class="tl-copy">Validate adoption loops with early stakeholders.</p>`,
        `    </li>`,
        `    <li class="r1-timeline-step">`,
        `      <span class="tl-phase">Phase 04</span>`,
        `      <h2 class="tl-title">Full Scale</h2>`,
        `      <p class="tl-copy">Expand verified capability organization-wide.</p>`,
        `    </li>`,
        `  </ol>`,
        `</section>`,
      ].join('\n');
      const css = [
        `.timeline-board {`,
        `  ${vars}`,
        `  background-color: var(--slide-bg);`,
        `}`,
        `.scene-heading {`,
        `  font-size: 56px;`,
        `  line-height: 1.15;`,
        `  color: var(--slide-text);`,
        `}`,
        `.r1-timeline-rail {`,
        `  list-style: none;`,
        `  padding-left: 0;`,
        `  margin: 0;`,
        `}`,
        `.tl-phase {`,
        `  font-size: 13px;`,
        `  font-weight: 700;`,
        `  letter-spacing: 0.08em;`,
        `  text-transform: uppercase;`,
        `  color: var(--slide-accent);`,
        `}`,
        `.tl-title {`,
        `  font-size: 22px;`,
        `  color: var(--slide-text);`,
        `}`,
        `.tl-copy {`,
        `  font-size: 16px;`,
        `  color: var(--slide-muted);`,
        `}`,
      ].join('\n');
      return {
        html,
        css,
        js: '',
        narrative: { purpose: 'Chronological milestones', keyMessage: title, visualFocus: 'Horizontal milestone rail' },
      };
    }

    case 'diagram': {
      const centerIcon = renderR1IconSvg(icon, { size: 28, color: accent });
      const html = [
        `<section class="r1-scene diagram-board">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">Topology · Slide ${slideNumber}</span>`,
        `    <h1 class="scene-heading">${safeTitle}</h1>`,
        `  </header>`,
        `  <div class="diagram-layout">`,
        `    <figure class="diagram-hub" aria-label="System topology">`,
        `      <svg width="560" height="260" viewBox="0 0 560 260" fill="none">`,
        `        <line x1="280" y1="130" x2="110" y2="62" stroke="${escHtml(line)}" stroke-width="2" />`,
        `        <line x1="280" y1="130" x2="450" y2="62" stroke="${escHtml(line)}" stroke-width="2" />`,
        `        <line x1="280" y1="130" x2="110" y2="198" stroke="${escHtml(line)}" stroke-width="2" />`,
        `        <line x1="280" y1="130" x2="450" y2="198" stroke="${escHtml(line)}" stroke-width="2" />`,
        `        <circle cx="110" cy="62" r="22" stroke="${escHtml(accent)}" stroke-width="2" />`,
        `        <circle cx="450" cy="62" r="22" stroke="${escHtml(accent)}" stroke-width="2" />`,
        `        <circle cx="110" cy="198" r="22" stroke="${escHtml(accent)}" stroke-width="2" />`,
        `        <circle cx="450" cy="198" r="22" stroke="${escHtml(accent)}" stroke-width="2" />`,
        `        <circle cx="280" cy="130" r="46" stroke="${escHtml(accent)}" stroke-width="2.5" stroke-dasharray="6 4" />`,
        `      </svg>`,
        `      <span class="diagram-core-badge">${centerIcon}</span>`,
        `    </figure>`,
        `    <ul class="diagram-legend-list">`,
        `      <li class="r1-callout-box"><h2 class="diag-h2">Data Layer</h2><p class="diag-p">Structured context normalized at entry.</p></li>`,
        `      <li class="r1-callout-box"><h2 class="diag-h2">Control Plane</h2><p class="diag-p">Deterministic guardrails around every action.</p></li>`,
        `      <li class="r1-callout-box"><h2 class="diag-h2">Delivery Surface</h2><p class="diag-p">Consistent experience aligned to stakeholder goals.</p></li>`,
        `    </ul>`,
        `  </div>`,
        `</section>`,
      ].join('\n');
      const css = [
        `.diagram-board {`,
        `  ${vars}`,
        `  background-color: var(--slide-bg);`,
        `}`,
        `.scene-heading {`,
        `  font-size: 56px;`,
        `  line-height: 1.15;`,
        `  color: var(--slide-text);`,
        `}`,
        `.diagram-layout {`,
        `  display: grid;`,
        `  grid-template-columns: 1.15fr 0.85fr;`,
        `  gap: 36px;`,
        `  align-items: center;`,
        `  flex: 1;`,
        `}`,
        `.diagram-hub {`,
        `  position: relative;`,
        `  display: flex;`,
        `  align-items: center;`,
        `  justify-content: center;`,
        `  background: var(--slide-surface);`,
        `  border: 1px solid var(--slide-line);`,
        `  border-radius: 16px;`,
        `  padding: 20px;`,
        `}`,
        `.diagram-core-badge {`,
        `  position: absolute;`,
        `  font-size: 16px;`,
        `  color: var(--slide-accent);`,
        `}`,
        `.diagram-legend-list {`,
        `  list-style: none;`,
        `  padding: 0;`,
        `  margin: 0;`,
        `  display: flex;`,
        `  flex-direction: column;`,
        `  gap: 14px;`,
        `}`,
        `.diag-h2 {`,
        `  font-size: 20px;`,
        `  color: var(--slide-text);`,
        `  margin: 0 0 4px;`,
        `}`,
        `.diag-p {`,
        `  font-size: 15px;`,
        `  color: var(--slide-muted);`,
        `  margin: 0;`,
        `}`,
      ].join('\n');
      return {
        html,
        css,
        js: '',
        narrative: { purpose: 'System relationships', keyMessage: title, visualFocus: 'Hub-and-spoke vector diagram' },
      };
    }

    case 'grid': {
      const i1 = renderR1IconSvg('zap', { size: 22, color: 'currentColor' });
      const i2 = renderR1IconSvg('users', { size: 22, color: 'currentColor' });
      const i3 = renderR1IconSvg('database', { size: 22, color: 'currentColor' });
      const html = [
        `<section class="r1-scene bento-board">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">Pillars · Slide ${slideNumber}</span>`,
        `    <h1 class="scene-heading">${safeTitle}</h1>`,
        `  </header>`,
        `  <div class="r1-bento-grid">`,
        `    <article class="r1-bento-card">`,
        `      <span class="bento-icon">${i1}</span>`,
        `      <h2 class="bento-title">Execution Speed</h2>`,
        `      <p class="bento-copy">Remove manual bottlenecks from critical paths.</p>`,
        `    </article>`,
        `    <article class="r1-bento-card">`,
        `      <span class="bento-icon">${i2}</span>`,
        `      <h2 class="bento-title">Stakeholder Clarity</h2>`,
        `      <p class="bento-copy">Shared language connecting product and leadership.</p>`,
        `    </article>`,
        `    <article class="r1-bento-card">`,
        `      <span class="bento-icon">${i3}</span>`,
        `      <h2 class="bento-title">Verified Grounding</h2>`,
        `      <p class="bento-copy">Every claim backed directly by source evidence.</p>`,
        `    </article>`,
        `  </div>`,
        `</section>`,
      ].join('\n');
      const css = [
        `.bento-board {`,
        `  ${vars}`,
        `  background-color: var(--slide-bg);`,
        `}`,
        `.scene-heading {`,
        `  font-size: 56px;`,
        `  line-height: 1.15;`,
        `  color: var(--slide-text);`,
        `}`,
        `.bento-icon {`,
        `  font-size: 16px;`,
        `  color: var(--slide-accent);`,
        `}`,
        `.bento-title {`,
        `  font-size: 22px;`,
        `  color: var(--slide-text);`,
        `}`,
        `.bento-copy {`,
        `  font-size: 16px;`,
        `  line-height: 1.45;`,
        `  color: var(--slide-muted);`,
        `}`,
      ].join('\n');
      return {
        html,
        css,
        js: '',
        narrative: { purpose: 'Structured capability pillars', keyMessage: title, visualFocus: '3-column bento matrix' },
      };
    }

    case 'close': {
      const iconSvg = renderR1IconSvg('check', { size: 18, color: 'currentColor' });
      const html = [
        `<section class="r1-scene close-statement">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">${iconSvg} Closing · Slide ${slideNumber}</span>`,
        `    <h1 class="close-headline">${safeTitle}</h1>`,
        `  </header>`,
        `  <blockquote class="closing-quote">`,
        `    <p class="quote-copy">${safeSub}</p>`,
        `  </blockquote>`,
        `  <footer class="r1-glass-card close-cta-bar">`,
        `    <p class="close-next">Next step: align owners, confirm evidence metrics, and initiate Phase 01 execution.</p>`,
        `  </footer>`,
        `</section>`,
      ].join('\n');
      const css = [
        `.close-statement {`,
        `  ${vars}`,
        `  justify-content: center;`,
        `  gap: 28px;`,
        `  background-color: var(--slide-bg);`,
        `  background-image: linear-gradient(135deg, var(--slide-bg) 0%, color-mix(in srgb, var(--slide-accent) 12%, var(--slide-bg)) 100%);`,
        `}`,
        `.close-headline {`,
        `  font-size: 64px;`,
        `  line-height: 1.14;`,
        `  max-width: 980px;`,
        `  color: var(--slide-text);`,
        `}`,
        `.closing-quote {`,
        `  border-left: 5px solid var(--slide-accent);`,
        `  padding-left: 32px;`,
        `  margin: 0;`,
        `}`,
        `.quote-copy {`,
        `  font-size: 24px;`,
        `  line-height: 1.4;`,
        `  color: var(--slide-text);`,
        `  margin: 0;`,
        `}`,
        `.close-cta-bar {`,
        `  padding: 18px 24px;`,
        `}`,
        `.close-next {`,
        `  font-size: 18px;`,
        `  font-weight: 600;`,
        `  color: var(--slide-text);`,
        `  margin: 0;`,
        `}`,
      ].join('\n');
      return {
        html,
        css,
        js: '',
        narrative: { purpose: 'Decisive closing statement', keyMessage: title, visualFocus: '64px closing thesis and callout' },
      };
    }
  }
}

export interface InstantCoverArgs {
  intent: string;
  title?: string;
  themeName?: string;
  hasExistingSlide: boolean;
  defaultSlideId: string;
  totalSlides: number;
  direction?: CreativeDirection;
}

/**
 * Build deterministic Slide 1 cover operations (<1ms) so streaming UI can display
 * an agency-grade Slide 1 immediately while parallel shards generate the deck.
 */
export function buildInstantCoverOperations(args: InstantCoverArgs): AgentOp[] {
  const theme = getTheme(pickAgencyThemeName(args.intent, args.themeName));
  const subject = deriveSubjectPhrase(args.intent, args.title);
  const meta = slideTopicFromPlan(1, Math.max(1, args.totalSlides), subject, undefined, args.direction);
  const scene = renderArchetypeScene({
    family: 'hero',
    slideNumber: 1,
    totalSlides: Math.max(1, args.totalSlides),
    title: meta.title,
    subtitle: meta.subtitle,
    subject,
    theme,
  });

  const ops: AgentOp[] = [
    { op: 'apply_theme', theme: theme.name },
    { op: 'update_title', title: subject },
  ];
  if (args.hasExistingSlide && args.defaultSlideId) {
    ops.push(
      { op: 'rename_slide', slideId: args.defaultSlideId, name: meta.title.slice(0, 60) },
      { op: 'set_slide_background', slideId: args.defaultSlideId, fill: theme.slideBackground },
      {
        op: 'set_slide_source',
        slideId: args.defaultSlideId,
        source: { html: scene.html, css: scene.css, js: scene.js },
        narrative: scene.narrative,
      },
    );
  } else {
    ops.push(
      { op: 'create_slide', ref: 's1', name: meta.title.slice(0, 60) },
      { op: 'set_slide_background', slideRef: 's1', fill: theme.slideBackground },
      {
        op: 'set_slide_source',
        slideRef: 's1',
        source: { html: scene.html, css: scene.css, js: scene.js },
        narrative: scene.narrative,
      },
    );
  }
  return ops;
}

export interface FallbackShardArgs {
  shard: { shardIndex: number; startSlide: number; endSlide: number };
  totalSlides: number;
  intent: string;
  slidePlan?: string[];
  direction?: CreativeDirection;
  themeName?: string;
  hasExistingSlide: boolean;
  defaultSlideId: string;
}

/**
 * Deterministic agency-grade fallback for one shard when its LLM worker times out
 * or fails. Emits zero-defect, theme-matched scenes so the deck completes cleanly
 * without synchronous retry stalls.
 */
export function buildFallbackShardOperations(args: FallbackShardArgs): AgentOp[] {
  const { shard, totalSlides, intent, slidePlan, direction, themeName, hasExistingSlide, defaultSlideId } = args;
  const resolvedThemeName = pickAgencyThemeName(intent, themeName);
  const theme = getTheme(resolvedThemeName);
  const subject = deriveSubjectPhrase(intent);
  const ops: AgentOp[] = [];

  if (shard.shardIndex === 0) {
    ops.push(
      { op: 'apply_theme', theme: theme.name },
      { op: 'update_title', title: subject },
      {
        op: 'set_deck_story',
        story: {
          topic: subject,
          audience: direction?.audience,
          goal: direction?.purpose,
          tone: direction?.tone,
          narrativeArc: direction?.narrative,
          visualLanguage: theme.name,
        },
      },
    );
  }

  for (let slideNum = shard.startSlide; slideNum <= shard.endSlide; slideNum += 1) {
    const meta = slideTopicFromPlan(slideNum, totalSlides, subject, slidePlan, direction);
    const scene = renderArchetypeScene({
      family: meta.family,
      slideNumber: slideNum,
      totalSlides,
      title: meta.title,
      subtitle: meta.subtitle,
      subject,
      theme,
    });
    const slideName = meta.title.slice(0, 60) || `Slide ${slideNum}`;

    if (slideNum === 1 && hasExistingSlide && defaultSlideId) {
      ops.push(
        { op: 'rename_slide', slideId: defaultSlideId, name: slideName },
        { op: 'set_slide_background', slideId: defaultSlideId, fill: theme.slideBackground },
        {
          op: 'set_slide_source',
          slideId: defaultSlideId,
          source: { html: scene.html, css: scene.css, js: scene.js },
          narrative: scene.narrative,
        },
      );
      continue;
    }

    const ref = shard.shardIndex === 0 ? `s${slideNum}` : `sh${shard.shardIndex}_s${slideNum}`;
    ops.push(
      { op: 'create_slide', ref, name: slideName },
      { op: 'set_slide_background', slideRef: ref, fill: theme.slideBackground },
      {
        op: 'set_slide_source',
        slideRef: ref,
        source: { html: scene.html, css: scene.css, js: scene.js },
        narrative: scene.narrative,
      },
    );
  }

  return ops;
}
