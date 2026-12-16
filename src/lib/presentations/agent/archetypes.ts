// ─── R1 Presentation Agent: Art-Directed Slide Architecture & Composition Renderer ─
//
// Deterministic, <2ms HTML/CSS/SVG composition synthesizer used for:
//   1. Instant Cover Draft: emitted on NDJSON event #1 so Slide 1 renders
//      immediately with bespoke art direction while parallel shards stream.
//   2. Blueprint-Grounded Slide Synthesis & Recovery: renders all 16 spatial
//      compositions, domain-authentic typography/color systems, bespoke SVG
//      visualizations, spatial maps, conceptual metaphors, quantitative charts,
//      and purposeful finite motion choreography.

import { inferIconForText, renderR1IconSvg } from '../icons';
import { getTheme, type ThemeDef } from '../themes';
import {
  transformSlideContent,
  type SlideVisualModel,
  type VisualTransformationKind,
} from './content-transformer';
import type { CreativeDirection } from './creative-direction';
import {
  designSystemCssVars,
  synthesizeDesignSystem,
  type ArtDirectedDesignSystem,
} from './design-system';
import {
  buildMotionCssForScene,
  describeSlideChoreography,
  type DeckTransitionKind,
} from './motion-choreographer';
import { normalizeStoryTone, type AgentOp } from './ops-schema';
import {
  COMPOSITION_BLUEPRINTS,
  sequenceDeckCompositions,
  type CompositionBlueprintId,
} from './slide-composer';
import {
  renderConceptualMetaphorSvg,
  renderHeroMotifSvg,
  renderLayeredArchitectureSvg,
  renderNetworkTopologySvg,
  renderQuantitativeChartSvg,
  renderSpatialMapSvg,
} from './visual-graphics';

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
  compositionBlueprint?: string;
  transformationKind?: string;
  motionProfile?: string;
  transitionKind?: string;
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
  let sliced = cleaned.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  if (lastSpace >= Math.floor(maxLen * 0.62)) {
    sliced = sliced.slice(0, lastSpace);
  }
  sliced = sliced
    .replace(/[,:;.\-–—…\s]+$/, '')
    .replace(/\s+(?:&|and|the|or|of|with|in|for|to|vs\.?)$/i, '')
    .replace(/[,:;.\-–—…\s]+$/, '');
  return `${sliced}…`;
}

/** Extract a concise deck subject phrase from a natural-language request. */
export function deriveSubjectPhrase(intent: string, fallbackTitle?: string): string {
  let stripped = String(intent ?? '')
    .replace(/^(please\s+)?(create|build|make|generate|design|produce|draft|write|prepare)\s+(a|an|me)?\s*/i, '')
    .replace(/^(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*[- ]?slides?\s*(deck|presentation|keynote|briefing)?\s*(about|on|for|covering)?\s*/i, '')
    .replace(/^(deck|presentation|keynote|slides?|briefing)\s*(about|on|for|covering|from|based on)?\s*/i, '')
    .split(/[.;\n]/)[0]
    ?.trim() ?? '';
  const tailMatch = /\s+(?:with|including|featuring|comparing|from\s+\d{3,4})\b.*$/i.exec(stripped);
  if (tailMatch && tailMatch.index >= 18) {
    stripped = stripped.slice(0, tailMatch.index).trim();
  }
  const colonIdx = stripped.indexOf(':');
  if (stripped.length > 56 && colonIdx >= 18) {
    stripped = stripped.slice(0, colonIdx).trim();
  }
  if (stripped.length > 62) {
    const lastSep = Math.max(stripped.lastIndexOf(' & '), stripped.lastIndexOf(', '));
    if (lastSep >= 22 && lastSep <= 62) {
      stripped = stripped.slice(0, lastSep).trim();
    }
  }
  stripped = stripped.replace(/[.:\s]+$/, '').trim();
  const candidate = scrubCopy(stripped, 64);
  if (candidate && candidate.length >= 3 && !/^(this|the|a|an|it|slides?|deck|presentation)$/i.test(candidate)) {
    return candidate;
  }
  if (fallbackTitle && fallbackTitle.trim().length > 2 && !/^(untitled|new deck)/i.test(fallbackTitle.trim())) {
    const clean = scrubCopy(fallbackTitle, 72);
    if (clean) return clean;
  }
  return 'Presentation Overview';
}

/** Pick the highest-contrast base R1 theme matching the subject when none was explicitly forced. */
export function pickAgencyThemeName(intent: string, currentThemeName?: string): string {
  if (currentThemeName && currentThemeName.trim().length > 0) {
    return getTheme(currentThemeName).name;
  }
  return synthesizeDesignSystem({ intent }).baseThemeName;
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
      subtitle: scrubCopy(bp.keyMessage, 125) || `Focused view of ${scrubCopy(bp.title, 48) || subject}`,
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
    110,
  );

  return { title, subtitle, family, points: [] };
}

function resolveSlideDesignSystem(
  intentOrSubject: string,
  requestedThemeName?: string,
  direction?: CreativeDirection,
): ArtDirectedDesignSystem {
  return synthesizeDesignSystem({
    intent: intentOrSubject,
    requestedThemeName,
    presetTokens: direction?.designTokens,
    artDirectionName: direction?.artDirectionName,
    llmPalette: direction?.palette,
    llmTypePairing: direction?.typePairing,
    llmVisualMotif: direction?.visualMetaphor,
  });
}

function pickCompositionForSlide(
  slideNumber: number,
  totalSlides: number,
  bp: BlueprintSlideInput | undefined,
  model: SlideVisualModel,
  ds: ArtDirectedDesignSystem,
): CompositionBlueprintId {
  const raw = bp?.compositionBlueprint as CompositionBlueprintId | undefined;
  if (raw && raw in COMPOSITION_BLUEPRINTS) return raw;
  const seq = sequenceDeckCompositions(
    [
      {
        slideNumber,
        totalSlides,
        role: bp?.role,
        layoutFamily: bp?.layoutFamily,
        transformationKind: model.kind,
        hasChart: Boolean(model.chart),
        hasImageAsset: Boolean(bp?.imageAssetId),
      },
    ],
    ds,
  );
  return seq[0]?.id ?? 'split-60-40-diagram';
}

function citationFooterHtml(citations?: string[], extraCitation?: string): string {
  const list = [...(citations ?? []), ...(extraCitation ? [extraCitation] : [])]
    .map((c) => scrubCopy(c, 64))
    .filter(Boolean);
  if (list.length === 0) return '';
  return `  <footer class="r1-source-note art-footer">Source: ${escHtml([...new Set(list)].slice(0, 2).join(' · '))}</footer>`;
}

/**
 * Clamp title font size dynamically for long titles while ensuring the slide always
 * exposes >= 56px dominant display typography (or dominant 60-96px numeral alongside).
 */
function headlineSizePx(title: string, isCover: boolean): number {
  const len = title.length;
  if (isCover) {
    if (len > 54) return 46;
    if (len > 36) return 54;
    return 62;
  }
  if (len > 52) return 38;
  if (len > 38) return 44;
  return 56;
}

export interface ArtDirectedRenderResult {
  html: string;
  css: string;
  js: string;
  compositionId: CompositionBlueprintId;
  transformationKind: VisualTransformationKind;
  transition: { kind: DeckTransitionKind; duration: number };
  narrative: { purpose: string; keyMessage: string; visualFocus: string };
  embeddedAssetInScene?: boolean;
}

/**
 * Render one complete, overflow-protected, animated, art-directed 1280x720 HTML/CSS/SVG scene.
 */
