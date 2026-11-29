/**
 * Canonical v3 element, theme, and layout operations for mobile Presentation Studio.
 *
 * Strictly mirrors `src/lib/presentations/schema.ts`, `validator.ts`, `registry.ts`,
 * and `themes.ts` so every mutation produced on Android passes server validation and
 * opens identically in Web/Desktop Presentation Studio.
 */

import type {
  ComponentKind,
  DeckDocument,
  DeckTheme,
  ElementAppearance,
  ElementGroup,
  ImageCrop,
  PresentationElement,
  Slide,
  TextAlignment,
  TextContent,
  TextParagraph,
  TextRun,
} from './deck-api';
import { addSlide, slidesOf } from './deck';

export const SLIDE_WIDTH = 1280;
export const SLIDE_HEIGHT = 720;

function cloneJson<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

let elementIdCounter = 0;

export function newElementId(prefix = 'el'): string {
  elementIdCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${elementIdCounter.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

// ─── Element Registry Specs ───────────────────────────────────────────────────

export interface ElementSpec {
  kind: ComponentKind;
  label: string;
  category: 'text' | 'shape' | 'media' | 'data' | 'chrome';
  minWidth: number;
  minHeight: number;
  fixedAspect?: boolean;
  defaultSize: { w: number; h: number };
  createProps: (palette: { text: string; muted: string; accent: string; surface: string }) => Partial<PresentationElement>;
}

function makeTextContent(
  content: string,
  opts: {
    fontSize: number;
    weight?: 'normal' | 'bold';
    color?: string;
    fontFamily?: string;
    alignment?: TextAlignment;
  },
): TextContent {
  return {
    paragraphs: [
      {
        id: '',
        runs: [
          {
            text: content,
            fontSize: opts.fontSize,
            weight: opts.weight ?? 'normal',
            italic: false,
            underline: false,
            color: opts.color ?? '#111111',
            ...(opts.fontFamily ? { fontFamily: opts.fontFamily } : {}),
          },
        ],
      },
    ],
    alignment: opts.alignment ?? 'start',
    lineHeight: 1.2,
    letterSpacing: 0,
    overflow: 'visible',
    autoFit: false,
  };
}

export const ELEMENT_SPECS: Record<string, ElementSpec> = {
  heading: {
    kind: 'heading',
    label: 'Heading',
    category: 'text',
    minWidth: 80,
    minHeight: 32,
    defaultSize: { w: 640, h: 96 },
    createProps: (p) => ({
      text: makeTextContent('Heading', { fontSize: 64, weight: 'bold', color: p.text }),
    }),
  },
  subheading: {
    kind: 'subheading',
    label: 'Subheading',
    category: 'text',
    minWidth: 80,
    minHeight: 28,
    defaultSize: { w: 560, h: 56 },
    createProps: (p) => ({
      text: makeTextContent('Subheading', { fontSize: 32, weight: 'normal', color: p.muted }),
    }),
  },
  paragraph: {
    kind: 'paragraph',
    label: 'Body text',
    category: 'text',
    minWidth: 120,
    minHeight: 40,
    defaultSize: { w: 560, h: 120 },
    createProps: (p) => ({
      text: makeTextContent('Body text', { fontSize: 20, weight: 'normal', color: p.text }),
    }),
  },
  caption: {
    kind: 'caption',
    label: 'Caption',
    category: 'text',
    minWidth: 60,
    minHeight: 20,
    defaultSize: { w: 320, h: 36 },
    createProps: (p) => ({
      text: makeTextContent('Caption text', { fontSize: 16, weight: 'normal', color: p.muted }),
    }),
  },
  quote: {
    kind: 'quote',
    label: 'Quote',
    category: 'text',
    minWidth: 160,
    minHeight: 60,
    defaultSize: { w: 680, h: 150 },
    createProps: (p) => ({
      text: makeTextContent('“A meaningful quote goes here.”', { fontSize: 32, weight: 'bold', color: p.text }),
    }),
  },
  label: {
    kind: 'label',
    label: 'Label',
    category: 'text',
    minWidth: 40,
    minHeight: 20,
    defaultSize: { w: 220, h: 34 },
    createProps: (p) => ({
      text: makeTextContent('KEY POINT', { fontSize: 16, weight: 'bold', color: p.accent }),
    }),
  },
  list: {
    kind: 'list',
    label: 'Bulleted list',
    category: 'text',
    minWidth: 120,
    minHeight: 60,
    defaultSize: { w: 540, h: 180 },
    createProps: (p) => ({
      text: {
        paragraphs: [
          { id: '', runs: [{ text: 'First point', fontSize: 22, weight: 'normal', italic: false, underline: false, color: p.text }] },
          { id: '', runs: [{ text: 'Second point', fontSize: 22, weight: 'normal', italic: false, underline: false, color: p.text }] },
          { id: '', runs: [{ text: 'Third point', fontSize: 22, weight: 'normal', italic: false, underline: false, color: p.text }] },
        ],
        alignment: 'start',
        lineHeight: 1.35,
        letterSpacing: 0,
        overflow: 'visible',
        autoFit: false,
      },
    }),
  },
  'numbered-list': {
    kind: 'numbered-list',
    label: 'Numbered list',
    category: 'text',
    minWidth: 120,
    minHeight: 60,
    defaultSize: { w: 540, h: 180 },
    createProps: (p) => ({
      text: {
        paragraphs: [
          { id: '', runs: [{ text: 'Step one', fontSize: 22, weight: 'normal', italic: false, underline: false, color: p.text }] },
          { id: '', runs: [{ text: 'Step two', fontSize: 22, weight: 'normal', italic: false, underline: false, color: p.text }] },
          { id: '', runs: [{ text: 'Step three', fontSize: 22, weight: 'normal', italic: false, underline: false, color: p.text }] },
        ],
        alignment: 'start',
        lineHeight: 1.35,
        letterSpacing: 0,
        overflow: 'visible',
        autoFit: false,
      },
    }),
  },
  rect: {
    kind: 'rect',
    label: 'Rectangle',
    category: 'shape',
    minWidth: 8,
    minHeight: 8,
    defaultSize: { w: 260, h: 160 },
    createProps: (p) => ({
      appearance: { fill: p.accent, strokeWidth: 0, radius: 0, opacity: 1 },
    }),
  },
  'rounded-rect': {
    kind: 'rounded-rect',
    label: 'Rounded card',
    category: 'shape',
    minWidth: 8,
    minHeight: 8,
    defaultSize: { w: 280, h: 170 },
    createProps: (p) => ({
      appearance: { fill: p.surface, stroke: p.accent, strokeWidth: 2, radius: 16, opacity: 1 },
    }),
  },
  circle: {
    kind: 'circle',
    label: 'Circle',
    category: 'shape',
    minWidth: 8,
    minHeight: 8,
    fixedAspect: true,
    defaultSize: { w: 180, h: 180 },
    createProps: (p) => ({
      appearance: { fill: p.accent, strokeWidth: 0, opacity: 1 },
    }),
  },
  ellipse: {
    kind: 'ellipse',
    label: 'Ellipse',
    category: 'shape',
    minWidth: 8,
    minHeight: 8,
    defaultSize: { w: 240, h: 150 },
    createProps: (p) => ({
      appearance: { fill: p.accent, strokeWidth: 0, opacity: 1 },
    }),
  },
  line: {
    kind: 'line',
    label: 'Line',
    category: 'shape',
    minWidth: 8,
    minHeight: 2,
    defaultSize: { w: 280, h: 4 },
    createProps: (p) => ({
      appearance: { stroke: p.accent, strokeWidth: 3, opacity: 1 },
    }),
  },
  arrow: {
    kind: 'arrow',
    label: 'Arrow',
    category: 'shape',
    minWidth: 16,
    minHeight: 8,
    defaultSize: { w: 220, h: 28 },
    createProps: (p) => ({
      appearance: { stroke: p.accent, strokeWidth: 3, opacity: 1 },
    }),
  },
  polygon: {
    kind: 'polygon',
    label: 'Polygon',
    category: 'shape',
    minWidth: 16,
    minHeight: 16,
    defaultSize: { w: 180, h: 160 },
    createProps: (p) => ({
      appearance: { fill: p.accent, stroke: p.text, strokeWidth: 2, opacity: 1, sides: 6 },
    }),
  },
  divider: {
    kind: 'divider',
    label: 'Divider',
    category: 'shape',
    minWidth: 24,
    minHeight: 2,
    defaultSize: { w: 420, h: 4 },
    createProps: (p) => ({
      appearance: { stroke: p.muted, strokeWidth: 2, opacity: 1 },
    }),
  },
  image: {
    kind: 'image',
    label: 'Image',
    category: 'media',
    minWidth: 16,
    minHeight: 16,
    defaultSize: { w: 480, h: 320 },
    createProps: () => ({
      fit: 'fill',
      focalX: 0.5,
      focalY: 0.5,
      appearance: { radius: 8, opacity: 1 },
    }),
  },
  'image-slot': {
    kind: 'image-slot',
    label: 'Image frame',
    category: 'media',
    minWidth: 16,
    minHeight: 16,
    defaultSize: { w: 480, h: 270 },
    createProps: () => ({
      imageSlot: {
        subject: 'Add an image',
        aspect: '16:9',
        status: 'missing',
        fit: 'fill',
        focalX: 0.5,
        focalY: 0.5,
      },
      appearance: { radius: 12, opacity: 1 },
    }),
  },
  'media-frame': {
    kind: 'media-frame',
    label: 'Media frame',
    category: 'media',
    minWidth: 16,
    minHeight: 16,
    defaultSize: { w: 480, h: 320 },
    createProps: (p) => ({
      appearance: { fill: p.surface, stroke: p.accent, strokeWidth: 2, radius: 12, opacity: 1 },
    }),
  },
  callout: {
    kind: 'callout',
    label: 'Callout',
    category: 'chrome',
    minWidth: 120,
    minHeight: 48,
    defaultSize: { w: 420, h: 130 },
    createProps: (p) => ({
      text: makeTextContent('Important note or key insight.', { fontSize: 22, weight: 'bold', color: p.text }),
      appearance: { fill: p.surface, stroke: p.accent, strokeWidth: 3, radius: 12, opacity: 1 },
    }),
  },
  'stat-card': {
    kind: 'stat-card',
    label: 'Stat card',
    category: 'data',
    minWidth: 120,
    minHeight: 80,
    defaultSize: { w: 300, h: 170 },
    createProps: (p) => ({
      text: makeTextContent('42%\nGrowth', { fontSize: 40, weight: 'bold', color: p.text, alignment: 'center' }),
      appearance: { fill: p.surface, stroke: p.accent, strokeWidth: 1, radius: 16, opacity: 1 },
    }),
  },
  metric: {
    kind: 'metric',
    label: 'Metric',
    category: 'data',
    minWidth: 80,
    minHeight: 48,
    defaultSize: { w: 220, h: 100 },
    createProps: (p) => ({
      text: makeTextContent('1,024', { fontSize: 48, weight: 'bold', color: p.accent }),
    }),
  },
};

export function specForKind(kind: string): ElementSpec {
  return (
    ELEMENT_SPECS[kind] ?? {
      kind: 'paragraph',
      label: kind,
      category: 'text',
      minWidth: 16,
      minHeight: 16,
      defaultSize: { w: 240, h: 80 },
      createProps: () => ({}),
    }
  );
}

// ─── Official R1 Themes (mirrors src/lib/presentations/themes.ts) ────────────

export interface MobileThemeDef {
  name: string;
  variant: 'hero' | 'editorial' | 'minimal' | 'two-column' | 'data' | 'quote' | 'divider';
  tokens: { bg: string; surface: string; text: string; muted: string; accent: string; line: string };
  fontPair: { display: string; body: string };
}

const SERIF = 'Charter, Georgia, serif';
const SANS = 'Inter, system-ui, sans-serif';

export const R1_MOBILE_THEMES: MobileThemeDef[] = [
  {
    name: 'R1 Editorial',
    variant: 'editorial',
    tokens: { bg: '#FAF7F1', surface: '#FFFFFF', text: '#1C1917', muted: '#57534E', accent: '#047857', line: '#E7E0D3' },
    fontPair: { display: SERIF, body: SANS },
  },
  {
    name: 'R1 Ink',
    variant: 'hero',
    tokens: { bg: '#1C1917', surface: '#292524', text: '#FAF7F1', muted: '#A8A29E', accent: '#10B981', line: '#44403C' },
    fontPair: { display: SERIF, body: SANS },
  },
  {
    name: 'R1 Minimal',
    variant: 'minimal',
    tokens: { bg: '#FFFFFF', surface: '#F8FAFC', text: '#0F172A', muted: '#64748B', accent: '#1D4ED8', line: '#E2E8F0' },
    fontPair: { display: SANS, body: SANS },
  },
  {
    name: 'R1 Data',
    variant: 'data',
    tokens: { bg: '#F1F5F9', surface: '#FFFFFF', text: '#0F172A', muted: '#475569', accent: '#0E7490', line: '#CBD5E1' },
    fontPair: { display: SANS, body: SANS },
  },
  {
    name: 'R1 Midnight Executive',
    variant: 'hero',
    tokens: { bg: '#0B1120', surface: '#151F32', text: '#F8FAFC', muted: '#94A3B8', accent: '#38BDF8', line: '#1E293B' },
    fontPair: { display: SANS, body: SANS },
  },
  {
    name: 'R1 Swiss Neon',
    variant: 'data',
    tokens: { bg: '#090D16', surface: '#131B2E', text: '#F1F5F9', muted: '#94A3B8', accent: '#10B981', line: '#1E293B' },
    fontPair: { display: SANS, body: SANS },
  },
  {
    name: 'R1 Obsidian Keynote',
    variant: 'hero',
    tokens: { bg: '#0F0F12', surface: '#18181D', text: '#FAFAFA', muted: '#A1A1AA', accent: '#6366F1', line: '#27272A' },
    fontPair: { display: SERIF, body: SANS },
  },
  {
    name: 'R1 Parchment',
    variant: 'editorial',
    tokens: { bg: '#F5F2EB', surface: '#FFFFFF', text: '#1C1917', muted: '#57534E', accent: '#B45309', line: '#E5E0D5' },
    fontPair: { display: SERIF, body: SANS },
  },
];

export function paletteForDeck(theme?: DeckTheme | null): MobileThemeDef['tokens'] {
  const matched =
    (typeof theme?.name === 'string' && R1_MOBILE_THEMES.find((t) => t.name === theme.name)) ||
    R1_MOBILE_THEMES[0];
  return {
    bg: theme?.tokens?.bg || matched.tokens.bg,
    surface: theme?.tokens?.surface || matched.tokens.surface,
    text: theme?.tokens?.text || matched.tokens.text,
    muted: theme?.tokens?.muted || matched.tokens.muted,
    accent: theme?.tokens?.accent || matched.tokens.accent,
    line: theme?.tokens?.line || matched.tokens.line,
  };
}

const THEME_TEXT_KINDS = new Set([
  'heading', 'subheading', 'paragraph', 'caption', 'quote', 'label',
  'list', 'numbered-list', 'slide-title', 'header', 'footer',
  'page-number', 'citation', 'metric',
]);
const THEME_MUTED_KINDS = new Set(['caption', 'header', 'footer', 'page-number', 'citation', 'label']);
const THEME_DISPLAY_KINDS = new Set(['heading', 'slide-title', 'quote', 'metric', 'subheading']);

export function applyDeckTheme(doc: DeckDocument, def: MobileThemeDef): DeckDocument {
  const next = cloneJson(doc);
  next.theme = {
    name: def.name,
    variant: def.variant,
    tokens: { ...def.tokens },
    fontPair: { ...def.fontPair },
  };
  for (const slide of slidesOf(next)) {
    const hasSource = Boolean(slide.source && (slide.source.html?.trim() || slide.source.js?.trim()));
    if (!hasSource) {
      const existingBg =
        slide.background && typeof slide.background === 'object' && !Array.isArray(slide.background)
          ? slide.background
          : {};
      slide.background = { ...existingBg, fill: def.tokens.bg };
    }
    for (const el of elementsOf(slide)) {
      if (el.metadata?.styleTouched === true) continue;
      if (el.text && THEME_TEXT_KINDS.has(el.kind)) {
        const color = THEME_MUTED_KINDS.has(el.kind) ? def.tokens.muted : def.tokens.text;
        const family = THEME_DISPLAY_KINDS.has(el.kind) ? def.fontPair.display : def.fontPair.body;
        for (const p of el.text.paragraphs ?? []) {
          for (const r of p.runs ?? []) {
            r.color = color;
            r.fontFamily = family;
          }
        }
      }
      if (el.kind === 'rect' || el.kind === 'rounded-rect' || el.kind === 'media-frame') {
        el.appearance = { ...(el.appearance ?? {}), fill: def.tokens.surface };
      }
      if (el.kind === 'label' || el.kind === 'callout') {
        el.appearance = { ...(el.appearance ?? {}), stroke: def.tokens.accent };
      }
      if (el.kind === 'line' || el.kind === 'arrow' || el.kind === 'divider' || el.kind === 'diagram-connector') {
        el.appearance = { ...(el.appearance ?? {}), stroke: def.tokens.muted };
      }
    }
  }
  return next;
}

// ─── Element Inspection Helpers ───────────────────────────────────────────────

export function elementsOf(slide: Slide | null | undefined): PresentationElement[] {
  return Array.isArray(slide?.elements) ? slide.elements : [];
}

export function sortedElementsOf(slide: Slide | null | undefined): PresentationElement[] {
  return elementsOf(slide)
    .slice()
    .sort((a, b) => Number(a.layerIndex ?? 0) - Number(b.layerIndex ?? 0));
}

export function findElement(slide: Slide | null | undefined, elementId: string): PresentationElement | null {
  return elementsOf(slide).find((el) => el.id === elementId) ?? null;
}

export function renumberElements(elements: PresentationElement[]): PresentationElement[] {
  const ordered = elements
    .slice()
    .sort((a, b) => Number(a.layerIndex ?? 0) - Number(b.layerIndex ?? 0));
  return ordered.map((el, index) => ({ ...el, layerIndex: index }));
}

export type ElementCategory = 'text' | 'image' | 'shape' | 'data' | 'code';

export function classifyElement(el: PresentationElement | null | undefined): ElementCategory {
  if (!el) return 'shape';
  if (el.kind === 'image' || el.kind === 'image-slot') return 'image';
  if (el.kind === 'html') return 'code';
  if (
    el.kind === 'table' ||
    el.kind === 'bar-chart' ||
    el.kind === 'line-chart' ||
    el.kind === 'pie-chart' ||
    el.kind === 'donut-chart' ||
    el.kind === 'area-chart' ||
    el.kind === 'timeline' ||
    el.kind === 'flowchart'
  ) {
    return 'data';
  }
  if (
    el.text !== undefined ||
    el.kind === 'heading' ||
    el.kind === 'subheading' ||
    el.kind === 'paragraph' ||
    el.kind === 'caption' ||
    el.kind === 'quote' ||
    el.kind === 'label' ||
    el.kind === 'list' ||
    el.kind === 'numbered-list' ||
    el.kind === 'slide-title' ||
    el.kind === 'header' ||
    el.kind === 'footer' ||
    el.kind === 'page-number' ||
    el.kind === 'citation' ||
    el.kind === 'callout' ||
    el.kind === 'stat-card' ||
    el.kind === 'metric'
  ) {
    return 'text';
  }
  return 'shape';
}

export function getElementPlainText(el: PresentationElement | null | undefined): string {
  if (!el?.text || !Array.isArray(el.text.paragraphs)) return '';
  return el.text.paragraphs
    .map((p) => (Array.isArray(p.runs) ? p.runs.map((r) => r?.text ?? '').join('') : ''))
    .join('\n');
}

export function getElementLabel(el: PresentationElement): string {
  const txt = getElementPlainText(el).trim().replace(/\s+/g, ' ');
  if (txt) return txt.length > 28 ? `${txt.slice(0, 27)}…` : txt;
  if (el.kind === 'image-slot' && el.imageSlot?.subject) return el.imageSlot.subject;
  return specForKind(el.kind).label;
}

export interface ResolvedTextStyle {
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string;
  alignment: TextAlignment;
  lineHeight: number;
  letterSpacing: number;
}

export function getElementTextStyle(el: PresentationElement | null | undefined): ResolvedTextStyle {
  const firstPara = el?.text?.paragraphs?.[0];
  const firstRun: Partial<TextRun> = firstPara?.runs?.[0] ?? {};
  const legacyAlign = firstPara?.align;
  const alignment: TextAlignment =
    el?.text?.alignment ??
    (legacyAlign === 'left'
      ? 'start'
      : legacyAlign === 'right'
        ? 'end'
        : legacyAlign === 'center' || legacyAlign === 'justify'
          ? legacyAlign
          : 'start');
  return {
    fontFamily: firstRun.fontFamily || SANS,
    fontSize: typeof firstRun.fontSize === 'number' && Number.isFinite(firstRun.fontSize) ? firstRun.fontSize : 24,
    bold: firstRun.weight === 'bold' || firstRun.bold === true,
    italic: Boolean(firstRun.italic),
    underline: Boolean(firstRun.underline),
    color: firstRun.color || '#111111',
    alignment,
    lineHeight: typeof el?.text?.lineHeight === 'number' ? el.text.lineHeight : 1.2,
    letterSpacing: typeof el?.text?.letterSpacing === 'number' ? el.text.letterSpacing : 0,
  };
}

// ─── Document Slide Helpers ───────────────────────────────────────────────────

function updateSlideElements(
  doc: DeckDocument,
  slideId: string,
  updater: (elements: PresentationElement[], slide: Slide) => {
    elements: PresentationElement[];
    groups?: ElementGroup[];
  },
): DeckDocument {
  const slides = slidesOf(doc);
  const idx = slides.findIndex((s) => s.id === slideId);
  if (idx < 0) return doc;
  const target = slides[idx];
  const currentEls = cloneJson(elementsOf(target));
  const result = updater(currentEls, cloneJson(target));
  const renumbered = renumberElements(result.elements);
  const idSet = new Set(renumbered.map((e) => e.id));
  const nextGroups = (result.groups ?? cloneJson(target.groups ?? []))
    .map((g) => ({
      ...g,
      children: g.children.filter((cid) => idSet.has(cid)),
    }))
    .filter((g) => g.children.length >= 2);
  const groupedIds = new Set(nextGroups.flatMap((g) => g.children));
  for (const el of renumbered) {
    if (el.groupId && !groupedIds.has(el.id)) delete el.groupId;
  }

  const nextSlides = slides.slice();
  nextSlides[idx] = {
    ...target,
    elements: renumbered,
    groups: nextGroups,
  };
  return { ...doc, slides: nextSlides };
}

function clampSlideCoordX(x: number): number {
  return Math.max(-SLIDE_WIDTH + 20, Math.min(SLIDE_WIDTH * 2 - 20, Math.round(x)));
}

function clampSlideCoordY(y: number): number {
  return Math.max(-SLIDE_HEIGHT + 20, Math.min(SLIDE_HEIGHT * 2 - 20, Math.round(y)));
}

function clampRotation(deg: number): number {
  let n = deg;
  while (n > 180) n -= 360;
  while (n < -180) n += 360;
  return Math.round(n * 10) / 10;
}

// ─── Element Mutators ─────────────────────────────────────────────────────────

export function addElementToSlide(
  doc: DeckDocument,
  slideId: string,
  kind: ComponentKind,
  overrides: Partial<PresentationElement> = {},
): { document: DeckDocument; elementId: string } {
  const slides = slidesOf(doc);
  const slide = slides.find((s) => s.id === slideId);
  if (!slide) return { document: doc, elementId: '' };

  const spec = specForKind(kind);
  const palette = paletteForDeck(doc.theme);
  const defaults = spec.createProps(palette);
  const id = newElementId('el');
  const existing = elementsOf(slide);
  const stagger = (existing.length % 5) * 18;
  const w = Math.max(spec.minWidth, Math.round(overrides.w ?? spec.defaultSize.w));
  const h = spec.fixedAspect ? w : Math.max(spec.minHeight, Math.round(overrides.h ?? spec.defaultSize.h));
  const x = clampSlideCoordX(overrides.x ?? Math.round((SLIDE_WIDTH - w) / 2) + stagger);
  const y = clampSlideCoordY(overrides.y ?? Math.round((SLIDE_HEIGHT - h) / 2) + stagger);
  const maxLayer = existing.reduce((m, e) => Math.max(m, Number(e.layerIndex ?? 0)), -1);

  const element: PresentationElement = {
    id,
    kind,
    x,
    y,
    w,
    h,
    rotation: 0,
    layerIndex: maxLayer + 1,
    locked: false,
    hidden: false,
    ...defaults,
    ...overrides,
    ...(overrides.appearance || defaults.appearance
      ? {
          appearance: {
            ...(defaults.appearance ?? {}),
            ...(overrides.appearance ?? {}),
          },
        }
      : {}),
  };

  if (element.kind === 'circle' || element.kind === 'ellipse') {
    if (element.appearance) delete element.appearance.radius;
  }

  const nextDoc = updateSlideElements(doc, slideId, (els) => ({
    elements: [...els, element],
  }));
  return { document: nextDoc, elementId: id };
}

export function updateElementGeometry(
  doc: DeckDocument,
  slideId: string,
  elementId: string,
  patch: Partial<Pick<PresentationElement, 'x' | 'y' | 'w' | 'h' | 'rotation'>>,
): DeckDocument {
  return updateSlideElements(doc, slideId, (els) => ({
    elements: els.map((el) => {
      if (el.id !== elementId || el.locked) return el;
      const spec = specForKind(el.kind);
      let w = patch.w !== undefined ? Math.max(spec.minWidth, Math.round(patch.w)) : el.w;
      let h = patch.h !== undefined ? Math.max(spec.minHeight, Math.round(patch.h)) : el.h;
      if (spec.fixedAspect) {
        const size = Math.max(spec.minWidth, Math.max(w, h));
        w = size;
        h = size;
      }
      return {
        ...el,
        x: patch.x !== undefined ? clampSlideCoordX(patch.x) : el.x,
        y: patch.y !== undefined ? clampSlideCoordY(patch.y) : el.y,
        w,
        h,
        rotation: patch.rotation !== undefined ? clampRotation(patch.rotation) : el.rotation ?? 0,
      };
    }),
  }));
}

export function moveElementsByDelta(
  doc: DeckDocument,
  slideId: string,
  elementIds: string[],
  dx: number,
  dy: number,
): DeckDocument {
  if (elementIds.length === 0) return doc;
  const targets = new Set(elementIds);
  return updateSlideElements(doc, slideId, (els) => ({
    elements: els.map((el) => {
      if (!targets.has(el.id) || el.locked) return el;
      return {
        ...el,
        x: clampSlideCoordX(el.x + dx),
        y: clampSlideCoordY(el.y + dy),
      };
    }),
  }));
}

export function updateElementText(
  doc: DeckDocument,
  slideId: string,
  elementId: string,
  plainText: string,
): DeckDocument {
  return updateSlideElements(doc, slideId, (els) => ({
    elements: els.map((el) => {
      if (el.id !== elementId || el.locked) return el;
      const style = getElementTextStyle(el);
      const lines = plainText.split('\n');
      const paragraphs: TextParagraph[] = (lines.length ? lines : ['']).map((line) => ({
        id: '',
        runs: [
          {
            text: line,
            fontFamily: style.fontFamily,
            fontSize: style.fontSize,
            weight: style.bold ? 'bold' : 'normal',
            italic: style.italic,
            underline: style.underline,
            color: style.color,
          },
        ],
      }));
      return {
        ...el,
        text: {
          paragraphs,
          alignment: style.alignment,
          lineHeight: style.lineHeight,
          letterSpacing: style.letterSpacing,
          overflow: el.text?.overflow ?? 'visible',
          autoFit: Boolean(el.text?.autoFit),
        },
      };
    }),
  }));
}

export interface TextStylePatch {
  fontFamily?: string;
  fontSize?: number;
  weight?: 'normal' | 'bold';
  italic?: boolean;
  underline?: boolean;
  color?: string;
  alignment?: TextAlignment;
  lineHeight?: number;
  letterSpacing?: number;
}

export function updateElementTextStyle(
  doc: DeckDocument,
  slideId: string,
  elementId: string,
  patch: TextStylePatch,
): DeckDocument {
  return updateSlideElements(doc, slideId, (els) => ({
    elements: els.map((el) => {
      if (el.id !== elementId || el.locked) return el;
      const base = getElementTextStyle(el);
      const existingParagraphs = el.text?.paragraphs?.length
        ? el.text.paragraphs
        : [{ id: '', runs: [{ text: '' }] }];

      const paragraphs: TextParagraph[] = existingParagraphs.map((p) => {
        const runs = p.runs?.length ? p.runs : [{ text: '' }];
        return {
          id: p.id ?? '',
          ...(p.spaceAfter !== undefined ? { spaceAfter: p.spaceAfter } : {}),
          runs: runs.map((r) => {
            const nextRun: TextRun = {
              text: r.text ?? '',
              fontFamily: patch.fontFamily ?? r.fontFamily ?? base.fontFamily,
              fontSize:
                patch.fontSize !== undefined
                  ? Math.max(8, Math.min(240, Math.round(patch.fontSize)))
                  : r.fontSize ?? base.fontSize,
              weight: patch.weight ?? (r.weight ?? (r.bold ? 'bold' : 'normal')),
              italic: patch.italic ?? Boolean(r.italic),
              underline: patch.underline ?? Boolean(r.underline),
              color: patch.color ?? r.color ?? base.color,
            };
            return nextRun;
          }),
        };
      });

      return {
        ...el,
        text: {
          paragraphs,
          alignment: patch.alignment ?? base.alignment,
          lineHeight:
            patch.lineHeight !== undefined
              ? Math.max(0.8, Math.min(2.5, Math.round(patch.lineHeight * 100) / 100))
              : base.lineHeight,
          letterSpacing:
            patch.letterSpacing !== undefined
              ? Math.max(-5, Math.min(20, Math.round(patch.letterSpacing * 10) / 10))
              : base.letterSpacing,
          overflow: el.text?.overflow ?? 'visible',
          autoFit: Boolean(el.text?.autoFit),
        },
        metadata: { ...(el.metadata ?? {}), styleTouched: true },
      };
    }),
  }));
}

export function updateElementAppearance(
  doc: DeckDocument,
  slideId: string,
  elementId: string,
  patch: Partial<ElementAppearance>,
): DeckDocument {
  return updateSlideElements(doc, slideId, (els) => ({
    elements: els.map((el) => {
      if (el.id !== elementId || el.locked) return el;
      const merged: ElementAppearance = {
        ...(el.appearance ?? {}),
        ...patch,
      };
      if (merged.opacity !== undefined) {
        merged.opacity = Math.max(0, Math.min(1, Math.round(merged.opacity * 100) / 100));
      }
      if (merged.strokeWidth !== undefined) {
        merged.strokeWidth = Math.max(0, Math.min(40, Math.round(merged.strokeWidth)));
      }
      if (merged.sides !== undefined) {
        merged.sides = Math.max(3, Math.min(12, Math.round(merged.sides)));
      }
      if (el.kind === 'circle' || el.kind === 'ellipse') {
        delete merged.radius;
      } else if (merged.radius !== undefined) {
        merged.radius = Math.max(0, Math.min(400, Math.round(merged.radius)));
      }
      return {
        ...el,
        appearance: merged,
        metadata: { ...(el.metadata ?? {}), styleTouched: true },
      };
    }),
  }));
}

export interface ImageUpdatePatch {
  imageUrl?: string;
  fit?: 'fit' | 'fill';
  focalX?: number;
  focalY?: number;
  crop?: ImageCrop;
  clearCrop?: boolean;
  flipX?: boolean;
  flipY?: boolean;
}

export function updateElementImage(
  doc: DeckDocument,
  slideId: string,
  elementId: string,
  patch: ImageUpdatePatch,
): DeckDocument {
  return updateSlideElements(doc, slideId, (els) => ({
    elements: els.map((el) => {
      if (el.id !== elementId || el.locked) return el;
      const next: PresentationElement = { ...el };
      if (patch.imageUrl !== undefined) {
        next.imageUrl = patch.imageUrl;
        if (next.imageSlot) {
          next.imageSlot = {
            ...next.imageSlot,
            imageUrl: patch.imageUrl,
            status: 'filled',
          };
        }
      }
      if (patch.fit !== undefined) {
        next.fit = patch.fit;
        if (next.imageSlot) next.imageSlot = { ...next.imageSlot, fit: patch.fit };
      }
      if (patch.focalX !== undefined) {
        const fx = Math.max(0, Math.min(1, patch.focalX));
        next.focalX = fx;
        if (next.imageSlot) next.imageSlot = { ...next.imageSlot, focalX: fx };
      }
      if (patch.focalY !== undefined) {
        const fy = Math.max(0, Math.min(1, patch.focalY));
        next.focalY = fy;
        if (next.imageSlot) next.imageSlot = { ...next.imageSlot, focalY: fy };
      }
      if (patch.clearCrop) {
        delete next.crop;
        if (next.imageSlot) {
          const { crop: _c, ...restSlot } = next.imageSlot;
          void _c;
          next.imageSlot = restSlot;
        }
      } else if (patch.crop) {
        const x = Math.max(0, Math.min(0.9, patch.crop.x));
        const y = Math.max(0, Math.min(0.9, patch.crop.y));
        const w = Math.max(0.1, Math.min(1 - x, patch.crop.w));
        const h = Math.max(0.1, Math.min(1 - y, patch.crop.h));
        const zoom = patch.crop.zoom !== undefined ? Math.max(1, Math.min(8, patch.crop.zoom)) : 1;
        next.crop = { x, y, w, h, zoom };
      }
      if (patch.flipX !== undefined || patch.flipY !== undefined) {
        next.metadata = {
          ...(next.metadata ?? {}),
          ...(patch.flipX !== undefined ? { flipX: patch.flipX } : {}),
          ...(patch.flipY !== undefined ? { flipY: patch.flipY } : {}),
        };
      }
      return next;
    }),
  }));
}

export function duplicateElements(
  doc: DeckDocument,
  slideId: string,
  elementIds: string[],
): { document: DeckDocument; elementIds: string[] } {
  const targets = new Set(elementIds);
  const createdIds: string[] = [];
  const nextDoc = updateSlideElements(doc, slideId, (els) => {
    const clones: PresentationElement[] = [];
    let layerCursor = els.reduce((m, e) => Math.max(m, Number(e.layerIndex ?? 0)), -1) + 1;
    for (const el of els) {
      if (!targets.has(el.id)) continue;
      const nid = newElementId('el');
      createdIds.push(nid);
      const copy = cloneJson(el);
      copy.id = nid;
      copy.x = clampSlideCoordX(copy.x + 28);
      copy.y = clampSlideCoordY(copy.y + 28);
      copy.layerIndex = layerCursor++;
      copy.locked = false;
      delete copy.groupId;
      clones.push(copy);
    }
    return { elements: [...els, ...clones] };
  });
  return { document: nextDoc, elementIds: createdIds };
}

export function deleteElements(
  doc: DeckDocument,
  slideId: string,
  elementIds: string[],
): DeckDocument {
  const targets = new Set(elementIds);
  return updateSlideElements(doc, slideId, (els) => ({
    elements: els.filter((el) => !targets.has(el.id) || el.locked),
  }));
}

export function toggleElementLock(
  doc: DeckDocument,
  slideId: string,
  elementId: string,
): DeckDocument {
  return updateSlideElements(doc, slideId, (els) => ({
    elements: els.map((el) => (el.id === elementId ? { ...el, locked: !el.locked } : el)),
  }));
}

export function toggleElementHidden(
  doc: DeckDocument,
  slideId: string,
  elementId: string,
): DeckDocument {
  return updateSlideElements(doc, slideId, (els) => ({
    elements: els.map((el) => (el.id === elementId ? { ...el, hidden: !el.hidden } : el)),
  }));
}

export function reorderElementLayer(
  doc: DeckDocument,
  slideId: string,
  elementId: string,
  target: 'front' | 'back' | 'forward' | 'backward' | number,
): DeckDocument {
  return updateSlideElements(doc, slideId, (els) => {
    const ordered = renumberElements(els);
    const from = ordered.findIndex((e) => e.id === elementId);
    if (from < 0 || ordered.length < 2) return { elements: ordered };
    let to = from;
    if (target === 'front') to = ordered.length - 1;
    else if (target === 'back') to = 0;
    else if (target === 'forward') to = Math.min(ordered.length - 1, from + 1);
    else if (target === 'backward') to = Math.max(0, from - 1);
    else to = Math.max(0, Math.min(ordered.length - 1, Math.round(target)));
    if (to === from) return { elements: ordered };
    const next = ordered.slice();
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    return { elements: next.map((e, i) => ({ ...e, layerIndex: i })) };
  });
}

export type AlignTarget = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

export function alignElementsOnSlide(
  doc: DeckDocument,
  slideId: string,
  elementIds: string[],
  op: AlignTarget,
): DeckDocument {
  if (elementIds.length === 0) return doc;
  const targets = new Set(elementIds);
  return updateSlideElements(doc, slideId, (els) => {
    const selected = els.filter((e) => targets.has(e.id) && !e.locked);
    if (selected.length === 0) return { elements: els };
    const refBox =
      selected.length === 1
        ? { minX: 0, minY: 0, maxX: SLIDE_WIDTH, maxY: SLIDE_HEIGHT }
        : {
            minX: Math.min(...selected.map((e) => e.x)),
            minY: Math.min(...selected.map((e) => e.y)),
            maxX: Math.max(...selected.map((e) => e.x + e.w)),
            maxY: Math.max(...selected.map((e) => e.y + e.h)),
          };
    const midX = (refBox.minX + refBox.maxX) / 2;
    const midY = (refBox.minY + refBox.maxY) / 2;

    return {
      elements: els.map((el) => {
        if (!targets.has(el.id) || el.locked) return el;
        let x = el.x;
        let y = el.y;
        if (op === 'left') x = refBox.minX;
        else if (op === 'center') x = midX - el.w / 2;
        else if (op === 'right') x = refBox.maxX - el.w;
        else if (op === 'top') y = refBox.minY;
        else if (op === 'middle') y = midY - el.h / 2;
        else if (op === 'bottom') y = refBox.maxY - el.h;
        return { ...el, x: clampSlideCoordX(x), y: clampSlideCoordY(y) };
      }),
    };
  });
}

export function distributeElementsOnSlide(
  doc: DeckDocument,
  slideId: string,
  elementIds: string[],
  axis: 'horizontal' | 'vertical',
): DeckDocument {
  if (elementIds.length < 3) return doc;
  const targets = new Set(elementIds);
  return updateSlideElements(doc, slideId, (els) => {
    const selected = els.filter((e) => targets.has(e.id) && !e.locked);
    if (selected.length < 3) return { elements: els };

    const updates = new Map<string, { x?: number; y?: number }>();
    if (axis === 'horizontal') {
      const sorted = selected.slice().sort((a, b) => a.x - b.x);
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      const span = last.x + last.w - first.x;
      const totalWidth = sorted.reduce((acc, e) => acc + e.w, 0);
      const gap = (span - totalWidth) / (sorted.length - 1);
      let cursor = first.x;
      for (const item of sorted) {
        updates.set(item.id, { x: clampSlideCoordX(cursor) });
        cursor += item.w + gap;
      }
    } else {
      const sorted = selected.slice().sort((a, b) => a.y - b.y);
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      const span = last.y + last.h - first.y;
      const totalHeight = sorted.reduce((acc, e) => acc + e.h, 0);
      const gap = (span - totalHeight) / (sorted.length - 1);
      let cursor = first.y;
      for (const item of sorted) {
        updates.set(item.id, { y: clampSlideCoordY(cursor) });
        cursor += item.h + gap;
      }
    }

    return {
      elements: els.map((el) => {
        const patch = updates.get(el.id);
        return patch ? { ...el, ...patch } : el;
      }),
    };
  });
}

export function groupElementsOnSlide(
  doc: DeckDocument,
  slideId: string,
  elementIds: string[],
): { document: DeckDocument; groupId: string | null } {
  let createdGroupId: string | null = null;
  const targetSet = new Set(elementIds);
  const nextDoc = updateSlideElements(doc, slideId, (els, slide) => {
    // Disallow nesting (validator M1 rejects elements in multiple groups).
    const candidates = els.filter((e) => targetSet.has(e.id) && !e.groupId);
    if (candidates.length < 2) return { elements: els };

    const groupId = newElementId('grp');
    createdGroupId = groupId;
    const minX = Math.min(...candidates.map((e) => e.x));
    const minY = Math.min(...candidates.map((e) => e.y));
    const maxX = Math.max(...candidates.map((e) => e.x + e.w));
    const maxY = Math.max(...candidates.map((e) => e.y + e.h));

    const newGroup: ElementGroup = {
      id: groupId,
      slideId: slide.id,
      children: candidates.map((c) => c.id),
      transform: { x: minX, y: minY, rotation: 0 },
      bounds: { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) },
      locked: false,
      hidden: false,
    };

    const childSet = new Set(newGroup.children);
    return {
      elements: els.map((e) => (childSet.has(e.id) ? { ...e, groupId } : e)),
      groups: [...(slide.groups ?? []), newGroup],
    };
  });
  return { document: nextDoc, groupId: createdGroupId };
}

export function ungroupElementsOnSlide(
  doc: DeckDocument,
  slideId: string,
  groupId: string,
): DeckDocument {
  return updateSlideElements(doc, slideId, (els, slide) => ({
    elements: els.map((e) => {
      if (e.groupId !== groupId) return e;
      const copy = { ...e };
      delete copy.groupId;
      return copy;
    }),
    groups: (slide.groups ?? []).filter((g) => g.id !== groupId),
  }));
}

// ─── Layout Templates ─────────────────────────────────────────────────────────

export type SlideLayoutId =
  | 'title'
  | 'title-body'
  | 'two-column'
  | 'image-text'
  | 'quote'
  | 'metrics'
  | 'section'
  | 'blank';

export interface SlideLayoutTemplate {
  id: SlideLayoutId;
  label: string;
  description: string;
}

export const SLIDE_LAYOUT_TEMPLATES: SlideLayoutTemplate[] = [
  { id: 'title', label: 'Title Slide', description: 'Eyebrow, bold headline & subtitle' },
  { id: 'title-body', label: 'Title & Body', description: 'Header with structured copy' },
  { id: 'two-column', label: 'Two Columns', description: 'Compare ideas side by side' },
  { id: 'image-text', label: 'Image + Text', description: 'Visual slot next to explanation' },
  { id: 'quote', label: 'Spotlight Quote', description: 'Centered editorial pull quote' },
  { id: 'metrics', label: 'Key Metrics', description: 'Three KPI highlight cards' },
  { id: 'section', label: 'Section Break', description: 'Chapter transition slide' },
  { id: 'blank', label: 'Blank Canvas', description: 'Clean background only' },
];

function buildLayoutElements(layoutId: SlideLayoutId, palette: MobileThemeDef['tokens']): PresentationElement[] {
  const mk = (kind: ComponentKind, x: number, y: number, w: number, h: number, layerIndex: number, extra: Partial<PresentationElement>): PresentationElement => ({
    id: newElementId('el'),
    kind,
    x,
    y,
    w,
    h,
    rotation: 0,
    layerIndex,
    locked: false,
    hidden: false,
    ...extra,
  });

  switch (layoutId) {
    case 'title':
      return [
        mk('label', 96, 180, 320, 32, 0, {
          text: makeTextContent('PRESENTATION', { fontSize: 16, weight: 'bold', color: palette.accent }),
        }),
        mk('heading', 96, 232, 1040, 140, 1, {
          text: makeTextContent('Slide Title Goes Here', { fontSize: 64, weight: 'bold', color: palette.text }),
        }),
        mk('subheading', 96, 396, 860, 72, 2, {
          text: makeTextContent('A concise subtitle explaining the core idea.', { fontSize: 28, weight: 'normal', color: palette.muted }),
        }),
        mk('divider', 96, 512, 180, 4, 3, {
          appearance: { stroke: palette.accent, strokeWidth: 4, opacity: 1 },
        }),
      ];
    case 'title-body':
      return [
        mk('slide-title', 84, 68, 1080, 80, 0, {
          text: makeTextContent('Topic Overview', { fontSize: 46, weight: 'bold', color: palette.text }),
        }),
        mk('divider', 84, 160, 1112, 4, 1, {
          appearance: { stroke: palette.line, strokeWidth: 2, opacity: 1 },
        }),
        mk('paragraph', 84, 200, 1112, 420, 2, {
          text: makeTextContent(
            'Add supporting details, explanations, or key takeaways here. Tap twice to edit on your phone.',
            { fontSize: 24, weight: 'normal', color: palette.text },
          ),
        }),
      ];
    case 'two-column':
      return [
        mk('slide-title', 84, 68, 1080, 80, 0, {
          text: makeTextContent('Comparison', { fontSize: 46, weight: 'bold', color: palette.text }),
        }),
        mk('rounded-rect', 84, 188, 536, 440, 1, {
          appearance: { fill: palette.surface, stroke: palette.line, strokeWidth: 2, radius: 16, opacity: 1 },
        }),
        mk('subheading', 116, 224, 472, 48, 2, {
          text: makeTextContent('First Perspective', { fontSize: 28, weight: 'bold', color: palette.accent }),
        }),
        mk('paragraph', 116, 290, 472, 300, 3, {
          text: makeTextContent('Key points and evidence supporting the first pillar.', { fontSize: 20, weight: 'normal', color: palette.text }),
        }),
        mk('rounded-rect', 660, 188, 536, 440, 4, {
          appearance: { fill: palette.surface, stroke: palette.line, strokeWidth: 2, radius: 16, opacity: 1 },
        }),
        mk('subheading', 692, 224, 472, 48, 5, {
          text: makeTextContent('Second Perspective', { fontSize: 28, weight: 'bold', color: palette.accent }),
        }),
        mk('paragraph', 692, 290, 472, 300, 6, {
          text: makeTextContent('Key points and evidence supporting the second pillar.', { fontSize: 20, weight: 'normal', color: palette.text }),
        }),
      ];
    case 'image-text':
      return [
        mk('slide-title', 84, 68, 1080, 80, 0, {
          text: makeTextContent('Visual Breakdown', { fontSize: 46, weight: 'bold', color: palette.text }),
        }),
        mk('image-slot', 84, 188, 540, 420, 1, {
          imageSlot: { subject: 'Tap Replace to upload an image', aspect: '4:3', status: 'missing', fit: 'fill', focalX: 0.5, focalY: 0.5 },
          appearance: { radius: 16, opacity: 1 },
        }),
        mk('subheading', 668, 210, 520, 56, 2, {
          text: makeTextContent('Key Observation', { fontSize: 30, weight: 'bold', color: palette.text }),
        }),
        mk('paragraph', 668, 286, 520, 300, 3, {
          text: makeTextContent('Pair visuals with concise narrative context so students grasp complex concepts quickly.', { fontSize: 22, weight: 'normal', color: palette.muted }),
        }),
      ];
    case 'quote':
      return [
        mk('quote', 140, 220, 1000, 200, 0, {
          text: makeTextContent('“Education is not the filling of a pail, but the lighting of a fire.”', {
            fontSize: 44,
            weight: 'bold',
            color: palette.text,
            alignment: 'center',
          }),
        }),
        mk('caption', 240, 460, 800, 40, 1, {
          text: makeTextContent('— Attribution / Source', { fontSize: 20, weight: 'normal', color: palette.accent, alignment: 'center' }),
        }),
      ];
    case 'metrics':
      return [
        mk('slide-title', 84, 72, 1080, 80, 0, {
          text: makeTextContent('Results at a Glance', { fontSize: 46, weight: 'bold', color: palette.text }),
        }),
        mk('stat-card', 84, 220, 344, 280, 1, {
          text: makeTextContent('94%\nCompletion', { fontSize: 44, weight: 'bold', color: palette.accent, alignment: 'center' }),
          appearance: { fill: palette.surface, stroke: palette.line, strokeWidth: 2, radius: 16, opacity: 1 },
        }),
        mk('stat-card', 468, 220, 344, 280, 2, {
          text: makeTextContent('3.2x\nFaster Review', { fontSize: 44, weight: 'bold', color: palette.accent, alignment: 'center' }),
          appearance: { fill: palette.surface, stroke: palette.line, strokeWidth: 2, radius: 16, opacity: 1 },
        }),
        mk('stat-card', 852, 220, 344, 280, 3, {
          text: makeTextContent('18m\nAvg Session', { fontSize: 44, weight: 'bold', color: palette.accent, alignment: 'center' }),
          appearance: { fill: palette.surface, stroke: palette.line, strokeWidth: 2, radius: 16, opacity: 1 },
        }),
      ];
    case 'section':
      return [
        mk('label', 96, 230, 260, 32, 0, {
          text: makeTextContent('SECTION 01', { fontSize: 18, weight: 'bold', color: palette.accent }),
        }),
        mk('heading', 96, 280, 1040, 140, 1, {
          text: makeTextContent('Section Header', { fontSize: 64, weight: 'bold', color: palette.text }),
        }),
      ];
    case 'blank':
    default:
      return [];
  }
}

export function applyLayoutToSlide(
  doc: DeckDocument,
  slideId: string,
  layoutId: SlideLayoutId,
): DeckDocument {
  const palette = paletteForDeck(doc.theme);
  const newElements = buildLayoutElements(layoutId, palette);
  return updateSlideElements(doc, slideId, () => ({
    elements: newElements,
    groups: [],
  }));
}

export function addSlideWithLayout(
  doc: DeckDocument,
  layoutId: SlideLayoutId,
  afterSlideId?: string,
): { document: DeckDocument; slideId: string } {
  const added = addSlide(doc, afterSlideId);
  const templateName = SLIDE_LAYOUT_TEMPLATES.find((t) => t.id === layoutId)?.label;
  let nextDoc = applyLayoutToSlide(added.document, added.slideId, layoutId);
  if (templateName && layoutId !== 'blank') {
    const slides = slidesOf(nextDoc).map((s) =>
      s.id === added.slideId ? { ...s, name: templateName } : s,
    );
    nextDoc = { ...nextDoc, slides };
  }
  return { document: nextDoc, slideId: added.slideId };
}
