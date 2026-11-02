// ─── Deterministic visual-composition analysis ───────────────────────────────
// What this module IS: measurable, reproducible observations about how a built
// deck is composed — occupancy, type sizes, contrast, alignment, palette and
// type consistency, element census, and structural repetition. Every number is
// computed from the document (and, when available, from real rendered
// evidence), so it can be checked and regressed.
//
// What this module IS NOT: an aesthetic judge. Narrative coherence, image
// relevance, chart legibility and "does this look good" need a human or a
// genuine vision model looking at the pixels. Those are reported as
// `notAssessable` with a reason — never converted into a number or a pass.
//
// This distinction is load-bearing. A deck can pass every DOM/render check and
// still be visually poor; treating these observations as a quality score would
// recreate exactly the dishonesty Phase 7 exists to remove.

import type { Presentation, PresentationElement, TextContent } from '../schema';
import { SLIDE_HEIGHT, SLIDE_WIDTH, textToPlain } from '../schema';
import type { RenderedSlideEvidence } from '../render-inspection';

export type VisualFindingKind =
  | 'tiny-body-text'
  | 'low-contrast-text'
  | 'text-overflow-risk'
  | 'element-outside-slide'
  | 'sparse-slide'
  | 'crowded-slide'
  | 'no-heading'
  | 'repeated-layout'
  | 'type-drift'
  | 'alignment-drift'
  | 'missing-asset'
  | 'asset-still-loading'
  | 'no-media-in-deck'
  | 'empty-slide';

export interface VisualFinding {
  /** Slide id, or `deck` for a whole-deck observation. */
  scope: string;
  kind: VisualFindingKind;
  /** `attention` = objectively outside a declared floor; `observation` = a fact. */
  level: 'attention' | 'observation';
  detail: string;
  /** The measured values behind the finding, so a reader can verify it. */
  measured?: Record<string, number | string>;
}

export interface NotAssessable {
  aspect:
    | 'narrative-coherence'
    | 'slide-purpose'
    | 'aesthetic-quality'
    | 'image-relevance'
    | 'chart-clarity'
    | 'diagram-clarity';
  reason: string;
}

export interface SlideComposition {
  slideId: string;
  index: number;
  name: string;
  /** Visible native elements + authored scene content. */
  elementCount: number;
  textBlocks: number;
  mediaBlocks: number;
  dataBlocks: number;
  shapeBlocks: number;
  characters: number;
  /** Union area of visible elements / usable safe area, in [0,1]. */
  occupancy: number;
  /** Largest font size on the slide, or null when nothing sets one. */
  maxFontPx: number | null;
  /** Smallest non-exempt font size, or null. */
  minBodyPx: number | null;
  /** Title-to-body size ratio, or null when either is missing. */
  titleBodyRatio: number | null;
  /** Lowest measured WCAG contrast ratio, or null when no pair is known. */
  minContrast: number | null;
  /** Share of element edges snapped to the 8 px grid, in [0,1]. */
  gridAlignment: number;
  /** Distinct font families used. */
  fontFamilies: string[];
  /** Distinct colours used (normalised hex, only when parseable). */
  colors: string[];
  /** Structural signature used for repetition detection. */
  signature: string;
  hasHeading: boolean;
  /** From rendered evidence when provided. */
  rendered: {
    available: boolean;
    characters: number;
    mediaBlocks: number;
    assetsFailed: number;
    assetsPending: number;
  } | null;
}

export interface VisualQualityReport {
  deck: {
    slideCount: number;
    /** Mean of slide occupancy values, in [0,1]. */
    meanOccupancy: number;
    distinctSignatures: number;
    /** Longest run of consecutive slides sharing one signature. */
    longestRepeatRun: number;
    distinctFontFamilies: string[];
    distinctColors: string[];
    totalCharacters: number;
    slidesWithMedia: number;
    slidesWithData: number;
  };
  slides: SlideComposition[];
  findings: VisualFinding[];
  notAssessable: NotAssessable[];
  /** Always null: this analysis produces no aesthetic score by design. */
  aestheticScore: null;
  /** Always `not-assessed`: DOM geometry cannot stand in for visual taste. */
  visualVerdict: 'not-assessed';
}

