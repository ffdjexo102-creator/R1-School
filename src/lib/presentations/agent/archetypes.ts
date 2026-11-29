// ─── R1 Presentation Agent: agency slide archetypes & blueprint renderer ───────
//
// Deterministic, <1ms HTML/CSS/SVG slide generators used for:
//   1. Instant Cover Draft: emitted on NDJSON event #1 so Slide 1 renders
//      immediately while parallel shards stream in behind it.
//   2. Blueprint-Grounded Slide Recovery: when any parallel shard fails or
//      leaves an empty/missing slide, renders complete, topic-grounded,
//      source-faithful scenes from the PresentationBlueprint (never generic
//      "Primary Baseline" placeholder copy).
//
// Every archetype uses semantic HTML, .r1-* Agency UI Kit classes backed by
// theme CSS variables, explicit px typography hierarchy (>=56px headlines),
// inline Lucide SVG icons / inline SVG charts, zero emojis, zero clichés,
// and verified uploaded visual asset handles when available.

import { inferIconForText, renderR1IconSvg } from '../icons';
import { getTheme, type ThemeDef } from '../themes';
import type { CreativeDirection } from './creative-direction';
import type { AgentOp } from './ops-schema';

export type ArchetypeFamily =
  | 'hero'
  | 'editorial'
  | 'split'
  | 'image-focus'
  | 'metric'
  | 'data-chart'
  | 'process'
  | 'comparison'
  | 'timeline'
  | 'diagram'
  | 'infographic'
  | 'grid'
  | 'divider'
  | 'quote'
  | 'close';

export interface BlueprintDataPoint {
  label: string;
  value: string;
  numericValue?: number;
}

export interface BlueprintSlideInput {
  slideNumber: number;
  title: string;
  role: string;
  layoutFamily: ArchetypeFamily;
  keyMessage: string;
  contentPoints: string[];
  visualEvidence?: string;
  dataVisual?: {
    kind: 'bar' | 'line' | 'donut' | 'kpi' | 'table';
    items: BlueprintDataPoint[];
  };
  imageAssetId?: string;
  imageAssetLabel?: string;
  sourceCitations?: string[];
}