export function renderArtDirectedSlideScene(args: {
  family: ArchetypeFamily;
  slideNumber: number;
  totalSlides: number;
  title: string;
  subtitle: string;
  subject: string;
  deckIntent?: string;
  designSystem: ArtDirectedDesignSystem;
  blueprint?: BlueprintSlideInput;
  compositionId?: CompositionBlueprintId;
  theme?: ThemeDef;
}): ArtDirectedRenderResult {
  const { family, slideNumber, totalSlides, title, subtitle, subject, deckIntent, designSystem: ds, blueprint } = args;
  const rawPoints = blueprint?.contentPoints ?? [];

  const model = transformSlideContent({
    slideNumber,
    totalSlides,
    title,
    subtitle,
    role: blueprint?.role,
    layoutFamily: family,
    contentPoints: rawPoints,
    visualEvidence: blueprint?.visualEvidence,
    subject,
    domain: ds.domain,
    intent: deckIntent ? `${deckIntent} ${title} ${subtitle}` : `${subject} ${title} ${subtitle}`,
    imageAssetId: blueprint?.imageAssetId,
    sourceCitations: blueprint?.sourceCitations,
    ...(blueprint?.dataVisual
      ? {
          dataVisual: {
            kind: blueprint.dataVisual.kind === 'table' ? 'bar' : blueprint.dataVisual.kind,
            seriesName: title,
            labels: blueprint.dataVisual.items.map((it) => it.label),
            values: blueprint.dataVisual.items.map((it) => it.numericValue ?? 0),
            displayValues: blueprint.dataVisual.items.map((it) => it.value),
          },
        }
      : {}),
  });

  const compositionId =
    args.compositionId && args.compositionId in COMPOSITION_BLUEPRINTS
      ? args.compositionId
      : pickCompositionForSlide(slideNumber, totalSlides, blueprint, model, ds);
  const choreo = describeSlideChoreography(
    compositionId,
    model.kind,
    slideNumber,
    totalSlides,
    blueprint?.role,
  );
  const vars = designSystemCssVars(ds);
  const icon = inferIconForText(`${subject} ${title}`);
  const safeTitle = escHtml(model.headline);
  const safeSub = escHtml(model.thesis);
  const safeEyebrow = escHtml(model.eyebrow);
  const footer = citationFooterHtml(blueprint?.sourceCitations, model.sourceCitation);
  const motionCss = buildMotionCssForScene(choreo.profile);

  // Base shared CSS enforced on every slide root to prevent 1280x720 overflow or box-collapse
  const baseSceneCss = [
    `.art-scene { ${vars} padding: 48px 68px; width: 1280px; height: 720px; box-sizing: border-box; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; gap: 20px; background-color: var(--slide-bg); background-image: var(--slide-gradient); color: var(--slide-text); font-family: var(--r1-font-body); }`,
    `.art-scene > * { min-height: 0; min-width: 0; }`,
    `.art-hdr { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; }`,
    `.art-hdr-main { display: flex; flex-direction: column; gap: 8px; flex: 1; min-width: 0; }`,
    `.art-hdr-row { display: grid; grid-template-columns: 1.35fr 0.65fr; gap: 28px; align-items: end; }`,
    `.art-eyebrow { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: var(--slide-accent); margin: 0; }`,
    `.art-title { font-family: var(--r1-font-display); font-size: ${headlineSizePx(model.headline, slideNumber === 1)}px; font-weight: 700; line-height: 1.1; letter-spacing: ${ds.typeScale.titleTracking}; color: var(--slide-text); margin: 0; }`,
    `.art-lead { font-size: 18px; line-height: 1.42; color: var(--slide-muted); margin: 0; max-width: 60ch; }`,
    `.art-badge-num { font-family: var(--r1-font-display); font-size: 60px; font-weight: 700; line-height: 1; color: var(--slide-accent); margin: 0; }`,
    `.art-hdr-num { font-family: var(--r1-font-display); font-size: 60px; font-weight: 700; line-height: 0.92; color: var(--slide-accent); opacity: 0.85; flex-shrink: 0; }`,
    `.art-footer { font-size: 12px; color: var(--slide-muted); margin: 0; }`,
    motionCss,
  ].filter(Boolean);

  const slideNumStr = String(slideNumber).padStart(2, '0');
  const hdrWithNum = (extra = '') => [
    `  <header class="art-hdr">`,
    `    <div class="art-hdr-main">`,
    `      <span class="art-eyebrow r1-choreo-kicker">${safeEyebrow}</span>`,
    `      <h1 class="art-title r1-choreo-title">${safeTitle}</h1>`,
    ...(extra ? [extra] : []),
    `    </div>`,
    `    <span class="art-hdr-num" aria-hidden="true">${slideNumStr}</span>`,
    `  </header>`,
  ].join('\n');
  void hdrWithNum;

  let innerHtml = '';
  let extraCss: string[] = [];
  let embeddedAssetInScene = false;
  const assetId = blueprint?.imageAssetId ? blueprint.imageAssetId.trim() : '';
  const assetSrc = assetId ? `/api/files/${encodeURIComponent(assetId)}/raw` : '';
  const assetAlt = escHtml(scrubCopy(blueprint?.imageAssetLabel ?? model.headline, 64));

  switch (compositionId) {
    case 'cinematic-asymmetric-hero': {
      const iconSvg = renderR1IconSvg(icon, { size: 16, color: 'currentColor' });
      const artSvg = renderHeroMotifSvg(ds.visualMotif, ds, slideNumber, model.headline);
      const tags = model.nodes.slice(0, 3);
      const dots = Array.from({ length: 18 }, () => '<span></span>').join('');
      if (assetSrc) embeddedAssetInScene = true;
      innerHtml = [
        `  <div class="hero-geo-split">`,
        `    <div class="hero-left">`,
        `      <span class="art-eyebrow r1-choreo-kicker">${iconSvg} ${escHtml(ds.artDirectionName)}</span>`,
        `      <h1 class="art-title hero-h1 r1-choreo-title">${safeTitle}</h1>`,
        `      <div class="hero-rule r1-anim-rule"></div>`,
        `      <p class="hero-thesis r1-choreo-sub">${safeSub}</p>`,
        tags.length > 0
          ? `      <div class="hero-tags">${tags.map((n, i) => `<span class="hero-pill r1-choreo-stagger-${i + 1}">${escHtml(n.label)}</span>`).join('')}</div>`
          : '',
        `      <div class="r1-dot-grid hero-dots" aria-hidden="true">${dots}</div>`,
        `    </div>`,
        `    <div class="hero-right-stage">`,
        `      <div class="hero-wedge" aria-hidden="true"></div>`,
        `      <div class="hero-pill-slash hero-slash-a" aria-hidden="true"></div>`,
        `      <div class="hero-pill-slash hero-slash-b" aria-hidden="true"></div>`,
        assetSrc
          ? `      <figure class="r1-circle-photo hero-photo-ring r1-hf-clip-circle" aria-label="${assetAlt}"><img src="${assetSrc}" data-r1-asset="${escHtml(assetId)}" alt="${assetAlt}" class="r1-photo-cover" /></figure>`
          : `      <figure class="hero-visual r1-choreo-panel" aria-label="${escHtml(ds.artDirectionName)} artwork">${artSvg}</figure>`,
        `    </div>`,
        `  </div>`,
      ].filter(Boolean).join('\n');
      extraCss = [
        `.hero-geo-split { position: relative; display: grid; grid-template-columns: 1.12fr 0.88fr; gap: 36px; align-items: center; flex: 1; min-height: 0; }`,
        `.hero-left { position: relative; z-index: 2; display: flex; flex-direction: column; justify-content: center; gap: 18px; min-width: 0; }`,
        `.hero-h1 { font-size: ${Math.max(56, headlineSizePx(model.headline, true))}px; line-height: 1.06; }`,
        `.hero-rule { width: 92px; height: 5px; border-radius: 999px; background: var(--slide-accent); }`,
        `.hero-thesis { font-size: 20.5px; line-height: 1.44; color: var(--slide-muted); margin: 0; max-width: 46ch; }`,
        `.hero-tags { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 2px; }`,
        `.hero-pill { padding: 7px 14px; border-radius: 999px; background: var(--slide-surface); border: 1px solid var(--slide-line); font-size: 13px; font-weight: 600; color: var(--slide-text); }`,
        `.hero-dots { margin-top: 6px; }`,
        `.hero-right-stage { position: relative; height: 100%; min-height: 440px; display: flex; align-items: center; justify-content: center; }`,
        `.hero-wedge { position: absolute; right: -68px; top: -48px; bottom: -48px; width: 420px; background: var(--slide-surface-alt); clip-path: polygon(54% 0, 100% 0, 100% 100%, 0 100%); border-left: 4px solid var(--slide-accent); opacity: 0.9; }`,
        `.hero-pill-slash { position: absolute; width: 120px; height: 22px; border-radius: 999px; transform: rotate(-42deg); z-index: 1; }`,
        `.hero-slash-a { top: 44px; right: 24px; background: var(--slide-accent); opacity: 0.82; }`,
        `.hero-slash-b { bottom: 52px; left: 16px; background: var(--slide-accent-2, var(--slide-accent)); opacity: 0.35; }`,
        `.hero-photo-ring { position: relative; z-index: 2; }`,
        `.hero-visual { position: relative; z-index: 2; width: 100%; height: 100%; max-height: 540px; display: flex; align-items: center; justify-content: center; margin: 0; }`,
      ];
      break;
    }

    case 'editorial-poster-cover': {
      const iconSvg = renderR1IconSvg(icon, { size: 16, color: 'currentColor' });
      const artSvg = renderHeroMotifSvg(ds.visualMotif, ds, slideNumber, model.headline);
      const pillars = model.nodes.slice(0, 3);
      innerHtml = [
        `  <header class="poster-top r1-choreo-kicker">`,
        `    <span class="art-eyebrow">${iconSvg} ${escHtml(ds.artDirectionName)}</span>`,
        `    <span class="poster-count">${String(totalSlides).padStart(2, '0')} SLIDES</span>`,
        `  </header>`,
        `  <div class="poster-mid">`,
        `    <div class="poster-copy">`,
        `      <h1 class="art-title poster-h1 r1-choreo-title">${safeTitle}</h1>`,
        `      <p class="poster-sub r1-choreo-sub">${safeSub}</p>`,
        `    </div>`,
        `    <figure class="poster-art r1-choreo-panel">${artSvg}</figure>`,
        `  </div>`,
        `  <div class="poster-strip">`,
        ...pillars.map(
          (p, i) =>
            `    <div class="poster-cell r1-choreo-stagger-${i + 1}"><span class="cell-num">${escHtml(p.badge)}</span><strong class="cell-lbl">${escHtml(p.label)}</strong></div>`,
        ),
        `  </div>`,
      ].join('\n');
      extraCss = [
        `.poster-top { display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--slide-line); padding-bottom: 14px; }`,
        `.poster-count { font-family: var(--r1-font-mono); font-size: 13px; font-weight: 700; color: var(--slide-muted); letter-spacing: 0.1em; }`,
        `.poster-mid { display: grid; grid-template-columns: 1.25fr 0.75fr; gap: 36px; align-items: center; flex: 1; min-height: 0; }`,
        `.poster-copy { display: flex; flex-direction: column; gap: 18px; }`,
        `.poster-h1 { font-size: ${Math.max(56, headlineSizePx(model.headline, true))}px; line-height: 1.07; }`,
        `.poster-sub { font-size: 20px; line-height: 1.44; color: var(--slide-muted); margin: 0; max-width: 52ch; }`,
        `.poster-art { width: 100%; height: 100%; max-height: 390px; display: flex; align-items: center; justify-content: center; margin: 0; }`,
        `.poster-strip { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; border-top: 1px solid var(--slide-line); padding-top: 18px; }`,
        `.poster-cell { display: flex; align-items: center; gap: 12px; }`,
        `.cell-num { font-family: var(--r1-font-mono); font-size: 13px; font-weight: 700; color: var(--slide-accent); }`,
        `.cell-lbl { font-size: 15px; font-weight: 600; color: var(--slide-text); }`,
      ];
      break;
    }

    case 'layered-architecture-stage': {
      const svg = renderLayeredArchitectureSvg(model, ds, slideNumber);
      const callouts = model.nodes.slice(0, 2);
      innerHtml = [
        `  <header class="art-hdr-row">`,
        `    <div class="art-hdr">`,
        `      <span class="art-eyebrow r1-choreo-kicker">${safeEyebrow}</span>`,
        `      <h1 class="art-title r1-choreo-title">${safeTitle}</h1>`,
        `    </div>`,
        `    <p class="art-lead r1-choreo-sub">${safeSub}</p>`,
        `  </header>`,
        `  <div class="arch-body">`,
        `    <figure class="arch-svg r1-choreo-panel">${svg}</figure>`,
        `    <aside class="arch-notes">`,
        `      <p class="art-badge-num">${String(slideNumber).padStart(2, '0')}</p>`,
        ...callouts.map(
          (n, i) =>
            `      <div class="r1-callout-box arch-note-card r1-choreo-stagger-${i + 1}"><h2 class="arch-h2">${escHtml(n.label)}</h2><p class="arch-p">${escHtml(n.detail)}</p></div>`,
        ),
        `    </aside>`,
        `  </div>`,
      ].join('\n');
      extraCss = [
        `.arch-body { display: grid; grid-template-columns: 1.38fr 0.62fr; gap: 28px; align-items: stretch; flex: 1; min-height: 0; }`,
        `.arch-svg { width: 100%; height: 100%; max-height: 440px; margin: 0; display: flex; align-items: center; }`,
        `.arch-notes { display: flex; flex-direction: column; justify-content: center; gap: 14px; }`,
        `.arch-note-card { padding: 14px 18px; }`,
        `.arch-h2 { font-size: 17px; color: var(--slide-text); margin: 0 0 4px; }`,
        `.arch-p { font-size: 14px; line-height: 1.4; color: var(--slide-muted); margin: 0; }`,
      ];
      break;
    }

    case 'process-flow-pipeline': {
      const stages = model.nodes.slice(0, 4);
      const stepIcons = ['compass', 'layers', 'check', 'trending-up'] as const;
      innerHtml = [
        hdrWithNum(`      <p class="art-lead r1-choreo-sub">${safeSub}</p>`),
        `  <div class="r1-chevron-flow" style="grid-template-columns: repeat(${Math.max(2, stages.length)}, minmax(0, 1fr));">`,
        ...stages.map((n, i) => {
          const ic = renderR1IconSvg(stepIcons[i % stepIcons.length], { size: 22, color: '#ffffff' });
          return [
            `    <article class="r1-chevron-col r1-choreo-stagger-${i + 1}" data-fragment="${i + 1}">`,
            `      <div class="r1-chevron-head r1-hf-chevron">`,
            `        <span class="chev-ico">${ic}</span>`,
            `        <span class="chev-badge">${escHtml(n.badge)}</span>`,
            `      </div>`,
            `      <div class="r1-chevron-body">`,
            `        <h2 class="chev-h2">${escHtml(n.label)}</h2>`,
            `        <p class="chev-p">${escHtml(n.detail)}</p>`,
            `      </div>`,
            `    </article>`,
          ].join('\n');
        }),
        `  </div>`,
      ].join('\n');
      extraCss = [
        `.chev-ico { display: inline-flex; align-items: center; justify-content: center; }`,
        `.chev-badge { font-family: var(--r1-font-mono); font-size: 12px; font-weight: 700; letter-spacing: 0.12em; opacity: 0.92; }`,
        `.chev-h2 { font-size: 19px; line-height: 1.25; color: var(--slide-text); margin: 0; }`,
        `.chev-p { font-size: 14.5px; line-height: 1.44; color: var(--slide-muted); margin: 0; }`,
      ];
      break;
    }

    case 'network-constellation-stage': {
      const svg = renderNetworkTopologySvg(model, ds, slideNumber);
      const pts = model.nodes.slice(0, 3);
      innerHtml = [
        `  <header class="art-hdr">`,
        `    <span class="art-eyebrow r1-choreo-kicker">${safeEyebrow}</span>`,
        `    <h1 class="art-title r1-choreo-title">${safeTitle}</h1>`,
        `  </header>`,
        `  <div class="net-grid">`,
        `    <aside class="net-left">`,
        `      <p class="art-badge-num">${String(slideNumber).padStart(2, '0')}</p>`,
        `      <p class="net-lead r1-choreo-sub">${safeSub}</p>`,
        `      <ul class="net-list">`,
        ...pts.map(
          (n, i) =>
            `        <li class="net-item r1-choreo-stagger-${i + 1}"><strong>${escHtml(n.label)}</strong><span>${escHtml(n.detail)}</span></li>`,
        ),
        `      </ul>`,
        `    </aside>`,
        `    <figure class="net-svg r1-choreo-panel">${svg}</figure>`,
        `  </div>`,
      ].join('\n');
      extraCss = [
        `.net-grid { display: grid; grid-template-columns: 0.72fr 1.28fr; gap: 30px; align-items: center; flex: 1; min-height: 0; }`,
        `.net-left { display: flex; flex-direction: column; gap: 14px; }`,
        `.net-lead { font-size: 17px; line-height: 1.45; color: var(--slide-text); margin: 0; }`,
        `.net-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 10px; }`,
        `.net-item { background: var(--slide-surface); border-left: 3px solid var(--slide-accent); padding: 10px 14px; border-radius: 0 10px 10px 0; display: flex; flex-direction: column; gap: 2px; font-size: 14px; color: var(--slide-muted); }`,
        `.net-item strong { font-size: 15px; color: var(--slide-text); }`,
        `.net-svg { width: 100%; height: 100%; max-height: 460px; margin: 0; display: flex; align-items: center; }`,
      ];
      break;
    }

    case 'data-story-canvas': {
      const chart = model.chart;
      const chartSvg = chart
        ? renderQuantitativeChartSvg(chart, ds, slideNumber)
        : renderLayeredArchitectureSvg(model, ds, slideNumber);
      const metricHero = chart?.headlineMetric || model.nodes[0]?.badge || `0${slideNumber}`;
      const takeaways = model.nodes.slice(0, 3);
      innerHtml = [
        `  <header class="art-hdr">`,
        `    <span class="art-eyebrow r1-choreo-kicker">${safeEyebrow}</span>`,
        `    <h1 class="art-title r1-choreo-title">${safeTitle}</h1>`,
        `  </header>`,
        `  <div class="data-split">`,
        `    <aside class="data-aside">`,
        `      <div class="data-hero-box r1-metric-hero">`,
        `        <span class="data-hero-label">Verified Signal</span>`,
        `        <p class="data-hero-num">${escHtml(metricHero)}</p>`,
        `        <p class="data-hero-sub">${safeSub}</p>`,
        `      </div>`,
        ...takeaways.slice(0, 2).map(
          (n, i) =>
            `      <div class="r1-callout-box data-callout r1-choreo-stagger-${i + 1}"><h2 class="data-h2">${escHtml(n.label)}</h2><p class="data-p">${escHtml(n.detail)}</p></div>`,
        ),
        `    </aside>`,
        `    <figure class="data-chart-box r1-choreo-panel">${chartSvg}</figure>`,
        `  </div>`,
      ].join('\n');
      extraCss = [
        `.data-split { display: grid; grid-template-columns: 0.72fr 1.28fr; gap: 30px; align-items: stretch; flex: 1; min-height: 0; }`,
        `.data-aside { display: flex; flex-direction: column; justify-content: space-between; gap: 14px; }`,
        `.data-hero-box { background: var(--slide-surface); border: 1px solid var(--slide-line); border-radius: 16px; padding: 20px 22px; }`,
        `.data-hero-label { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: var(--slide-accent); }`,
        `.data-hero-num { font-family: var(--r1-font-display); font-size: 62px; font-weight: 700; line-height: 1.05; color: var(--slide-accent); margin: 6px 0; }`,
        `.data-hero-sub { font-size: 15px; line-height: 1.4; color: var(--slide-muted); margin: 0; }`,
        `.data-callout { padding: 12px 16px; }`,
        `.data-h2 { font-size: 16px; color: var(--slide-text); margin: 0 0 3px; }`,
        `.data-p { font-size: 13.5px; line-height: 1.38; color: var(--slide-muted); margin: 0; }`,
        `.data-chart-box { width: 100%; height: 100%; max-height: 440px; margin: 0; display: flex; align-items: center; }`,
      ];
      break;
    }

    case 'chronological-ribbon-stage': {
      const events = model.timeline ??
        model.nodes.slice(0, 4).map((n, i) => ({ era: `Stage 0${i + 1}`, title: n.label, detail: n.detail }));
      const clkSvg = renderR1IconSvg('clock', { size: 16, color: 'currentColor' });
      const tlCount = Math.max(2, Math.min(4, events.length));
      innerHtml = [
        `  <header class="art-hdr">`,
        `    <div class="art-hdr-main">`,
        `      <span class="art-eyebrow r1-choreo-kicker">${clkSvg} ${safeEyebrow}</span>`,
        `      <h1 class="art-title r1-choreo-title">${safeTitle}</h1>`,
        `      <p class="art-lead r1-choreo-sub">${safeSub}</p>`,
        `    </div>`,
        `    <span class="art-hdr-num" aria-hidden="true">${slideNumStr}</span>`,
        `  </header>`,
        `  <div class="tl-stage">`,
        `    <div class="tl-track" style="--tl-count: ${tlCount}; grid-template-columns: repeat(${tlCount}, minmax(0, 1fr));">`,
        `      <div class="r1-timeline-axis-line tl-bar" aria-hidden="true"></div>`,
        ...events.slice(0, 4).flatMap((ev, idx) => [
          `      <span class="tl-era r1-choreo-stagger-${idx + 1}" style="grid-column: ${idx + 1};">${escHtml(ev.era)}</span>`,
          `      <span class="tl-dot r1-choreo-stagger-${idx + 1}" style="grid-column: ${idx + 1};" aria-hidden="true"></span>`,
          `      <article class="tl-card r1-choreo-stagger-${idx + 1}" style="grid-column: ${idx + 1};">`,
          `        <h2 class="tl-h2">${escHtml(ev.title)}</h2>`,
          `        <p class="tl-p">${escHtml(ev.detail)}</p>`,
          `      </article>`,
        ]),
        `    </div>`,
        `  </div>`,
      ].join('\n');
      extraCss = [
        `.tl-stage { position: relative; display: flex; flex-direction: column; justify-content: center; flex: 1; min-height: 0; min-width: 0; }`,
        `.tl-track { display: grid; grid-template-rows: minmax(28px, auto) 24px minmax(0, 1fr); column-gap: 20px; row-gap: 10px; align-items: stretch; min-width: 0; }`,
        `.tl-bar { grid-column: 1 / -1; grid-row: 2; align-self: center; height: 3px; width: 100%; background: var(--slide-accent); opacity: 0.45; border-radius: 2px; z-index: 0; }`,
        `.tl-era { grid-row: 1; align-self: end; min-width: 0; font-family: var(--r1-font-mono); font-size: 13px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--slide-accent); overflow-wrap: break-word; }`,
        `.tl-dot { grid-row: 2; align-self: center; justify-self: start; width: 18px; height: 18px; border-radius: 50%; background: var(--slide-accent); border: 4px solid var(--slide-bg); box-shadow: 0 0 0 2px var(--slide-accent); z-index: 1; }`,
        `.tl-card { grid-row: 3; min-width: 0; background: var(--slide-surface); border: 1px solid var(--slide-line); border-radius: 14px; padding: 18px 20px; display: flex; flex-direction: column; gap: 8px; overflow-wrap: break-word; }`,
        `.tl-h2 { font-size: 19px; color: var(--slide-text); margin: 0; }`,
        `.tl-p { font-size: 14.5px; line-height: 1.42; color: var(--slide-muted); margin: 0; }`,
      ];
      break;
    }

    case 'structured-comparison-lanes': {
      const cmp = model.comparison ?? {
        leftTitle: 'Baseline Structure',
        rightTitle: 'Integrated Model',
        rows: model.nodes.slice(0, 3).map((n) => ({
          dimension: n.label,
          left: n.detail,
          right: 'Refined operational alignment',
        })),
      };
      const scSvg = renderR1IconSvg('scale', { size: 16, color: 'currentColor' });
      innerHtml = [
        `  <header class="art-hdr">`,
        `    <div class="art-hdr-main">`,
        `      <span class="art-eyebrow r1-choreo-kicker">${scSvg} ${safeEyebrow}</span>`,
        `      <h1 class="art-title r1-choreo-title">${safeTitle}</h1>`,
        `    </div>`,
        `    <span class="art-hdr-num" aria-hidden="true">${slideNumStr}</span>`,
        `  </header>`,
        `  <table class="cmp-table r1-choreo-panel">`,
        `    <thead>`,
        `      <tr><th class="cmp-dim-h">Dimension</th><th>${escHtml(cmp.leftTitle)}</th><th class="cmp-hi-h">${escHtml(cmp.rightTitle)}</th></tr>`,
        `    </thead>`,
        `    <tbody>`,
        ...cmp.rows.slice(0, 4).map(
          (row) =>
            `      <tr><td class="cmp-dim">${escHtml(row.dimension)}</td><td>${escHtml(row.left)}</td><td class="cmp-hi">${escHtml(row.right)}</td></tr>`,
        ),
        `    </tbody>`,
        `  </table>`,
      ].join('\n');
      extraCss = [
        `.cmp-table { width: 100%; border-collapse: separate; border-spacing: 0; background: var(--slide-surface); border: 1px solid var(--slide-line); border-radius: 16px; overflow: hidden; flex: 1; }`,
        `.cmp-table th { text-align: left; padding: 16px 22px; font-size: 14px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; border-bottom: 2px solid var(--slide-line); color: var(--slide-muted); background: var(--slide-surface-alt); }`,
        `.cmp-table th.cmp-hi-h { color: var(--slide-accent); border-bottom-color: var(--slide-accent); }`,
        `.cmp-table td { padding: 16px 22px; font-size: 15.5px; line-height: 1.4; border-bottom: 1px solid var(--slide-line); color: var(--slide-muted); vertical-align: middle; }`,
        `.cmp-table tr:last-child td { border-bottom: none; }`,
        `.cmp-dim { font-weight: 700; color: var(--slide-text); width: 22%; }`,
        `.cmp-hi { font-weight: 600; color: var(--slide-text); background: var(--slide-surface-alt); }`,
      ];
      break;
    }

    case 'spatial-atlas-composition': {
      const svg = renderSpatialMapSvg(model, ds, slideNumber);
      const zones = model.spatialZones ??
        model.nodes.slice(0, 3).map((n, i) => ({
          region: n.label,
          role: `Zone 0${i + 1}`,
          detail: n.detail,
          xPct: 30 + i * 20,
          yPct: 40,
        }));
      const glSvg = renderR1IconSvg('globe', { size: 16, color: 'currentColor' });
      innerHtml = [
        `  <header class="art-hdr">`,
        `    <div class="art-hdr-main">`,
        `      <span class="art-eyebrow r1-choreo-kicker">${glSvg} ${safeEyebrow}</span>`,
        `      <h1 class="art-title r1-choreo-title">${safeTitle}</h1>`,
        `    </div>`,
        `    <span class="art-hdr-num" aria-hidden="true">${slideNumStr}</span>`,
        `  </header>`,
        `  <div class="map-grid">`,
        `    <figure class="map-svg r1-choreo-panel">${svg}</figure>`,
        `    <aside class="map-zones">`,
        ...zones.slice(0, 3).map(
          (z, i) => [
            `      <article class="map-card r1-choreo-stagger-${i + 1}">`,
            `        <span class="map-role">${escHtml(z.role)}</span>`,
            `        <h2 class="map-h2">${escHtml(z.region)}</h2>`,
            `        <p class="map-p">${escHtml(z.detail)}</p>`,
            `      </article>`,
          ].join('\n'),
        ),
        `    </aside>`,
        `  </div>`,
      ].join('\n');
      extraCss = [
        `.map-grid { display: grid; grid-template-columns: 1.32fr 0.68fr; gap: 28px; align-items: stretch; flex: 1; min-height: 0; }`,
        `.map-svg { width: 100%; height: 100%; max-height: 460px; margin: 0; display: flex; align-items: center; }`,
        `.map-zones { display: flex; flex-direction: column; justify-content: space-between; gap: 12px; }`,
        `.map-card { background: var(--slide-surface); border: 1px solid var(--slide-line); border-left: 3px solid var(--slide-accent); border-radius: 12px; padding: 14px 16px; display: flex; flex-direction: column; gap: 4px; }`,
        `.map-role { font-family: var(--r1-font-mono); font-size: 12px; font-weight: 700; color: var(--slide-accent); text-transform: uppercase; }`,
        `.map-h2 { font-size: 17px; color: var(--slide-text); margin: 0; }`,
        `.map-p { font-size: 13.5px; line-height: 1.38; color: var(--slide-muted); margin: 0; }`,
      ];
      break;
    }

    case 'split-42-58-showcase': {
      const metaphorSvg = renderConceptualMetaphorSvg(model, ds, slideNumber);
      const pts = model.nodes.slice(0, 3);
      if (assetSrc) embeddedAssetInScene = true;
      innerHtml = [
        `  <div class="show-grid">`,
        `    <aside class="show-left">`,
        `      <p class="art-badge-num">${String(slideNumber).padStart(2, '0')}</p>`,
        `      <span class="art-eyebrow r1-choreo-kicker">${safeEyebrow}</span>`,
        `      <h1 class="art-title show-h1 r1-choreo-title">${safeTitle}</h1>`,
        `      <p class="show-lead r1-choreo-sub">${safeSub}</p>`,
        `      <ul class="show-list">`,
        ...pts.map((n, i) => {
          const itemIcon = renderR1IconSvg(['sparkles', 'layers', 'target'][i % 3] as 'sparkles', { size: 15, color: 'currentColor' });
          return `        <li class="show-li r1-choreo-stagger-${i + 1}"><span class="show-ico">${itemIcon}</span><span><strong>${escHtml(n.label)}:</strong> ${escHtml(n.detail)}</span></li>`;
        }),
        `      </ul>`,
        `    </aside>`,
        `    <div class="show-right">`,
        `      <div class="show-accent-ribbon" aria-hidden="true"></div>`,
        assetSrc
          ? `      <figure class="r1-diag-mask show-photo-diag r1-hf-clip-diag" aria-label="${assetAlt}"><img src="${assetSrc}" data-r1-asset="${escHtml(assetId)}" alt="${assetAlt}" class="r1-photo-cover" /></figure>`
          : `      <figure class="r1-media-frame show-frame r1-choreo-panel" aria-label="${assetAlt}"><div class="show-svg-box">${metaphorSvg}</div><figcaption class="r1-media-caption">${assetAlt}</figcaption></figure>`,
        `    </div>`,
        `  </div>`,
      ].join('\n');
      extraCss = [
        `.show-grid { display: grid; grid-template-columns: 0.9fr 1.1fr; gap: 34px; align-items: stretch; flex: 1; min-height: 0; }`,
        `.show-left { background: var(--slide-surface); border: 1px solid var(--slide-line); border-radius: 18px; padding: 28px 30px; display: flex; flex-direction: column; justify-content: center; gap: 14px; }`,
        `.show-h1 { font-size: ${Math.min(44, headlineSizePx(model.headline, false))}px; }`,
        `.show-lead { font-size: 16.5px; line-height: 1.44; color: var(--slide-muted); margin: 0; }`,
        `.show-list { list-style: none; margin: 6px 0 0; padding: 0; display: flex; flex-direction: column; gap: 10px; font-size: 14.5px; color: var(--slide-muted); }`,
        `.show-li { display: flex; align-items: flex-start; gap: 10px; }`,
        `.show-li strong { color: var(--slide-text); }`,
        `.show-ico { width: 28px; height: 28px; border-radius: 9999px; border: 1.5px solid var(--slide-accent); color: var(--slide-accent); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 1px; }`,
        `.show-right { position: relative; min-height: 0; display: flex; align-items: center; }`,
        `.show-accent-ribbon { position: absolute; left: 26px; top: 18px; bottom: 18px; width: 32px; background: var(--slide-accent); transform: skewX(-16deg); border-radius: 6px; opacity: 0.88; }`,
        `.show-photo-diag { max-height: 540px; min-height: 430px; border: 2px solid var(--slide-line); box-shadow: 0 22px 48px -18px rgba(15, 23, 42, 0.25); }`,
        `.show-frame { width: 100%; max-height: 540px; height: 100%; justify-content: space-between; }`,
        `.show-svg-box { flex: 1; min-height: 0; display: flex; align-items: center; }`,
      ];
      break;
    }

    case 'asymmetric-bento-mosaic': {
      const metaphorSvg = renderConceptualMetaphorSvg(model, ds, slideNumber);
      const pts = model.nodes.slice(0, 3);
      if (assetSrc) embeddedAssetInScene = true;
      innerHtml = [
        hdrWithNum(`      <p class="art-lead r1-choreo-sub">${safeSub}</p>`),
        `  <div class="pill-spotlight-grid">`,
        `    <div class="r1-num-pill-stack">`,
        ...pts.map(
          (n, i) => [
            `      <article class="r1-num-pill r1-choreo-stagger-${i + 1}" data-fragment="${i + 1}">`,
            `        <span class="r1-num-pill-badge">${escHtml(n.badge)}</span>`,
            `        <div class="pill-copy"><h2 class="mosaic-h2">${escHtml(n.label)}</h2><p class="mosaic-p">${escHtml(n.detail)}</p></div>`,
            `      </article>`,
          ].join('\n'),
        ),
        `    </div>`,
        assetSrc
          ? `    <div class="pill-right-stage"><figure class="r1-circle-photo r1-hf-clip-circle" aria-label="${assetAlt}"><img src="${assetSrc}" data-r1-asset="${escHtml(assetId)}" alt="${assetAlt}" class="r1-photo-cover" /></figure></div>`
          : `    <figure class="mosaic-hero r1-choreo-panel">${metaphorSvg}</figure>`,
        `  </div>`,
      ].join('\n');
      extraCss = [
        `.pill-spotlight-grid { display: grid; grid-template-columns: 1.08fr 0.92fr; gap: 32px; align-items: center; flex: 1; min-height: 0; }`,
        `.pill-copy { min-width: 0; }`,
        `.pill-right-stage { display: flex; align-items: center; justify-content: center; }`,
        `.mosaic-hero { width: 100%; height: 100%; max-height: 440px; margin: 0; display: flex; align-items: center; }`,
        `.mosaic-h2 { font-size: 18px; color: var(--slide-text); margin: 0 0 3px; }`,
        `.mosaic-p { font-size: 14px; line-height: 1.38; color: var(--slide-muted); margin: 0; }`,
      ];
      break;
    }

    case 'typographic-manifesto-band': {
      const pts = model.nodes.slice(0, 3);
      innerHtml = [
        hdrWithNum(),
        `  <blockquote class="man-quote r1-choreo-panel">`,
        `    <p class="man-lead">${safeSub}</p>`,
        `  </blockquote>`,
        `  <div class="man-strip">`,
        ...pts.map(
          (n, i) => [
            `    <article class="man-item r1-choreo-stagger-${i + 1}">`,
            `      <span class="man-num">${escHtml(n.badge)}</span>`,
            `      <h2 class="man-h2">${escHtml(n.label)}</h2>`,
            `      <p class="man-p">${escHtml(n.detail)}</p>`,
            `    </article>`,
          ].join('\n'),
        ),
        `  </div>`,
      ].join('\n');
      extraCss = [
        `.man-quote { border-left: 6px solid var(--slide-accent); padding: 18px 32px; margin: 0; background: var(--slide-surface); border-radius: 0 16px 16px 0; }`,
        `.man-lead { font-family: var(--r1-font-display); font-size: 28px; line-height: 1.32; color: var(--slide-text); margin: 0; }`,
        `.man-strip { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; }`,
        `.man-item { border-top: 2px solid var(--slide-line); padding-top: 16px; display: flex; flex-direction: column; gap: 6px; }`,
        `.man-num { font-family: var(--r1-font-mono); font-size: 13px; font-weight: 700; color: var(--slide-accent); }`,
        `.man-h2 { font-size: 18px; color: var(--slide-text); margin: 0; }`,
        `.man-p { font-size: 14.5px; line-height: 1.42; color: var(--slide-muted); margin: 0; }`,
      ];
      break;
    }

    case 'chapter-monument-divider': {
      innerHtml = [
        `  <div class="div-wrap">`,
        `    <p class="div-num r1-choreo-kicker">${String(slideNumber).padStart(2, '0')}</p>`,
        `    <h1 class="art-title div-h1 r1-choreo-title">${safeTitle}</h1>`,
        `    <div class="hero-rule r1-anim-rule"></div>`,
        `    <p class="div-sub r1-choreo-sub">${safeSub}</p>`,
        `  </div>`,
      ].join('\n');
      extraCss = [
        `.art-scene { background-image: linear-gradient(135deg, var(--slide-bg) 0%, var(--slide-surface-alt) 100%); justify-content: center; }`,
        `.div-wrap { display: flex; flex-direction: column; justify-content: center; gap: 20px; max-width: 980px; }`,
        `.div-num { font-family: var(--r1-font-display); font-size: 96px; font-weight: 700; line-height: 0.95; color: var(--slide-accent); margin: 0; }`,
        `.div-h1 { font-size: 58px; line-height: 1.1; }`,
        `.hero-rule { width: 96px; height: 4px; border-radius: 999px; background: var(--slide-accent); }`,
        `.div-sub { font-size: 22px; line-height: 1.45; color: var(--slide-muted); margin: 0; max-width: 58ch; }`,
      ];
      break;
    }

    case 'synthesis-closing-matrix': {
      const checkSvg = renderR1IconSvg('check', { size: 16, color: 'currentColor' });
      const pts = model.nodes.slice(0, 3);
      if (assetSrc) embeddedAssetInScene = true;
      innerHtml = assetSrc
        ? [
            `  <div class="close-photo-wrap">`,
            `    <figure class="close-photo-bg r1-choreo-panel" aria-label="${assetAlt}"><img src="${assetSrc}" data-r1-asset="${escHtml(assetId)}" alt="${assetAlt}" class="r1-photo-cover" /></figure>`,
            `    <div class="close-card-hero r1-hf-float-card">`,
            `      <span class="art-eyebrow r1-choreo-kicker">${checkSvg} ${safeEyebrow}</span>`,
            `      <h1 class="art-title close-h1-sm r1-choreo-title">${safeTitle}</h1>`,
            `      <p class="close-lead r1-choreo-sub">${safeSub}</p>`,
            `      <div class="close-strip">`,
            ...pts.map(
              (n, i) => [
                `        <article class="close-card r1-choreo-stagger-${i + 1}">`,
                `          <span class="close-idx">${escHtml(n.badge)}</span>`,
                `          <h2 class="close-h2">${escHtml(n.label)}</h2>`,
                `          <p class="close-p">${escHtml(n.detail)}</p>`,
                `        </article>`,
              ].join('\n'),
            ),
            `      </div>`,
            `    </div>`,
            `  </div>`,
          ].join('\n')
        : [
            `  <header class="art-hdr">`,
            `    <span class="art-eyebrow r1-choreo-kicker">${checkSvg} ${safeEyebrow}</span>`,
            `    <h1 class="art-title close-h1 r1-choreo-title">${safeTitle}</h1>`,
            `  </header>`,
            `  <blockquote class="close-quote r1-choreo-panel">`,
            `    <p class="close-lead">${safeSub}</p>`,
            `  </blockquote>`,
            `  <div class="close-strip">`,
            ...pts.map(
              (n, i) => [
                `    <article class="close-card r1-choreo-stagger-${i + 1}">`,
                `      <span class="close-idx">${escHtml(n.badge)}</span>`,
                `      <h2 class="close-h2">${escHtml(n.label)}</h2>`,
                `      <p class="close-p">${escHtml(n.detail)}</p>`,
                `    </article>`,
              ].join('\n'),
            ),
            `  </div>`,
          ].join('\n');
      extraCss = assetSrc
        ? [
            `.art-scene { padding: 0; position: relative; }`,
            `.close-photo-wrap { position: relative; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; padding: 48px 68px; }`,
            `.close-photo-bg { position: absolute; inset: 0; margin: 0; overflow: hidden; opacity: 0.34; }`,
            `.close-card-hero { position: relative; z-index: 2; width: 100%; background: var(--slide-surface); border: 1px solid var(--slide-line); border-top: 5px solid var(--slide-accent); border-radius: 20px; padding: 34px 38px; display: flex; flex-direction: column; gap: 20px; box-shadow: 0 28px 64px -22px rgba(15, 23, 42, 0.35); }`,
            `.close-h1-sm { font-size: ${Math.max(46, Math.min(58, headlineSizePx(model.headline, true)))}px; line-height: 1.08; margin: 0; }`,
            `.close-lead { font-size: 19px; line-height: 1.42; color: var(--slide-muted); margin: 0; }`,
            `.close-strip { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }`,
            `.close-card { background: var(--slide-bg); border: 1px solid var(--slide-line); border-top: 3px solid var(--slide-accent); border-radius: 14px; padding: 16px 18px; display: flex; flex-direction: column; gap: 6px; }`,
            `.close-idx { font-family: var(--r1-font-mono); font-size: 13px; font-weight: 700; color: var(--slide-accent); }`,
            `.close-h2 { font-size: 17px; color: var(--slide-text); margin: 0; }`,
            `.close-p { font-size: 14px; line-height: 1.4; color: var(--slide-muted); margin: 0; }`,
          ]
        : [
            `.art-scene { justify-content: center; gap: 26px; }`,
            `.close-h1 { font-size: ${Math.max(56, headlineSizePx(model.headline, true))}px; line-height: 1.08; max-width: 980px; }`,
            `.close-quote { border-left: 5px solid var(--slide-accent); padding: 14px 28px; margin: 0; }`,
            `.close-lead { font-size: 21px; line-height: 1.42; color: var(--slide-text); margin: 0; }`,
            `.close-strip { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }`,
            `.close-card { background: var(--slide-surface); border: 1px solid var(--slide-line); border-top: 3px solid var(--slide-accent); border-radius: 14px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; }`,
            `.close-idx { font-family: var(--r1-font-mono); font-size: 13px; font-weight: 700; color: var(--slide-accent); }`,
            `.close-h2 { font-size: 18px; color: var(--slide-text); margin: 0; }`,
            `.close-p { font-size: 14.5px; line-height: 1.4; color: var(--slide-muted); margin: 0; }`,
          ];
      break;
    }

    case 'visual-metaphor-spotlight':
    case 'split-60-40-diagram':
    default: {
      const svg =
        compositionId === 'visual-metaphor-spotlight'
          ? renderConceptualMetaphorSvg(model, ds, slideNumber)
          : renderNetworkTopologySvg(model, ds, slideNumber);
      const pts = model.nodes.slice(0, 3);
      innerHtml = [
        hdrWithNum(),
        `  <div class="spot-grid">`,
        `    <div class="spot-left">`,
        `      <p class="spot-lead r1-choreo-sub">${safeSub}</p>`,
        ...pts.map(
          (n, i) => [
            `      <article class="r1-callout-box spot-row r1-choreo-stagger-${i + 1}">`,
            `        <h2 class="spot-h2">${escHtml(n.badge)} · ${escHtml(n.label)}</h2>`,
            `        <p class="spot-p">${escHtml(n.detail)}</p>`,
            `      </article>`,
          ].join('\n'),
        ),
        `    </div>`,
        `    <figure class="spot-svg r1-choreo-panel">${svg}</figure>`,
        `  </div>`,
      ].join('\n');
      extraCss = [
        `.spot-grid { display: grid; grid-template-columns: 0.96fr 1.04fr; gap: 32px; align-items: center; flex: 1; min-height: 0; }`,
        `.spot-left { display: flex; flex-direction: column; gap: 14px; }`,
        `.spot-lead { font-size: 17px; line-height: 1.44; color: var(--slide-muted); margin: 0 0 4px; }`,
        `.spot-row { padding: 14px 18px; }`,
        `.spot-h2 { font-size: 17px; color: var(--slide-text); margin: 0 0 3px; }`,
        `.spot-p { font-size: 14.5px; line-height: 1.4; color: var(--slide-muted); margin: 0; }`,
        `.spot-svg { width: 100%; height: 100%; max-height: 450px; margin: 0; display: flex; align-items: center; }`,
      ];
      break;
    }
  }

  const html = [
    `<section class="r1-scene art-scene" data-layout="${escHtml(compositionId)}" data-motion="${escHtml(choreo.profile)}">`,
    innerHtml,
    footer,
    `</section>`,
  ].filter(Boolean).join('\n');

  const css = [...baseSceneCss, ...extraCss].join('\n');

  return {
    html,
    css,
    js: '',
    compositionId,
    transformationKind: model.kind,
    transition: { kind: choreo.transitionKind, duration: choreo.transitionDurationSec },
    narrative: {
      purpose: `${compositionId} (${model.kind})`,
      keyMessage: model.headline,
      visualFocus: `${ds.artDirectionName} · ${choreo.profile}`,
    },
    ...(embeddedAssetInScene ? { embeddedAssetInScene: true } : {}),
  };
}