const CONTENT_MARGIN = 32;

function isVisible(el: PresentationElement): boolean {
  return !el.hidden && (el.appearance?.opacity ?? 1) > 0.01;
}

function plain(content: TextContent | undefined): string {
  return content ? textToPlain(content).trim() : '';
}

function sceneText(html: string): string {
  return String(html ?? '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hex(value: string | undefined): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  const m3 = /^#([0-9a-f]{3})$/i.exec(v);
  if (m3) return `#${m3[1].split('').map((c) => c + c).join('').toLowerCase()}`;
  const m6 = /^#([0-9a-f]{6})$/i.exec(v);
  return m6 ? `#${m6[1].toLowerCase()}` : null;
}

function rgb(value: string): { r: number; g: number; b: number } | null {
  const h = hex(value);
  if (!h) return null;
  const n = parseInt(h.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function luminance(c: { r: number; g: number; b: number }): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}

function contrast(a: string, b: string): number | null {
  const ca = rgb(a);
  const cb = rgb(b);
  if (!ca || !cb) return null;
  const la = luminance(ca);
  const lb = luminance(cb);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** Roles that the design spec explicitly exempts from the 18/28 px floors. */
const SMALL_TEXT_EXEMPT = new Set(['citation', 'page-number', 'footer', 'label']);

const DATA_KINDS = new Set([
  'table', 'bar-chart', 'line-chart', 'pie-chart', 'donut-chart', 'area-chart',
  'stat-card', 'metric', 'timeline', 'diagram-node', 'diagram-connector', 'flowchart',
]);
const SHAPE_KINDS = new Set([
  'rect', 'rounded-rect', 'circle', 'ellipse', 'line', 'arrow', 'polygon', 'divider',
]);
const HEADING_KINDS = new Set(['heading', 'slide-title', 'header', 'subheading']);

function hasSceneHeading(html: string): boolean {
  return /<h[1-3]\b/i.test(html);
}

function gridSnapped(value: number): boolean {
  return Math.abs(value - Math.round(value / 8) * 8) <= 1;
}

function textCapacity(el: PresentationElement): number | null {
  if (!el.text) return null;
  const sizes = el.text.paragraphs.flatMap((p) => p.runs.map((r) => r.fontSize ?? 0)).filter((s) => s > 0);
  if (sizes.length === 0) return null;
  const size = Math.max(...sizes);
  const lineHeight = size * (el.text.lineHeight ?? 1.2);
  const perLine = Math.max(1, Math.floor(el.w / (size * 0.5)));
  return Math.max(1, Math.floor(el.h / lineHeight)) * perLine;
}

function slideSignature(el: {
  kinds: string[];
  left: number;
  top: number;
  hasHeading: boolean;
  media: number;
  data: number;
}): string {
  const cols = el.left < SLIDE_WIDTH * 0.3 ? 'L' : el.left > SLIDE_WIDTH * 0.45 ? 'R' : 'C';
  const rows = el.top < SLIDE_HEIGHT * 0.3 ? 'T' : el.top > SLIDE_HEIGHT * 0.45 ? 'B' : 'M';
  return `${el.kinds.join('+') || 'none'}|${cols}${rows}|h${el.hasHeading ? 1 : 0}|m${el.media}|d${el.data}`;
}

function occupancy(elements: PresentationElement[]): number {
  const grid = 8;
  const x0 = CONTENT_MARGIN;
  const y0 = CONTENT_MARGIN;
  const w = SLIDE_WIDTH - CONTENT_MARGIN * 2;
  const h = SLIDE_HEIGHT - CONTENT_MARGIN * 2;
  const cells = new Set<string>();
  for (const el of elements) {
    const gx0 = Math.max(x0, Math.floor(el.x / grid));
    const gx1 = Math.min(x0 + w, Math.ceil((el.x + el.w) / grid));
    const gy0 = Math.max(y0, Math.floor(el.y / grid));
    const gy1 = Math.min(y0 + h, Math.ceil((el.y + el.h) / grid));
    for (let gx = gx0; gx < gx1; gx += 1) for (let gy = gy0; gy < gy1; gy += 1) cells.add(`${gx}:${gy}`);
  }
  const total = (w / grid) * (h / grid);
  return total > 0 ? Math.min(1, cells.size / total) : 0;
}

/**
 * Analyse a built deck. `rendered` is optional: without it the analysis works
 * from document geometry only, and says so per slide (`rendered:null`).
 */
export function analyzeVisualQuality(
  deck: Presentation,
  rendered: Map<string, RenderedSlideEvidence> = new Map(),
): VisualQualityReport {
  const slides: SlideComposition[] = [];
  const findings: VisualFinding[] = [];

  const deckFonts = new Set<string>();
  const deckColors = new Set<string>();
  const signatures: string[] = [];

  deck.slides.forEach((slide, index) => {
    const visible = slide.elements.filter(isVisible);
    const sourceText = sceneText(slide.source?.html ?? '');
    const nativeText = visible.map((el) => plain(el.text)).join(' ');
    const characters = (nativeText + ' ' + sourceText).replace(/\s+/g, ' ').trim().length;

    const textBlocks = visible.filter((el) => el.text && plain(el.text).length > 0).length;
    const mediaBlocks = visible.filter((el) => ['image', 'image-slot', 'media-frame'].includes(el.kind)).length;
    const dataBlocks = visible.filter((el) => DATA_KINDS.has(el.kind)).length;
    const shapeBlocks = visible.filter((el) => SHAPE_KINDS.has(el.kind)).length;

    const sizes = visible
      .flatMap((el) => el.text?.paragraphs.flatMap((p) => p.runs.map((r) => r.fontSize ?? 0)) ?? [])
      .filter((s) => s > 0);
    const maxFontPx = sizes.length > 0 ? Math.max(...sizes) : null;
    const bodySizes = visible
      .filter((el) => !SMALL_TEXT_EXEMPT.has(el.kind))
      .flatMap((el) => el.text?.paragraphs.flatMap((p) => p.runs.map((r) => r.fontSize ?? 0)) ?? [])
      .filter((s) => s > 0);
    const minBodyPx = bodySizes.length > 0 ? Math.min(...bodySizes) : null;
    const titleBodyRatio = maxFontPx !== null && minBodyPx !== null && minBodyPx > 0
      ? maxFontPx / minBodyPx
      : null;

    const bg = slide.background?.fill ?? '#ffffff';
    const textColors = visible
      .flatMap((el) => el.text?.paragraphs.flatMap((p) => p.runs.map((r) => r.color)) ?? [])
      .filter((c): c is string => typeof c === 'string');
    const contrasts = textColors.map((c) => contrast(c, bg)).filter((v): v is number => v !== null);
    const minContrast = contrasts.length > 0 ? Math.min(...contrasts) : null;

    const edgeValues = visible.flatMap((el) => [el.x, el.y, el.w, el.h]);
    const gridAlignment = edgeValues.length > 0
      ? edgeValues.filter(gridSnapped).length / edgeValues.length
      : 1;

    const fontFamilies = unique(visible
      .flatMap((el) => el.text?.paragraphs.flatMap((p) => p.runs.map((r) => r.fontFamily)) ?? [])
      .filter((f): f is string => typeof f === 'string' && f.trim().length > 0));
    fontFamilies.forEach((f) => deckFonts.add(f));

    const colors = unique([
      ...visible.map((el) => el.appearance?.fill),
      ...visible.map((el) => el.appearance?.stroke),
      ...textColors,
    ].filter((c): c is string => typeof c === 'string')
      .map(hex)
      .filter((c): c is string => c !== null));
    colors.forEach((c) => deckColors.add(c));

    const hasHeading = visible.some((el) => (HEADING_KINDS.has(el.kind) && plain(el.text).length > 0))
      || hasSceneHeading(slide.source?.html ?? '');
    const lead = visible.slice().sort((a, b) => b.w * b.h - a.w * a.h)[0];
    const signature = slideSignature({
      kinds: unique(visible.map((el) => el.kind)),
      left: lead?.x ?? 0,
      top: lead?.y ?? 0,
      hasHeading,
      media: mediaBlocks,
      data: dataBlocks,
    });
    signatures.push(signature);

    const occ = occupancy(visible);
    const evidence = rendered.get(slide.id) ?? null;

    const comp: SlideComposition = {
      slideId: slide.id,
      index,
      name: slide.name,
      elementCount: visible.length,
      textBlocks,
      mediaBlocks,
      dataBlocks,
      shapeBlocks,
      characters,
      occupancy: round(occ),
      maxFontPx,
      minBodyPx,
      titleBodyRatio: titleBodyRatio === null ? null : round(titleBodyRatio),
      minContrast: minContrast === null ? null : round(minContrast),
      gridAlignment: round(gridAlignment),
      fontFamilies,
      colors,
      signature,
      hasHeading,
      rendered: evidence
        ? {
            available: evidence.available,
            characters: evidence.content.characters,
            mediaBlocks: evidence.content.mediaBlocks,
            assetsFailed: evidence.assets.failed.length,
            assetsPending: evidence.assets.pending.length,
          }
        : null,
    };
    slides.push(comp);

    // ── deterministic findings (no scores) ──
    if (characters === 0 && mediaBlocks === 0 && shapeBlocks === 0 && !slide.source?.html) {
      findings.push({
        scope: slide.id,
        kind: 'empty-slide',
        level: 'attention',
        detail: `slide ${index + 1} has no text, media, shapes or authored scene`,
      });
    }

    if (minBodyPx !== null && minBodyPx < 18) {
      findings.push({
        scope: slide.id,
        kind: 'tiny-body-text',
        level: 'attention',
        detail: `slide ${index + 1} sets body text at ${minBodyPx}px (floor is 18px)`,
        measured: { minBodyPx, floorPx: 18 },
      });
    }

    if (minContrast !== null && minContrast < 4.5) {
      findings.push({
        scope: slide.id,
        kind: 'low-contrast-text',
        level: 'attention',
        detail: `slide ${index + 1} has a text/background contrast of ${round(minContrast)}:1 (AA body needs 4.5:1)`,
        measured: { contrast: round(minContrast), floor: 4.5 },
      });
    }

    for (const el of visible) {
      const right = el.x + el.w;
      const bottom = el.y + el.h;
      if (el.x < 0 || el.y < 0 || right > SLIDE_WIDTH || bottom > SLIDE_HEIGHT) {
        findings.push({
          scope: slide.id,
          kind: 'element-outside-slide',
          level: 'attention',
          detail: `slide ${index + 1} element ${el.id} extends outside the 1280×720 slide (x ${el.x}, y ${el.y}, ${el.w}×${el.h})`,
          measured: { x: el.x, y: el.y, right, bottom, width: el.w, height: el.h },
        });
      }
      const capacity = textCapacity(el);
      const chars = plain(el.text).replace(/\s+/g, ' ').length;
      if (capacity !== null && chars > capacity * 1.6) {
        findings.push({
          scope: slide.id,
          kind: 'text-overflow-risk',
          level: 'attention',
          detail: `slide ${index + 1} element ${el.id} holds ~${chars} characters in a box that fits ~${capacity}`,
          measured: { characters: chars, capacity },
        });
      }
    }

    if (visible.length >= 2 && occ < 0.08) {
      findings.push({
        scope: slide.id,
        kind: 'sparse-slide',
        level: 'attention',
        detail: `slide ${index + 1} covers ${Math.round(occ * 100)}% of the usable area — reads as unfinished`,
        measured: { occupancy: round(occ), floor: 0.08 },
      });
    } else if (visible.length >= 5 && occ > 0.93) {
      findings.push({
        scope: slide.id,
        kind: 'crowded-slide',
        level: 'attention',
        detail: `slide ${index + 1} covers ${Math.round(occ * 100)}% of the usable area with no breathing room`,
        measured: { occupancy: round(occ), ceiling: 0.93 },
      });
    }

    if (characters >= 80 && !hasHeading) {
      findings.push({
        scope: slide.id,
        kind: 'no-heading',
        level: 'attention',
        detail: `slide ${index + 1} carries ${characters} characters with no heading-level element`,
        measured: { characters },
      });
    }

    if (gridAlignment < 0.7) {
      findings.push({
        scope: slide.id,
        kind: 'alignment-drift',
        level: 'attention',
        detail: `slide ${index + 1} has ${Math.round(gridAlignment * 100)}% of its edges on the 8px grid`,
        measured: { gridAlignment: round(gridAlignment), floor: 0.7 },
      });
    }

    if (evidence) {
      if (evidence.assets.failed.length > 0) {
        findings.push({
          scope: slide.id,
          kind: 'missing-asset',
          level: 'attention',
          detail: `slide ${index + 1} has ${evidence.assets.failed.length} image(s) that failed to load`,
          measured: { failed: evidence.assets.failed.length },
        });
      }
      if (evidence.assets.pending.length > 0) {
        findings.push({
          scope: slide.id,
          kind: 'asset-still-loading',
          level: 'observation',
          detail: `slide ${index + 1} still had ${evidence.assets.pending.length} asset(s) loading when inspected`,
          measured: { pending: evidence.assets.pending.length },
        });
      }
    }
  });

  // ── deck-level structural observations ──
  let longestRepeatRun = 0;
  let run = 0;
  for (let i = 0; i < signatures.length; i += 1) {
    if (i > 0 && signatures[i] === signatures[i - 1]) run += 1;
    else run = 1;
    if (run > longestRepeatRun) longestRepeatRun = run;
    if (run >= 3) {
      findings.push({
        scope: 'deck',
        kind: 'repeated-layout',
        level: 'attention',
        detail: `${run} consecutive slides share the same structural signature (slide ${i - run + 2}–${i + 1})`,
        measured: { run, signature: signatures[i] },
      });
    }
  }

  if (deckFonts.size > 3) {
    findings.push({
      scope: 'deck',
      kind: 'type-drift',
      level: 'attention',
      detail: `deck uses ${deckFonts.size} font families (design limit is 3)`,
      measured: { families: deckFonts.size, limit: 3 },
    });
  }

  const meanOccupancy = slides.length > 0
    ? slides.reduce((sum, s) => sum + s.occupancy, 0) / slides.length
    : 0;
  const slidesWithMedia = slides.filter((s) => s.mediaBlocks > 0).length;
  if (slides.length > 0 && slidesWithMedia === 0) {
    findings.push({
      scope: 'deck',
      kind: 'no-media-in-deck',
      level: 'observation',
      detail: `no slide in this deck contains an image or media element (${slides.length} slides)`,
      measured: { slides: slides.length },
    });
  }

  const notAssessable: NotAssessable[] = [
    {
      aspect: 'narrative-coherence',
      reason: 'Requires reading and judging the argument between slides; this module only measures structure.',
    },
    {
      aspect: 'slide-purpose',
      reason: 'Whether a slide has a clear purpose is semantic; element counts cannot establish it.',
    },
    {
      aspect: 'aesthetic-quality',
      reason: 'No vision model is configured in this environment, so no image-based aesthetic verdict exists.',
    },
    {
      aspect: 'image-relevance',
      reason: 'Relevance of an image to its slide is a semantic match between pixels and content.',
    },
    {
      aspect: 'chart-clarity',
      reason: 'Whether a chart communicates requires reading its labels, scale and data — not DOM geometry.',
    },
    {
      aspect: 'diagram-clarity',
      reason: 'Whether a diagram explains its idea requires interpreting the diagram itself.',
    },
  ];

  return {
    deck: {
      slideCount: slides.length,
      meanOccupancy: round(meanOccupancy),
      distinctSignatures: new Set(signatures).size,
      longestRepeatRun,
      distinctFontFamilies: [...deckFonts].sort(),
      distinctColors: [...deckColors].sort(),
      totalCharacters: slides.reduce((sum, s) => sum + s.characters, 0),
      slidesWithMedia,
      slidesWithData: slides.filter((s) => s.dataBlocks > 0).length,
    },
    slides,
    findings,
    notAssessable,
    aestheticScore: null,
    visualVerdict: 'not-assessed',
  };
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}