export const MIDDLE_ARCHETYPE_ROTATION: readonly ArchetypeFamily[] = [
  'editorial',
  'split',
  'metric',
  'process',
  'data-chart',
  'comparison',
  'timeline',
  'diagram',
  'infographic',
  'grid',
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

export function scrubCopy(raw: string, maxLen = 84): string {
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
  const stripped = String(intent ?? '')
    .replace(/^(please\s+)?(create|build|make|generate|design|produce|draft|write|prepare)\s+(a|an|me)?\s*/i, '')
    .replace(/^(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*[- ]?slides?\s*(deck|presentation|keynote|briefing)?\s*(about|on|for|covering)?\s*/i, '')
    .replace(/^(deck|presentation|keynote|slides?|briefing)\s*(about|on|for|covering|from|based on)?\s*/i, '')
    .split(/[.;\n]/)[0]
    ?.trim() ?? '';
  const candidate = scrubCopy(stripped, 68);
  if (candidate && candidate.length >= 3 && !/^(this|the|a|an|it|slides?|deck|presentation)$/i.test(candidate)) {
    return candidate;
  }
  if (fallbackTitle && fallbackTitle.trim().length > 2 && !/^(untitled|new deck)/i.test(fallbackTitle.trim())) {
    const clean = scrubCopy(fallbackTitle, 72);
    if (clean) return clean;
  }
  return 'Presentation Overview';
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
  if (/\b(data|analytics|benchmark|metrics|research report|audit|csv|xlsx|quarter|revenue)\b/.test(lowered)) {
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
  bp?: BlueprintSlideInput,
): { title: string; subtitle: string; family: ArchetypeFamily; points: string[] } {
  if (bp) {
    return {
      title: scrubCopy(bp.title, 68) || subject,
      subtitle: scrubCopy(bp.keyMessage, 110) || `Focused view of ${scrubCopy(bp.title, 48) || subject}`,
      family: bp.layoutFamily,
      points: bp.contentPoints.map((p) => scrubCopy(p, 96)).filter(Boolean),
    };
  }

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
    family = MIDDLE_ARCHETYPE_ROTATION[(slideNumber - 2) % MIDDLE_ARCHETYPE_ROTATION.length];
  }

  const defaultTitles: Record<ArchetypeFamily, string> = {
    hero: subject,
    editorial: 'Core Context & Framing',
    split: 'Key Drivers & Implications',
    'image-focus': 'Primary Visual Focus',
    metric: 'Key Signals & Benchmarks',
    'data-chart': 'Quantitative Breakdown',
    process: 'Operating Sequence',
    comparison: 'Comparative Options',
    timeline: 'Execution Milestones',
    diagram: 'System Architecture',
    infographic: 'Structured Synthesis',
    grid: 'Foundational Pillars',
    divider: 'Section Overview',
    quote: 'Defining Principle',
    close: 'Key Takeaways & Next Steps',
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
      : `Structured analysis of ${title}`,
    96,
  );

  return { title, subtitle, family, points: [] };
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

function ensurePoints(points: string[], title: string, subtitle: string, count: number): string[] {
  const clean = points.map((p) => scrubCopy(p, 88)).filter(Boolean);
  const out = clean.slice(0, count);
  while (out.length < count) {
    const idx = out.length + 1;
    out.push(idx === 1 && subtitle ? subtitle : `${scrubCopy(title, 40)} — Dimension ${idx}`);
  }
  return out;
}

function splitPointLabelValue(point: string, fallbackIndex: number): { label: string; detail: string } {
  const colonIdx = point.indexOf(':');
  if (colonIdx > 1 && colonIdx < 36) {
    return {
      label: scrubCopy(point.slice(0, colonIdx), 36),
      detail: scrubCopy(point.slice(colonIdx + 1), 88),
    };
  }
  const dashIdx = point.indexOf('—');
  if (dashIdx > 1 && dashIdx < 36) {
    return {
      label: scrubCopy(point.slice(0, dashIdx), 36),
      detail: scrubCopy(point.slice(dashIdx + 1), 88),
    };
  }
  return {
    label: `Focus 0${fallbackIndex}`,
    detail: scrubCopy(point, 88),
  };
}

function citationFooterHtml(citations?: string[]): string {
  const list = (citations ?? []).map((c) => scrubCopy(c, 70)).filter(Boolean);
  if (list.length === 0) return '';
  return `  <footer class="r1-source-note">Source: ${escHtml(list.slice(0, 3).join(' · '))}</footer>`;
}

function renderArchetypeScene(args: {
  family: ArchetypeFamily;
  slideNumber: number;
  totalSlides: number;
  title: string;
  subtitle: string;
  subject: string;
  theme: ThemeDef;
  blueprint?: BlueprintSlideInput;
}): {
  html: string;
  css: string;
  js: string;
  narrative: { purpose: string; keyMessage: string; visualFocus: string };
} {
  const { family, slideNumber, totalSlides, title, subtitle, subject, theme, blueprint } = args;
  const icon = inferIconForText(`${subject} ${title}`);
  const safeTitle = escHtml(scrubCopy(title, 72) || subject);
  const safeSub = escHtml(scrubCopy(subtitle, 120) || subject);
  const safeSubject = escHtml(scrubCopy(subject, 52));
  const vars = themeStyleBlock(theme);
  const accent = theme.tokens.accent ?? '#38BDF8';
  const line = theme.tokens.line ?? '#334155';
  const rawPoints = blueprint?.contentPoints ?? [];
  const sourceFooter = citationFooterHtml(blueprint?.sourceCitations);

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
        `    <p class="cover-meta">${totalSlides} Slides · ${escHtml(theme.name)}</p>`,
        `  </footer>`,
        sourceFooter,
        `</section>`,
      ].filter(Boolean).join('\n');
      const css = [
        `.cover-hero {`,
        `  ${vars}`,
        `  justify-content: center;`,
        `  gap: 26px;`,
        `  background-color: var(--slide-bg);`,
        `  background-image: radial-gradient(circle at 84% 18%, color-mix(in srgb, var(--slide-accent) 18%, transparent), transparent 52%);`,
        `}`,
        `.cover-headline {`,
        `  font-size: 72px;`,
        `  line-height: 1.1;`,
        `  max-width: 980px;`,
        `  color: var(--slide-text);`,
        `}`,
        `.cover-thesis {`,
        `  font-size: 23px;`,
        `  line-height: 1.4;`,
        `  max-width: 780px;`,
        `  color: var(--slide-muted);`,
        `}`,
        `.cover-footer {`,
        `  max-width: 680px;`,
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

    case 'editorial': {
      const pts = ensurePoints(rawPoints, title, subtitle, 3);
      const html = [
        `<section class="r1-scene editorial-board">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">Editorial · Slide ${slideNumber}</span>`,
        `    <h1 class="scene-heading">${safeTitle}</h1>`,
        `  </header>`,
        `  <div class="r1-editorial-grid">`,
        `    <article class="r1-callout-box">`,
        `      <p class="ed-lead">${safeSub}</p>`,
        `      <div class="r1-rule-divider"></div>`,
        `      <ul class="ed-list">`,
        ...pts.map((p) => `        <li>${escHtml(p)}</li>`),
        `      </ul>`,
        `    </article>`,
        `    <aside class="r1-card ed-aside">`,
        `      <p class="r1-pull-stat">0${slideNumber}</p>`,
        `      <p class="ed-aside-label">Key Anchor</p>`,
        `      <p class="ed-aside-copy">${escHtml(splitPointLabelValue(pts[0], 1).detail)}</p>`,
        `    </aside>`,
        `  </div>`,
        sourceFooter,
        `</section>`,
      ].filter(Boolean).join('\n');
      const css = [
        `.editorial-board { ${vars} background-color: var(--slide-bg); }`,
        `.scene-heading { font-size: 56px; line-height: 1.14; color: var(--slide-text); }`,
        `.ed-lead { font-size: 21px; line-height: 1.42; color: var(--slide-text); margin: 0 0 14px; }`,
        `.ed-list { margin: 14px 0 0; padding-left: 20px; display: flex; flex-direction: column; gap: 10px; font-size: 16px; color: var(--slide-muted); }`,
        `.ed-aside { justify-content: center; gap: 12px; }`,
        `.ed-aside-label { font-size: 14px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--slide-accent); margin: 0; }`,
        `.ed-aside-copy { font-size: 16px; line-height: 1.45; color: var(--slide-muted); margin: 0; }`,
      ].join('\n');
      return {
        html,
        css,
        js: '',
        narrative: { purpose: 'Editorial synthesis', keyMessage: title, visualFocus: 'Asymmetric editorial grid' },
      };
    }

    case 'split': {
      const pts = ensurePoints(rawPoints, title, subtitle, 3);
      const icons = [renderR1IconSvg('compass', { size: 18 }), renderR1IconSvg('layers', { size: 18 }), renderR1IconSvg('target', { size: 18 })];
      const html = [
        `<section class="r1-scene split-board">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">Perspective · Slide ${slideNumber}</span>`,
        `    <h1 class="scene-heading">${safeTitle}</h1>`,
        `  </header>`,
        `  <div class="r1-split-stage">`,
        `    <article class="r1-callout-box">`,
        `      <h2 class="split-h2">Core Synthesis</h2>`,
        `      <p class="split-lead">${safeSub}</p>`,
        `    </article>`,
        `    <div class="split-stack">`,
        ...pts.map((p, idx) => {
          const kv = splitPointLabelValue(p, idx + 1);
          return `      <article class="r1-card split-card"><span class="split-ic">${icons[idx % icons.length]}</span><div><h3 class="card-h">${escHtml(kv.label)}</h3><p class="card-p">${escHtml(kv.detail)}</p></div></article>`;
        }),
        `    </div>`,
        `  </div>`,
        sourceFooter,
        `</section>`,
      ].filter(Boolean).join('\n');
      const css = [
        `.split-board { ${vars} background-color: var(--slide-bg); }`,
        `.scene-heading { font-size: 56px; line-height: 1.14; color: var(--slide-text); }`,
        `.split-h2 { font-size: 22px; color: var(--slide-text); margin: 0 0 8px; }`,
        `.split-lead { font-size: 19px; line-height: 1.45; color: var(--slide-muted); margin: 0; }`,
        `.split-stack { display: flex; flex-direction: column; gap: 14px; }`,
        `.split-card { flex-direction: row; align-items: flex-start; gap: 14px; padding: 16px 20px; }`,
        `.split-ic { color: var(--slide-accent); padding-top: 2px; }`,
        `.card-h { font-size: 17px; color: var(--slide-text); margin: 0 0 4px; }`,
        `.card-p { font-size: 15px; line-height: 1.4; color: var(--slide-muted); margin: 0; }`,
      ].join('\n');
      return {
        html,
        css,
        js: '',
        narrative: { purpose: 'Structured thesis & supporting signals', keyMessage: title, visualFocus: 'Split stage layout' },
      };
    }

    case 'image-focus': {
      const pts = ensurePoints(rawPoints, title, subtitle, 2);
      const assetLabel = escHtml(scrubCopy(blueprint?.imageAssetLabel ?? title, 64));
      const placeholderSvg = renderR1IconSvg(icon, { size: 48, color: accent });
      const html = [
        `<section class="r1-scene media-board">`,
        `  <div class="r1-media-stage">`,
        `    <div class="r1-header-block media-copy-col">`,
        `      <span class="r1-eyebrow">Visual Focus · Slide ${slideNumber}</span>`,
        `      <h1 class="scene-heading">${safeTitle}</h1>`,
        `      <p class="media-lead">${safeSub}</p>`,
        `      <ul class="media-bullets">`,
        ...pts.map((p) => `        <li>${escHtml(p)}</li>`),
        `      </ul>`,
        `    </div>`,
        `    <figure class="r1-media-frame" aria-label="${assetLabel}">`,
        ...(blueprint?.imageAssetId
          ? [`      <figcaption class="r1-media-caption">${assetLabel}</figcaption>`]
          : [
              `      <div class="media-art">${placeholderSvg}</div>`,
              `      <figcaption class="r1-media-caption">${assetLabel}</figcaption>`,
            ]),
        `    </figure>`,
        `  </div>`,
        sourceFooter,
        `</section>`,
      ].filter(Boolean).join('\n');
      const css = [
        `.media-board { ${vars} background-color: var(--slide-bg); }`,
        `.media-copy-col { gap: 14px; }`,
        `.scene-heading { font-size: 56px; line-height: 1.12; color: var(--slide-text); }`,
        `.media-lead { font-size: 19px; line-height: 1.45; color: var(--slide-muted); margin: 0; }`,
        `.media-bullets { margin: 4px 0 0; padding-left: 18px; display: flex; flex-direction: column; gap: 8px; font-size: 16px; color: var(--slide-text); }`,
        `.media-art { flex: 1; display: flex; align-items: center; justify-content: center; }`,
      ].join('\n');
      return {
        html,
        css,
        js: '',
        narrative: { purpose: 'Visual showcase grounded in uploaded imagery', keyMessage: title, visualFocus: 'Media frame + editorial summary' },
      };
    }

    case 'metric': {
      const kpiItems = blueprint?.dataVisual?.items?.slice(0, 3);
      const pts = ensurePoints(rawPoints, title, subtitle, 3);
      const cards = [0, 1, 2].map((i) => {
        const dv = kpiItems?.[i];
        const kv = splitPointLabelValue(pts[i], i + 1);
        return {
          value: scrubCopy(dv?.value || `0${i + 1}`, 16),
          label: scrubCopy(dv?.label || kv.label, 36),
          delta: scrubCopy(dv ? kv.detail : pts[i], 72),
        };
      });
      const icons = [
        renderR1IconSvg('chart', { size: 20, color: 'currentColor' }),
        renderR1IconSvg('target', { size: 20, color: 'currentColor' }),
        renderR1IconSvg('trend-up', { size: 20, color: 'currentColor' }),
      ];
      const html = [
        `<section class="r1-scene metric-board">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">Key Signals · Slide ${slideNumber}</span>`,
        `    <h1 class="scene-heading">${safeTitle}</h1>`,
        `  </header>`,
        `  <div class="r1-kpi-grid">`,
        ...cards.map(
          (c, i) => [
            `    <article class="r1-kpi-card">`,
            `      <span class="kpi-icon">${icons[i]}</span>`,
            `      <div class="r1-kpi-value">${escHtml(c.value)}</div>`,
            `      <h2 class="r1-kpi-label">${escHtml(c.label)}</h2>`,
            `      <span class="r1-kpi-delta">${escHtml(c.delta)}</span>`,
            `    </article>`,
          ].join('\n'),
        ),
        `  </div>`,
        sourceFooter,
        `</section>`,
      ].filter(Boolean).join('\n');
      const css = [
        `.metric-board { ${vars} background-color: var(--slide-bg); }`,
        `.scene-heading { font-size: 56px; line-height: 1.15; color: var(--slide-text); }`,
        `.kpi-icon { font-size: 16px; color: var(--slide-accent); }`,
        `.r1-kpi-value { font-size: 56px; color: var(--slide-text); }`,
        `.r1-kpi-label { font-size: 20px; color: var(--slide-text); }`,
        `.r1-kpi-delta { font-size: 15px; color: var(--slide-muted); }`,
      ].join('\n');
      return {
        html,
        css,
        js: '',
        narrative: { purpose: 'Quantitative signals', keyMessage: title, visualFocus: '3-column KPI grid' },
      };
    }

    case 'data-chart': {
      const items = blueprint?.dataVisual?.items?.slice(0, 5);
      const pts = ensurePoints(rawPoints, title, subtitle, 3);
      const bars = items && items.length > 0
        ? items.map((it) => ({
            label: scrubCopy(it.label, 28),
            value: scrubCopy(it.value, 18),
            num: typeof it.numericValue === 'number' && Number.isFinite(it.numericValue) ? Math.max(0, it.numericValue) : 1,
          }))
        : pts.map((p, idx) => {
            const kv = splitPointLabelValue(p, idx + 1);
            return { label: kv.label, value: `${idx + 1}`, num: 100 - idx * 20 };
          });
      const maxNum = Math.max(1, ...bars.map((b) => b.num));
      const html = [
        `<section class="r1-scene data-board">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">Data Breakdown · Slide ${slideNumber}</span>`,
        `    <h1 class="scene-heading">${safeTitle}</h1>`,
        `  </header>`,
        `  <div class="r1-data-stage">`,
        `    <figure class="r1-chart-panel" aria-label="Bar chart breakdown">`,
        ...bars.map((b) => {
          const pct = Math.max(10, Math.min(100, Math.round((b.num / maxNum) * 100)));
          return [
            `      <div class="r1-bar-row">`,
            `        <span class="bar-name">${escHtml(b.label)}</span>`,
            `        <div class="r1-bar-track"><div class="r1-bar-fill" style="width:${pct}%"></div></div>`,
            `        <span class="bar-val">${escHtml(b.value)}</span>`,
            `      </div>`,
          ].join('\n');
        }),
        `    </figure>`,
        `    <aside class="r1-callout-box data-notes">`,
        `      <h2 class="note-h2">Analytical Takeaway</h2>`,
        `      <p class="note-p">${safeSub}</p>`,
        `    </aside>`,
        `  </div>`,
        sourceFooter,
        `</section>`,
      ].filter(Boolean).join('\n');
      const css = [
        `.data-board { ${vars} background-color: var(--slide-bg); }`,
        `.scene-heading { font-size: 56px; line-height: 1.15; color: var(--slide-text); }`,
        `.bar-name { font-size: 15px; font-weight: 600; color: var(--slide-text); }`,
        `.bar-val { font-size: 15px; font-weight: 700; color: var(--slide-accent); text-align: right; }`,
        `.data-notes { display: flex; flex-direction: column; justify-content: center; gap: 10px; }`,
        `.note-h2 { font-size: 20px; color: var(--slide-text); margin: 0; }`,
        `.note-p { font-size: 16px; line-height: 1.45; color: var(--slide-muted); margin: 0; }`,
      ].join('\n');
      return {
        html,
        css,
        js: '',
        narrative: { purpose: 'Data visualization grounded in source series', keyMessage: title, visualFocus: 'Chart panel + analytical note' },
      };
    }

    case 'process': {
      const pts = ensurePoints(rawPoints, title, subtitle, 4);
      const icons = [
        renderR1IconSvg('layers', { size: 20, color: 'currentColor' }),
        renderR1IconSvg('cpu', { size: 20, color: 'currentColor' }),
        renderR1IconSvg('shield', { size: 20, color: 'currentColor' }),
        renderR1IconSvg('rocket', { size: 20, color: 'currentColor' }),
      ];
      const html = [
        `<section class="r1-scene process-canvas">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">Workflow · Slide ${slideNumber}</span>`,
        `    <h1 class="scene-heading">${safeTitle}</h1>`,
        `  </header>`,
        `  <ol class="r1-process-flow">`,
        ...pts.map((p, idx) => {
          const kv = splitPointLabelValue(p, idx + 1);
          return [
            `    <li class="r1-process-node">`,
            `      <span class="r1-step-badge">${idx + 1}</span>`,
            `      <span class="node-icon">${icons[idx % icons.length]}</span>`,
            `      <h2 class="node-title">${escHtml(kv.label)}</h2>`,
            `      <p class="node-copy">${escHtml(kv.detail)}</p>`,
            `    </li>`,
          ].join('\n');
        }),
        `  </ol>`,
        sourceFooter,
        `</section>`,
      ].filter(Boolean).join('\n');
      const css = [
        `.process-canvas { ${vars} background-color: var(--slide-bg); }`,
        `.scene-heading { font-size: 56px; line-height: 1.15; color: var(--slide-text); }`,
        `.r1-process-flow { list-style: none; padding: 0; margin: 0; }`,
        `.node-icon { font-size: 16px; color: var(--slide-accent); }`,
        `.node-title { font-size: 21px; color: var(--slide-text); }`,
        `.node-copy { font-size: 15px; line-height: 1.4; color: var(--slide-muted); }`,
      ].join('\n');
      return {
        html,
        css,
        js: '',
        narrative: { purpose: 'Process mechanics', keyMessage: title, visualFocus: '4-step ordered pipeline' },
      };
    }

    case 'comparison': {
      const pts = ensurePoints(rawPoints, title, subtitle, 3);
      const icons = [
        renderR1IconSvg('alert', { size: 20, color: 'currentColor' }),
        renderR1IconSvg('compass', { size: 20, color: 'currentColor' }),
        renderR1IconSvg('award', { size: 20, color: 'currentColor' }),
      ];
      const html = [
        `<section class="r1-scene comparison-board">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">Comparison · Slide ${slideNumber}</span>`,
        `    <h1 class="scene-heading">${safeTitle}</h1>`,
        `  </header>`,
        `  <div class="r1-compare-grid">`,
        ...pts.map((p, idx) => {
          const kv = splitPointLabelValue(p, idx + 1);
          const featured = idx === 2 ? ' is-featured' : '';
          return [
            `    <article class="r1-compare-col${featured}">`,
            idx === 2
              ? `      <span class="r1-pill">${icons[2]} Highlight</span>`
              : `      <span class="col-icon">${icons[idx]}</span>`,
            `      <h2 class="col-title">${escHtml(kv.label)}</h2>`,
            `      <p class="col-copy">${escHtml(kv.detail)}</p>`,
            `    </article>`,
          ].join('\n');
        }),
        `  </div>`,
        sourceFooter,
        `</section>`,
      ].filter(Boolean).join('\n');
      const css = [
        `.comparison-board { ${vars} background-color: var(--slide-bg); }`,
        `.scene-heading { font-size: 56px; line-height: 1.15; color: var(--slide-text); }`,
        `.col-icon { font-size: 16px; color: var(--slide-accent); }`,
        `.col-title { font-size: 22px; color: var(--slide-text); }`,
        `.col-copy { font-size: 16px; line-height: 1.45; color: var(--slide-muted); }`,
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
      const pts = ensurePoints(rawPoints, title, subtitle, 4);
      const html = [
        `<section class="r1-scene timeline-board">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">${i1} Sequence · Slide ${slideNumber}</span>`,
        `    <h1 class="scene-heading">${safeTitle}</h1>`,
        `  </header>`,
        `  <ol class="r1-timeline-rail">`,
        ...pts.map((p, idx) => {
          const kv = splitPointLabelValue(p, idx + 1);
          return [
            `    <li class="r1-timeline-step">`,
            `      <span class="tl-phase">Stage 0${idx + 1}</span>`,
            `      <h2 class="tl-title">${escHtml(kv.label)}</h2>`,
            `      <p class="tl-copy">${escHtml(kv.detail)}</p>`,
            `    </li>`,
          ].join('\n');
        }),
        `  </ol>`,
        sourceFooter,
        `</section>`,
      ].filter(Boolean).join('\n');
      const css = [
        `.timeline-board { ${vars} background-color: var(--slide-bg); }`,
        `.scene-heading { font-size: 56px; line-height: 1.15; color: var(--slide-text); }`,
        `.r1-timeline-rail { list-style: none; padding-left: 0; margin: 0; }`,
        `.tl-phase { font-size: 13px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--slide-accent); }`,
        `.tl-title { font-size: 21px; color: var(--slide-text); }`,
        `.tl-copy { font-size: 15px; line-height: 1.4; color: var(--slide-muted); }`,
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
      const pts = ensurePoints(rawPoints, title, subtitle, 3);
      const html = [
        `<section class="r1-scene diagram-board">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">Structure · Slide ${slideNumber}</span>`,
        `    <h1 class="scene-heading">${safeTitle}</h1>`,
        `  </header>`,
        `  <div class="r1-diagram-stage">`,
        `    <figure class="diagram-hub" aria-label="System topology">`,
        `      <svg width="520" height="250" viewBox="0 0 560 260" fill="none">`,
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
        ...pts.map((p, idx) => {
          const kv = splitPointLabelValue(p, idx + 1);
          return `      <li class="r1-callout-box"><h2 class="diag-h2">${escHtml(kv.label)}</h2><p class="diag-p">${escHtml(kv.detail)}</p></li>`;
        }),
        `    </ul>`,
        `  </div>`,
        sourceFooter,
        `</section>`,
      ].filter(Boolean).join('\n');
      const css = [
        `.diagram-board { ${vars} background-color: var(--slide-bg); }`,
        `.scene-heading { font-size: 56px; line-height: 1.15; color: var(--slide-text); }`,
        `.diagram-hub { position: relative; display: flex; align-items: center; justify-content: center; background: var(--slide-surface); border: 1px solid var(--slide-line); border-radius: 16px; padding: 18px; }`,
        `.diagram-core-badge { position: absolute; font-size: 16px; color: var(--slide-accent); }`,
        `.diagram-legend-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 12px; }`,
        `.diag-h2 { font-size: 19px; color: var(--slide-text); margin: 0 0 4px; }`,
        `.diag-p { font-size: 15px; color: var(--slide-muted); margin: 0; }`,
      ].join('\n');
      return {
        html,
        css,
        js: '',
        narrative: { purpose: 'System relationships', keyMessage: title, visualFocus: 'Hub-and-spoke vector diagram' },
      };
    }

    case 'infographic': {
      const pts = ensurePoints(rawPoints, title, subtitle, 4);
      const html = [
        `<section class="r1-scene info-board">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">Synthesis · Slide ${slideNumber}</span>`,
        `    <h1 class="scene-heading">${safeTitle}</h1>`,
        `  </header>`,
        `  <div class="r1-infographic-grid">`,
        ...pts.map((p, idx) => {
          const kv = splitPointLabelValue(p, idx + 1);
          return [
            `    <article class="r1-card info-tile">`,
            `      <span class="r1-step-badge">0${idx + 1}</span>`,
            `      <h2 class="info-h2">${escHtml(kv.label)}</h2>`,
            `      <p class="info-p">${escHtml(kv.detail)}</p>`,
            `    </article>`,
          ].join('\n');
        }),
        `  </div>`,
        sourceFooter,
        `</section>`,
      ].filter(Boolean).join('\n');
      const css = [
        `.info-board { ${vars} background-color: var(--slide-bg); }`,
        `.scene-heading { font-size: 56px; line-height: 1.15; color: var(--slide-text); }`,
        `.info-tile { padding: 20px 22px; gap: 8px; }`,
        `.info-h2 { font-size: 20px; color: var(--slide-text); margin: 0; }`,
        `.info-p { font-size: 15px; line-height: 1.4; color: var(--slide-muted); margin: 0; }`,
      ].join('\n');
      return {
        html,
        css,
        js: '',
        narrative: { purpose: 'Structured 2x2 infographic', keyMessage: title, visualFocus: '2x2 numbered infographic cards' },
      };
    }

    case 'divider': {
      const html = [
        `<section class="r1-scene r1-divider-stage divider-board">`,
        `  <p class="r1-chapter-num">${String(slideNumber).padStart(2, '0')}</p>`,
        `  <h1 class="divider-headline">${safeTitle}</h1>`,
        `  <p class="divider-sub">${safeSub}</p>`,
        sourceFooter,
        `</section>`,
      ].filter(Boolean).join('\n');
      const css = [
        `.divider-board { ${vars} background-color: var(--slide-bg); }`,
        `.divider-headline { font-size: 64px; line-height: 1.12; color: var(--slide-text); max-width: 960px; }`,
        `.divider-sub { font-size: 22px; line-height: 1.4; color: var(--slide-muted); max-width: 780px; }`,
      ].join('\n');
      return {
        html,
        css,
        js: '',
        narrative: { purpose: 'Chapter transition', keyMessage: title, visualFocus: 'Oversized section numeral' },
      };
    }

    case 'quote': {
      const html = [
        `<section class="r1-scene quote-board">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">Highlight · Slide ${slideNumber}</span>`,
        `    <h1 class="quote-h1">${safeTitle}</h1>`,
        `  </header>`,
        `  <blockquote class="r1-quote-stage">`,
        `    <p class="quote-body">${safeSub}</p>`,
        `  </blockquote>`,
        sourceFooter,
        `</section>`,
      ].filter(Boolean).join('\n');
      const css = [
        `.quote-board { ${vars} justify-content: center; background-color: var(--slide-bg); }`,
        `.quote-h1 { font-size: 56px; line-height: 1.14; color: var(--slide-text); }`,
        `.quote-body { font-size: 26px; line-height: 1.4; color: var(--slide-text); margin: 0; }`,
      ].join('\n');
      return {
        html,
        css,
        js: '',
        narrative: { purpose: 'Editorial statement', keyMessage: title, visualFocus: 'Typography-led pull quote' },
      };
    }

    case 'grid': {
      const pts = ensurePoints(rawPoints, title, subtitle, 3);
      const icons = [
        renderR1IconSvg('zap', { size: 22, color: 'currentColor' }),
        renderR1IconSvg('users', { size: 22, color: 'currentColor' }),
        renderR1IconSvg('database', { size: 22, color: 'currentColor' }),
      ];
      const html = [
        `<section class="r1-scene bento-board">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">Pillars · Slide ${slideNumber}</span>`,
        `    <h1 class="scene-heading">${safeTitle}</h1>`,
        `  </header>`,
        `  <div class="r1-bento-grid">`,
        ...pts.map((p, idx) => {
          const kv = splitPointLabelValue(p, idx + 1);
          return [
            `    <article class="r1-bento-card">`,
            `      <span class="bento-icon">${icons[idx % icons.length]}</span>`,
            `      <h2 class="bento-title">${escHtml(kv.label)}</h2>`,
            `      <p class="bento-copy">${escHtml(kv.detail)}</p>`,
            `    </article>`,
          ].join('\n');
        }),
        `  </div>`,
        sourceFooter,
        `</section>`,
      ].filter(Boolean).join('\n');
      const css = [
        `.bento-board { ${vars} background-color: var(--slide-bg); }`,
        `.scene-heading { font-size: 56px; line-height: 1.15; color: var(--slide-text); }`,
        `.bento-icon { font-size: 16px; color: var(--slide-accent); }`,
        `.bento-title { font-size: 21px; color: var(--slide-text); }`,
        `.bento-copy { font-size: 16px; line-height: 1.45; color: var(--slide-muted); }`,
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
      const pts = ensurePoints(rawPoints, title, subtitle, 3);
      const html = [
        `<section class="r1-scene close-statement">`,
        `  <header class="r1-header-block">`,
        `    <span class="r1-eyebrow">${iconSvg} Summary · Slide ${slideNumber}</span>`,
        `    <h1 class="close-headline">${safeTitle}</h1>`,
        `  </header>`,
        `  <blockquote class="closing-quote">`,
        `    <p class="quote-copy">${safeSub}</p>`,
        `  </blockquote>`,
        `  <div class="r1-takeaway-strip">`,
        ...pts.map((p, i) => `<article class="r1-glass-card close-cta-bar"><p class="close-next">0${i + 1} · ${escHtml(p)}</p></article>`),
        `  </div>`,
        sourceFooter,
        `</section>`,
      ].filter(Boolean).join('\n');
      const css = [
        `.close-statement {`,
        `  ${vars}`,
        `  justify-content: center;`,
        `  gap: 24px;`,
        `  background-color: var(--slide-bg);`,
        `  background-image: linear-gradient(135deg, var(--slide-bg) 0%, color-mix(in srgb, var(--slide-accent) 12%, var(--slide-bg)) 100%);`,
        `}`,
        `.close-headline { font-size: 64px; line-height: 1.12; max-width: 980px; color: var(--slide-text); }`,
        `.closing-quote { border-left: 5px solid var(--slide-accent); padding-left: 28px; margin: 0; }`,
        `.quote-copy { font-size: 23px; line-height: 1.4; color: var(--slide-text); margin: 0; }`,
        `.close-cta-bar { padding: 14px 18px; }`,
        `.close-next { font-size: 15px; font-weight: 600; color: var(--slide-text); margin: 0; }`,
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

/**
 * Build blueprint-grounded operations for a single existing or new slide. Used
 * both by shard recovery and empty-slide self-healing so recovered slides keep
 * exact topic & source fidelity instead of placeholder filler.
 */
export function buildBlueprintSlideOperations(args: {
  blueprint: BlueprintSlideInput;
  totalSlides: number;
  subject: string;
  themeName?: string;
  target: { mode: 'existing'; slideId: string } | { mode: 'new'; slideRef: string };
  allowedAssetIds?: ReadonlySet<string>;
}): AgentOp[] {
  const { blueprint, totalSlides, subject, themeName, target, allowedAssetIds } = args;
  const theme = getTheme(pickAgencyThemeName(subject, themeName));
  const verifiedAssetId =
    blueprint.imageAssetId && (!allowedAssetIds || allowedAssetIds.has(blueprint.imageAssetId))
      ? blueprint.imageAssetId
      : undefined;
  const safeBp: BlueprintSlideInput = {
    ...blueprint,
    imageAssetId: verifiedAssetId,
  };
  const scene = renderArchetypeScene({
    family: safeBp.layoutFamily,
    slideNumber: safeBp.slideNumber,
    totalSlides,
    title: safeBp.title,
    subtitle: safeBp.keyMessage,
    subject,
    theme,
    blueprint: safeBp,
  });
  const slideName = scrubCopy(safeBp.title, 60) || `Slide ${safeBp.slideNumber}`;
  const ops: AgentOp[] = [];

  if (target.mode === 'existing') {
    ops.push(
      { op: 'rename_slide', slideId: target.slideId, name: slideName },
      { op: 'set_slide_background', slideId: target.slideId, fill: theme.slideBackground },
      {
        op: 'set_slide_source',
        slideId: target.slideId,
        source: { html: scene.html, css: scene.css, js: scene.js },
        narrative: scene.narrative,
      },
    );
    if (verifiedAssetId) {
      ops.push({
        op: 'add_element',
        slideId: target.slideId,
        kind: 'image',
        x: 650,
        y: 120,
        w: 550,
        h: 480,
        props: { assetId: verifiedAssetId },
      });
    }
  } else {
    ops.push(
      { op: 'create_slide', ref: target.slideRef, name: slideName },
      { op: 'set_slide_background', slideRef: target.slideRef, fill: theme.slideBackground },
      {
        op: 'set_slide_source',
        slideRef: target.slideRef,
        source: { html: scene.html, css: scene.css, js: scene.js },
        narrative: scene.narrative,
      },
    );
    if (verifiedAssetId) {
      ops.push({
        op: 'add_element',
        slideRef: target.slideRef,
        kind: 'image',
        x: 650,
        y: 120,
        w: 550,
        h: 480,
        props: { assetId: verifiedAssetId },
      });
    }
  }
  return ops;
}

export interface FallbackShardArgs {
  shard: { shardIndex: number; startSlide: number; endSlide: number };
  totalSlides: number;
  intent: string;
  slidePlan?: string[];
  blueprintSlides?: BlueprintSlideInput[];
  allowedAssetIds?: ReadonlySet<string>;
  direction?: CreativeDirection;
  themeName?: string;
  hasExistingSlide: boolean;
  defaultSlideId: string;
}

/**
 * Deterministic blueprint-grounded recovery for one shard when its LLM worker
 * fails or misses slides. Uses real blueprint points, charts, and verified image
 * assets when available.
 */
export function buildFallbackShardOperations(args: FallbackShardArgs): AgentOp[] {
  const {
    shard,
    totalSlides,
    intent,
    slidePlan,
    blueprintSlides,
    allowedAssetIds,
    direction,
    themeName,
    hasExistingSlide,
    defaultSlideId,
  } = args;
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
    const bp = blueprintSlides?.find((s) => s.slideNumber === slideNum);
    if (bp) {
      const target =
        slideNum === 1 && hasExistingSlide && defaultSlideId
          ? ({ mode: 'existing', slideId: defaultSlideId } as const)
          : ({
              mode: 'new',
              slideRef: shard.shardIndex === 0 ? `s${slideNum}` : `sh${shard.shardIndex}_s${slideNum}`,
            } as const);
      ops.push(
        ...buildBlueprintSlideOperations({
          blueprint: bp,
          totalSlides,
          subject,
          themeName: theme.name,
          target,
          allowedAssetIds,
        }),
      );
      continue;
    }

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