export interface InstantCoverArgs {
  intent: string;
  title?: string;
  themeName?: string;
  hasExistingSlide: boolean;
  defaultSlideId: string;
  totalSlides: number;
  direction?: CreativeDirection;
  heroAssetId?: string;
  heroAssetLabel?: string;
}

/**
 * Build deterministic Slide 1 cover operations (<2ms) emitting bespoke Art Direction
 * theme tokens (`update_theme`), Slide 1 hero artwork, and finite motion choreography.
 */
export function buildInstantCoverOperations(args: InstantCoverArgs): AgentOp[] {
  const ds = resolveSlideDesignSystem(args.intent, args.themeName, args.direction);
  const subject = deriveSubjectPhrase(args.intent, args.title);
  const meta = slideTopicFromPlan(1, Math.max(1, args.totalSlides), subject, undefined, args.direction);
  const heroBp: BlueprintSlideInput | undefined = args.heroAssetId
    ? {
        slideNumber: 1,
        title: meta.title,
        role: 'cover',
        layoutFamily: 'hero',
        keyMessage: meta.subtitle,
        contentPoints: meta.points,
        imageAssetId: args.heroAssetId,
        imageAssetLabel: args.heroAssetLabel,
      }
    : undefined;
  const scene = renderArtDirectedSlideScene({
    family: 'hero',
    slideNumber: 1,
    totalSlides: Math.max(1, args.totalSlides),
    title: meta.title,
    subtitle: meta.subtitle,
    subject,
    designSystem: ds,
    ...(heroBp ? { blueprint: heroBp } : {}),
  });

  const ops: AgentOp[] = [
    { op: 'apply_theme', theme: ds.baseThemeName },
    {
      op: 'update_theme',
      theme: {
        name: ds.artDirectionName,
        variant: ds.variant,
        tokens: { ...ds.tokens },
        fontPair: { display: ds.fontPair.display, body: ds.fontPair.body },
      },
    },
    { op: 'update_title', title: subject },
  ];
  if (args.hasExistingSlide && args.defaultSlideId) {
    ops.push(
      { op: 'rename_slide', slideId: args.defaultSlideId, name: meta.title.slice(0, 60) },
      { op: 'set_slide_background', slideId: args.defaultSlideId, fill: ds.tokens.bg },
      { op: 'set_slide_transition', slideId: args.defaultSlideId, transition: scene.transition.kind, duration: scene.transition.duration },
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
      { op: 'set_slide_background', slideRef: 's1', fill: ds.tokens.bg },
      { op: 'set_slide_transition', slideRef: 's1', transition: scene.transition.kind, duration: scene.transition.duration },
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
 * Build blueprint-grounded operations for one slide with full Art Direction,
 * bespoke SVG synthesis, and purposeful slide transition.
 */
export function buildBlueprintSlideOperations(args: {
  blueprint: BlueprintSlideInput;
  totalSlides: number;
  subject: string;
  deckIntent?: string;
  themeName?: string;
  direction?: CreativeDirection;
  designSystem?: ArtDirectedDesignSystem;
  target: { mode: 'existing'; slideId: string } | { mode: 'new'; slideRef: string };
  allowedAssetIds?: ReadonlySet<string>;
}): AgentOp[] {
  const { blueprint, totalSlides, subject, deckIntent, themeName, direction, target, allowedAssetIds } = args;
  const ds = args.designSystem ?? resolveSlideDesignSystem(subject, themeName, direction);
  const verifiedAssetId =
    blueprint.imageAssetId && (!allowedAssetIds || allowedAssetIds.has(blueprint.imageAssetId))
      ? blueprint.imageAssetId
      : undefined;
  const safeBp: BlueprintSlideInput = {
    ...blueprint,
    imageAssetId: verifiedAssetId,
  };
  const scene = renderArtDirectedSlideScene({
    family: safeBp.layoutFamily,
    slideNumber: safeBp.slideNumber,
    totalSlides,
    title: safeBp.title,
    subtitle: safeBp.keyMessage,
    subject,
    deckIntent,
    designSystem: ds,
    blueprint: safeBp,
  });
  const slideName = scrubCopy(safeBp.title, 60) || `Slide ${safeBp.slideNumber}`;
  const ops: AgentOp[] = [];

  if (target.mode === 'existing') {
    ops.push(
      { op: 'rename_slide', slideId: target.slideId, name: slideName },
      { op: 'set_slide_background', slideId: target.slideId, fill: ds.tokens.bg },
      { op: 'set_slide_transition', slideId: target.slideId, transition: scene.transition.kind, duration: scene.transition.duration },
      {
        op: 'set_slide_source',
        slideId: target.slideId,
        source: { html: scene.html, css: scene.css, js: scene.js },
        narrative: scene.narrative,
      },
    );
    if (verifiedAssetId && !scene.embeddedAssetInScene) {
      ops.push({
        op: 'add_element',
        slideId: target.slideId,
        kind: 'image',
        x: 620,
        y: 110,
        w: 580,
        h: 490,
        props: { assetId: verifiedAssetId },
      });
    }
  } else {
    ops.push(
      { op: 'create_slide', ref: target.slideRef, name: slideName },
      { op: 'set_slide_background', slideRef: target.slideRef, fill: ds.tokens.bg },
      { op: 'set_slide_transition', slideRef: target.slideRef, transition: scene.transition.kind, duration: scene.transition.duration },
      {
        op: 'set_slide_source',
        slideRef: target.slideRef,
        source: { html: scene.html, css: scene.css, js: scene.js },
        narrative: scene.narrative,
      },
    );
    if (verifiedAssetId && !scene.embeddedAssetInScene) {
      ops.push({
        op: 'add_element',
        slideRef: target.slideRef,
        kind: 'image',
        x: 620,
        y: 110,
        w: 580,
        h: 490,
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
  designSystem?: ArtDirectedDesignSystem;
  hasExistingSlide: boolean;
  defaultSlideId: string;
}

/**
 * Deterministic blueprint-grounded synthesis/recovery for one shard. Emits
 * custom Art Direction tokens (`update_theme`), varied non-repeating spatial
 * compositions, inline SVG diagrams/charts/maps, and coordinated transitions.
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
  const ds = args.designSystem ?? resolveSlideDesignSystem(intent, themeName, direction);
  const subject = deriveSubjectPhrase(intent);
  const ops: AgentOp[] = [];

  if (shard.shardIndex === 0) {
    ops.push(
      { op: 'apply_theme', theme: ds.baseThemeName },
      {
        op: 'update_theme',
        theme: {
          name: ds.artDirectionName,
          variant: ds.variant,
          tokens: { ...ds.tokens },
          fontPair: { display: ds.fontPair.display, body: ds.fontPair.body },
        },
      },
      { op: 'update_title', title: subject },
      {
        op: 'set_deck_story',
        story: {
          topic: subject,
          audience: direction?.audience,
          goal: direction?.purpose,
          tone: normalizeStoryTone(direction?.tone || ds.tone),
          narrativeArc: direction?.narrative,
          visualLanguage: ds.artDirectionName,
        },
      },
    );
  }

  const deckInputs = Array.from({ length: Math.max(1, totalSlides) }, (_, idx) => {
    const n = idx + 1;
    const bpN = blueprintSlides?.find((s) => s.slideNumber === n);
    const metaN = slideTopicFromPlan(n, totalSlides, subject, slidePlan, direction, bpN);
    const modelN = transformSlideContent({
      slideNumber: n,
      totalSlides,
      title: metaN.title,
      subtitle: metaN.subtitle,
      role: bpN?.role,
      layoutFamily: metaN.family,
      contentPoints: metaN.points,
      visualEvidence: bpN?.visualEvidence,
      subject,
      domain: ds.domain,
      intent: `${subject} ${metaN.title} ${metaN.subtitle}`,
      imageAssetId: bpN?.imageAssetId,
    });
    return {
      slideNumber: n,
      totalSlides,
      role: bpN?.role,
      layoutFamily: metaN.family,
      transformationKind:
        (bpN?.transformationKind as VisualTransformationKind | undefined) ?? modelN.kind,
      hasChart: Boolean(bpN?.dataVisual || modelN.chart),
      hasImageAsset: Boolean(bpN?.imageAssetId),
    };
  });
  const deckCompositions = sequenceDeckCompositions(deckInputs, ds);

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
          blueprint: bp.compositionBlueprint
            ? bp
            : { ...bp, compositionBlueprint: deckCompositions[slideNum - 1]?.id },
          totalSlides,
          subject,
          deckIntent: intent,
          themeName: ds.baseThemeName,
          direction,
          designSystem: ds,
          target,
          allowedAssetIds,
        }),
      );
      continue;
    }

    const meta = slideTopicFromPlan(slideNum, totalSlides, subject, slidePlan, direction);
    const scene = renderArtDirectedSlideScene({
      family: meta.family,
      slideNumber: slideNum,
      totalSlides,
      title: meta.title,
      subtitle: meta.subtitle,
      subject,
      deckIntent: intent,
      designSystem: ds,
      compositionId: deckCompositions[slideNum - 1]?.id,
    });
    const slideName = meta.title.slice(0, 60) || `Slide ${slideNum}`;

    if (slideNum === 1 && hasExistingSlide && defaultSlideId) {
      ops.push(
        { op: 'rename_slide', slideId: defaultSlideId, name: slideName },
        { op: 'set_slide_background', slideId: defaultSlideId, fill: ds.tokens.bg },
        { op: 'set_slide_transition', slideId: defaultSlideId, transition: scene.transition.kind, duration: scene.transition.duration },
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
      { op: 'set_slide_background', slideRef: ref, fill: ds.tokens.bg },
      { op: 'set_slide_transition', slideRef: ref, transition: scene.transition.kind, duration: scene.transition.duration },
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
