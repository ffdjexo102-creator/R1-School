/**
 * Slide document assembly and safety guards.
 *
 * Generated slides are arbitrary HTML/CSS/JS (or canonical v3 structured
 * element arrays) of unbounded length. On the web the editor renders them inside
 * a 1280x720 scaled stage / sandboxed iframe; on a phone `PresentModal`,
 * `SlidePreview`, and `PresentationCanvas` hand them to a WebView, so this
 * module owns:
 *
 *  1. 1:1 STAGE PARITY — verbatim Web `STAGE_BASELINE_CSS`, `.r1-stage` root,
 *     Android serif fallbacks (`Noto Serif`, `Droid Serif`), full v3 element &
 *     SVG/Chart/Table/Timeline/Flowchart/Polygon/HTML block rendering.
 *  2. TYPE SAFETY — canonical `{ fill, imageUrl }` backgrounds, `weight: 'bold'`,
 *     `text.alignment`, crops, flips, and legacy drafts all normalize safely.
 *  3. SIZE — the API rejects documents over 2 MB (`MAX_DOC_BYTES`).
 *  4. BREAKOUT — `</script>` and `</style>` inside slide source are escaped.
 */

import type { DeckTheme, PresentationElement, Slide } from './deck-api';
import {
  enhanceSerifStack,
  renderStructuredElementsInnerHtml,
  resolveElementUrl,
  sanitizeCssValue,
  SLIDE_STAGE_HEIGHT,
  SLIDE_STAGE_WIDTH,
} from './slide-elements-html';

/** Mirrors the server's MAX_DOC_BYTES. */
export const MAX_DOC_BYTES = 2_000_000;
/** Per-slide budget; larger than this and the source is almost certainly corrupt. */
export const MAX_SLIDE_SOURCE_BYTES = 512_000;

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function byteLength(value: string): number {
  const safe = asString(value);
  let bytes = 0;
  for (let i = 0; i < safe.length; i += 1) {
    const code = safe.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export function escapeScriptBody(js: string): string {
  return asString(js).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
}

export function escapeStyleBody(css: string): string {
  return asString(css).replace(/<\/style/gi, '<\\/style');
}

export function escapeHtml(value: string): string {
  return asString(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface ResolvedSlideBackground {
  css: string;
  fill: string;
}

export function resolveSlideBackground(background: unknown, baseUrl?: string): ResolvedSlideBackground {
  if (!background) {
    return { css: '#ffffff', fill: '#ffffff' };
  }
  if (typeof background === 'string') {
    const clean = sanitizeCssValue(background, '#ffffff');
    return { css: clean, fill: clean };
  }
  if (typeof background === 'object' && !Array.isArray(background)) {
    const obj = background as { fill?: unknown; imageUrl?: unknown };
    const fill = sanitizeCssValue(obj.fill, '#ffffff');
    const img = resolveElementUrl(obj.imageUrl, baseUrl);
    return {
      fill,
      css: img ? `${fill} url("${img}") center/cover no-repeat` : fill,
    };
  }
  return { css: '#ffffff', fill: '#ffffff' };
}

const KNOWN_THEME_DEFAULTS: Record<string, { tokens: Record<string, string>; display: string; body: string }> = {
  'R1 Editorial': {
    tokens: { bg: '#FAF7F1', surface: '#FFFFFF', text: '#1C1917', muted: '#57534E', accent: '#047857', line: '#E7E0D3' },
    display: "Charter, Georgia, 'Noto Serif', 'Droid Serif', serif",
    body: 'Inter, system-ui, sans-serif',
  },
  'R1 Ink': {
    tokens: { bg: '#1C1917', surface: '#292524', text: '#FAF7F1', muted: '#A8A29E', accent: '#10B981', line: '#44403C' },
    display: "Charter, Georgia, 'Noto Serif', 'Droid Serif', serif",
    body: 'Inter, system-ui, sans-serif',
  },
  'R1 Minimal': {
    tokens: { bg: '#FFFFFF', surface: '#F8FAFC', text: '#0F172A', muted: '#64748B', accent: '#1D4ED8', line: '#E2E8F0' },
    display: 'Inter, system-ui, sans-serif',
    body: 'Inter, system-ui, sans-serif',
  },
  'R1 Data': {
    tokens: { bg: '#F1F5F9', surface: '#FFFFFF', text: '#0F172A', muted: '#475569', accent: '#0E7490', line: '#CBD5E1' },
    display: 'Inter, system-ui, sans-serif',
    body: 'Inter, system-ui, sans-serif',
  },
  'R1 Midnight Executive': {
    tokens: { bg: '#0B1120', surface: '#151F32', text: '#F8FAFC', muted: '#94A3B8', accent: '#38BDF8', line: '#1E293B' },
    display: 'Inter, system-ui, sans-serif',
    body: 'Inter, system-ui, sans-serif',
  },
  'R1 Swiss Neon': {
    tokens: { bg: '#090D16', surface: '#131B2E', text: '#F1F5F9', muted: '#94A3B8', accent: '#10B981', line: '#1E293B' },
    display: 'Inter, system-ui, sans-serif',
    body: 'Inter, system-ui, sans-serif',
  },
  'R1 Obsidian Keynote': {
    tokens: { bg: '#0F0F12', surface: '#18181D', text: '#FAFAFA', muted: '#A1A1AA', accent: '#6366F1', line: '#27272A' },
    display: "Charter, Georgia, 'Noto Serif', 'Droid Serif', serif",
    body: 'Inter, system-ui, sans-serif',
  },
  'R1 Parchment': {
    tokens: { bg: '#F5F2EB', surface: '#FFFFFF', text: '#1C1917', muted: '#57534E', accent: '#B45309', line: '#E5E0D5' },
    display: "Charter, Georgia, 'Noto Serif', 'Droid Serif', serif",
    body: 'Inter, system-ui, sans-serif',
  },
};

function findKnownTheme(name?: string | null) {
  if (!name) return undefined;
  const trimmed = name.trim();
  if (!trimmed) return undefined;
  if (KNOWN_THEME_DEFAULTS[trimmed]) return KNOWN_THEME_DEFAULTS[trimmed];
  const lower = trimmed.toLowerCase();
  const entry = Object.entries(KNOWN_THEME_DEFAULTS).find(([k]) => k.toLowerCase() === lower);
  return entry?.[1];
}

function buildThemeCssBlock(theme?: DeckTheme | null): string {
  const preset = findKnownTheme(theme?.name) ?? KNOWN_THEME_DEFAULTS['R1 Editorial'];
  const tokens = {
    ...preset.tokens,
    ...(theme?.tokens && typeof theme.tokens === 'object' ? theme.tokens : {}),
  };
  const body = sanitizeCssValue(theme?.fontPair?.body, preset.body);
  const rawDisplay = sanitizeCssValue(theme?.fontPair?.display, preset.display);
  const display = enhanceSerifStack(rawDisplay);
  const bg = sanitizeCssValue(tokens.bg, '#FAF7F1');
  const surface = sanitizeCssValue(tokens.surface, '#FFFFFF');
  const text = sanitizeCssValue(tokens.text, '#1C1917');
  const muted = sanitizeCssValue(tokens.muted, '#57534E');
  const accent = sanitizeCssValue(tokens.accent, '#047857');
  const line = sanitizeCssValue(tokens.line, '#E7E0D3');

  return [
    ':root{',
    `--r1-font-body:${body};`,
    `--r1-font-display:${display};`,
    `--r1-bg:${bg};`,
    `--r1-surface:${surface};`,
    `--r1-text:${text};`,
    `--r1-muted:${muted};`,
    `--r1-accent:${accent};`,
    `--r1-line:${line};`,
    `--r1-stage-ink:${text};`,
    `--r1-diagram-accent:${accent};`,
    `--r1-diagram-muted:${muted};`,
    `--r1-diagram-surface:${surface};`,
    `--r1-diagram-text:${text};`,
    `--r1-diagram-line:${line};`,
    '}',
  ].join('');
}

export { renderStructuredElementsInnerHtml };

export function renderStructuredElementsHtml(
  elements: unknown[],
  options: { baseUrl?: string; filter?: (el: PresentationElement) => boolean } = {},
): string {
  const inner = renderStructuredElementsInnerHtml(elements, options);
  if (!inner) return '';
  return `<div class="r1-canvas-frame r1-stage r1-elements-stage" data-slide-stage="true">${inner}</div>`;
}

/**
 * Exact 1:1 Web `STAGE_BASELINE_CSS` (from `src/lib/presentations/stage-baseline.ts`)
 * paired with `.r1-canvas-frame` scaling rules for mobile WebView.
 * Preserves Web heading serif inheritance (`.r1-stage h1..h4`), `.r1-scene`
 * inner stage insets, and every Agency UI Kit class and proportion.
 */
export const MOBILE_STAGE_BASELINE_CSS = `.r1-canvas-frame,.r1-elements-stage{
  position:relative;
  width:1280px;
  height:720px;
  transform-origin:0 0;
  overflow:hidden;
  box-sizing:border-box;
}
.r1-stage-root{
  position:relative;
  width:100%;
  height:100%;
  box-sizing:border-box;
  min-height:0;
}
.r1-elements-overlay{
  position:absolute;
  inset:0;
  pointer-events:none;
  overflow:hidden;
}
.r1-stage{
  box-sizing:border-box;
  position:relative;
  width:1280px;
  height:720px;
  overflow:hidden;
  color:var(--r1-stage-ink,#111);
  font-family:var(--r1-font-body,Inter,system-ui,sans-serif);
  font-size:16px;
  line-height:1.35;
  text-align:start;
  -webkit-font-smoothing:antialiased;
}
.r1-stage-root>.r1-stage{
  width:100%;
  height:100%;
}
.r1-stage *,
.r1-stage *::before,
.r1-stage *::after{box-sizing:border-box;}
.r1-stage h1,
.r1-stage h2,
.r1-stage h3,
.r1-stage h4{font-family:var(--r1-font-display,Charter,Georgia,'Noto Serif','Droid Serif',serif);margin:0 0 .4em;}
.r1-stage p,
.r1-stage ul,
.r1-stage ol,
.r1-stage blockquote{margin:0 0 .5em;}
.r1-stage figure{margin:0;}
.r1-stage img{max-width:100%;height:auto;display:block;}
.r1-stage table{border-collapse:collapse;width:100%;}
.r1-stage .r1-scene{
  position:absolute;
  inset:0;
  padding:64px 80px;
  display:flex;
  flex-direction:column;
  justify-content:space-between;
  gap:24px;
  overflow:hidden;
  min-height:0;
}
.r1-stage .r1-scene>*{min-height:0;min-width:0;}
.r1-stage .r1-header-block{display:flex;flex-direction:column;gap:10px;}
.r1-stage .r1-eyebrow{
  display:inline-flex;
  align-items:center;
  gap:8px;
  font-family:var(--r1-font-body,Inter,system-ui,sans-serif);
  font-size:13px;
  font-weight:700;
  letter-spacing:0.14em;
  text-transform:uppercase;
  color:var(--r1-accent,#047857);
  margin:0;
}
.r1-stage .r1-title{
  font-family:var(--r1-font-display,Charter,Georgia,'Noto Serif','Droid Serif',serif);
  font-size:44px;
  font-weight:700;
  line-height:1.12;
  letter-spacing:-0.02em;
  color:var(--r1-text,var(--r1-stage-ink,#0f172a));
  margin:0;
}
.r1-stage .r1-subtitle{
  font-size:20px;
  line-height:1.45;
  color:var(--r1-muted,#57534E);
  margin:8px 0 0 0;
  max-width:860px;
}
.r1-stage .r1-body{
  font-size:18px;
  line-height:1.55;
  color:var(--r1-text,var(--r1-stage-ink,#1C1917));
  margin:0;
}
.r1-stage .r1-bullets{
  margin:0;
  padding-left:20px;
  display:flex;
  flex-direction:column;
  gap:10px;
  font-size:18px;
  line-height:1.45;
}
.r1-stage .r1-pill{
  display:inline-flex;
  align-items:center;
  gap:6px;
  padding:5px 12px;
  border-radius:999px;
  font-size:12px;
  font-weight:600;
  letter-spacing:0.04em;
  background:var(--r1-bg,#ffffff);
  color:var(--r1-accent,#047857);
  border:1px solid var(--r1-accent,#047857);
  width:fit-content;
}
.r1-stage .r1-split-stage{
  display:grid;
  grid-template-columns:1.15fr 0.85fr;
  gap:44px;
  align-items:center;
  flex:1;
  min-height:0;
}
.r1-stage .r1-bento-grid{
  display:grid;
  grid-template-columns:repeat(3,minmax(0,1fr));
  gap:20px;
  flex:1;
}
.r1-stage .r1-bento-grid-2{
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:22px;
  flex:1;
}
.r1-stage .r1-card,
.r1-stage .r1-bento-card,
.r1-stage .r1-kpi-card{
  position:relative;
  background:var(--r1-surface,#ffffff);
  border:1px solid var(--r1-line,#e2e8f0);
  border-radius:16px;
  padding:24px 26px;
  display:flex;
  flex-direction:column;
  gap:10px;
  box-shadow:0 10px 28px -12px rgba(15,23,42,0.14);
}
.r1-stage .r1-glass-card{
  position:relative;
  background:var(--r1-surface,#151F32);
  border:1px solid var(--r1-line,rgba(255,255,255,0.14));
  border-radius:16px;
  padding:24px 26px;
  display:flex;
  flex-direction:column;
  gap:10px;
  backdrop-filter:blur(10px);
}
.r1-stage .r1-kpi-grid{
  display:grid;
  grid-template-columns:repeat(3,minmax(0,1fr));
  gap:22px;
}
.r1-stage .r1-kpi-card::before{
  content:'';
  position:absolute;
  top:0;
  left:24px;
  right:24px;
  height:3px;
  border-radius:0 0 3px 3px;
  background:var(--r1-accent,#047857);
}
.r1-stage .r1-kpi-value{
  font-family:var(--r1-font-display,Charter,Georgia,'Noto Serif','Droid Serif',serif);
  font-size:56px;
  font-weight:700;
  line-height:1.18;
  letter-spacing:-0.02em;
  color:var(--r1-text,#0f172a);
  margin:4px 0 0;
}
.r1-stage .r1-kpi-label{
  font-size:17px;
  font-weight:600;
  color:var(--r1-text,#0f172a);
  margin:0;
}
.r1-stage .r1-kpi-delta{
  font-size:13px;
  font-weight:600;
  color:var(--r1-accent,#047857);
  margin:0;
}
.r1-stage .r1-compare-grid{
  display:grid;
  grid-template-columns:repeat(3,minmax(0,1fr));
  gap:20px;
  align-items:stretch;
  flex:1;
}
.r1-stage .r1-compare-col{
  background:var(--r1-surface,#ffffff);
  border:1px solid var(--r1-line,#e2e8f0);
  border-radius:16px;
  padding:24px;
  display:flex;
  flex-direction:column;
  gap:14px;
}
.r1-stage .r1-compare-col.is-featured{
  border:2px solid var(--r1-accent,#047857);
  box-shadow:0 18px 36px -14px rgba(15,23,42,0.22);
}
.r1-stage .r1-process-flow{
  display:grid;
  grid-template-columns:repeat(4,minmax(0,1fr));
  gap:18px;
  align-items:stretch;
  flex:1;
}
.r1-stage .r1-process-node{
  position:relative;
  background:var(--r1-surface,#ffffff);
  border:1px solid var(--r1-line,#e2e8f0);
  border-radius:16px;
  padding:22px;
  display:flex;
  flex-direction:column;
  gap:10px;
}
.r1-stage .r1-step-badge{
  width:34px;
  height:34px;
  border-radius:10px;
  background:var(--r1-bg,#ffffff);
  color:var(--r1-accent,#047857);
  border:1.5px solid var(--r1-accent,#047857);
  font-size:14px;
  font-weight:700;
  display:inline-flex;
  align-items:center;
  justify-content:center;
}
.r1-stage .r1-timeline-rail{
  position:relative;
  display:grid;
  grid-template-columns:repeat(4,minmax(0,1fr));
  gap:18px;
  padding-top:32px;
  flex:1;
}
.r1-stage .r1-timeline-rail::before{
  content:'';
  position:absolute;
  top:45px;
  left:8px;
  right:24px;
  height:2px;
  background:var(--r1-accent,#047857);
  opacity:0.35;
}
.r1-stage .r1-timeline-step{
  position:relative;
  padding-top:34px;
  display:flex;
  flex-direction:column;
  gap:8px;
}
.r1-stage .r1-timeline-step::before{
  content:'';
  box-sizing:border-box;
  position:absolute;
  top:6px;
  left:0;
  width:16px;
  height:16px;
  border-radius:50%;
  background:var(--r1-accent,#047857);
  border:3px solid var(--r1-bg,#ffffff);
  box-shadow:0 0 0 2px var(--r1-accent,#047857);
}
.r1-stage .r1-callout-box{
  border-left:4px solid var(--r1-accent,#047857);
  background:var(--r1-surface,#f8fafc);
  border-radius:0 12px 12px 0;
  padding:16px 20px;
}
.r1-stage .r1-quote-stage{
  border-left:5px solid var(--r1-accent,#047857);
  padding-left:36px;
  display:flex;
  flex-direction:column;
  gap:18px;
  justify-content:center;
}
.r1-stage .r1-matrix-table{
  width:100%;
  border-collapse:separate;
  border-spacing:0;
  background:var(--r1-surface,#ffffff);
  border:1px solid var(--r1-line,#e2e8f0);
  border-radius:14px;
  overflow:hidden;
}
.r1-stage .r1-matrix-table th{
  text-align:left;
  padding:14px 18px;
  font-size:13px;
  font-weight:700;
  letter-spacing:0.06em;
  text-transform:uppercase;
  border-bottom:2px solid var(--r1-accent,#047857);
  color:var(--r1-text,#0f172a);
}
.r1-stage .r1-matrix-table td{
  padding:14px 18px;
  font-size:15px;
  border-bottom:1px solid var(--r1-line,#e2e8f0);
  color:var(--r1-text,#0f172a);
}
.r1-stage .r1-matrix-table tr:last-child td{border-bottom:none;}
.r1-stage .r1-editorial-grid{
  display:grid;
  grid-template-columns:1.35fr 0.65fr;
  gap:40px;
  align-items:start;
  flex:1;
  min-height:0;
}
.r1-stage .r1-split-50{
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:36px;
  align-items:stretch;
  flex:1;
  min-height:0;
}
.r1-stage .r1-media-stage{
  display:grid;
  grid-template-columns:0.95fr 1.05fr;
  gap:36px;
  align-items:center;
  flex:1;
  min-height:0;
}
.r1-stage .r1-media-frame{
  position:relative;
  height:100%;
  min-height:360px;
  max-height:480px;
  border-radius:18px;
  background:var(--r1-surface,#f8fafc);
  border:1px solid var(--r1-line,#e2e8f0);
  display:flex;
  flex-direction:column;
  justify-content:flex-end;
  padding:20px;
  overflow:hidden;
}
.r1-stage .r1-media-frame img,
.r1-stage .r1-media-frame svg{width:100%;height:100%;object-fit:cover;display:block;}
.r1-stage .r1-media-caption{
  font-size:13px;
  color:var(--r1-muted,#64748b);
  margin:0;
}
.r1-stage .r1-compare-2{
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:24px;
  align-items:stretch;
  flex:1;
  min-height:0;
}
.r1-stage .r1-data-stage{
  display:grid;
  grid-template-columns:1.25fr 0.75fr;
  gap:32px;
  align-items:stretch;
  flex:1;
  min-height:0;
}
.r1-stage .r1-chart-panel{
  background:var(--r1-surface,#ffffff);
  border:1px solid var(--r1-line,#e2e8f0);
  border-radius:16px;
  padding:24px 28px;
  display:flex;
  flex-direction:column;
  justify-content:space-between;
  gap:16px;
  min-height:0;
}
.r1-stage .r1-infographic-grid{
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:20px;
  flex:1;
  min-height:0;
}
.r1-stage .r1-bar-row{
  display:grid;
  grid-template-columns:160px 1fr 72px;
  gap:14px;
  align-items:center;
}
.r1-stage .r1-bar-track{
  height:12px;
  border-radius:999px;
  background:var(--r1-line,#e2e8f0);
  overflow:hidden;
}
.r1-stage .r1-bar-fill{
  height:100%;
  border-radius:999px;
  background:var(--r1-accent,#047857);
}
.r1-stage .r1-diagram-stage{
  display:grid;
  grid-template-columns:1.15fr 0.85fr;
  gap:32px;
  align-items:center;
  flex:1;
  min-height:0;
}
.r1-stage .r1-divider-stage{
  justify-content:center;
  gap:22px;
}
.r1-stage .r1-chapter-num{
  font-family:var(--r1-font-display,Charter,Georgia,'Noto Serif','Droid Serif',serif);
  font-size:96px;
  font-weight:700;
  line-height:1;
  letter-spacing:-0.03em;
  color:var(--r1-accent,#047857);
  margin:0;
}
.r1-stage .r1-close-stage{
  justify-content:center;
  gap:24px;
}
.r1-stage .r1-takeaway-strip{
  display:grid;
  grid-template-columns:repeat(3,minmax(0,1fr));
  gap:18px;
}
.r1-stage .r1-pull-stat{
  font-family:var(--r1-font-display,Charter,Georgia,'Noto Serif','Droid Serif',serif);
  font-size:64px;
  font-weight:700;
  line-height:1.08;
  color:var(--r1-accent,#047857);
  margin:0;
}
.r1-stage .r1-rule-divider{
  height:1px;
  width:100%;
  background:var(--r1-line,#e2e8f0);
}
.r1-stage .r1-source-note{
  font-size:12px;
  line-height:1.3;
  color:var(--r1-muted,#64748b);
  margin:0;
}`;

export interface SlideDocumentParts {
  slideId?: string;
  title?: string;
  html: string;
  css: string;
  js: string;
  background?: unknown;
  elements?: unknown[];
  includeElementsOverlay?: boolean;
  elementsFilter?: (el: PresentationElement) => boolean;
  theme?: DeckTheme | null;
  baseUrl?: string;
  viewportSize?: { width: number; height: number };
}

/** Build the self-contained document the WebView renders for one slide. */
export function buildSlideDocument(parts: SlideDocumentParts): string {
  const title = escapeHtml(asString(parts?.title) || 'Slide');
  const safeBaseUrl =
    typeof parts?.baseUrl === 'string' && /^https?:\/\/[^<>"']+$/i.test(parts.baseUrl.trim())
      ? parts.baseUrl.trim()
      : undefined;
  const bg = resolveSlideBackground(parts?.background, safeBaseUrl);
  const rawHtml = asString(parts?.html);
  const rawCss = asString(parts?.css);
  const rawJs = asString(parts?.js);
  const elements = Array.isArray(parts?.elements) ? parts.elements : [];
  const safeSlideId = typeof parts?.slideId === 'string'
    ? parts.slideId.replace(/[^a-zA-Z0-9_-]/g, '')
    : '';
  const includeOverlay = parts?.includeElementsOverlay !== false;

  const vpW = Number(parts?.viewportSize?.width ?? 0);
  const vpH = Number(parts?.viewportSize?.height ?? 0);
  let initialScaleCss = '';
  if (Number.isFinite(vpW) && Number.isFinite(vpH) && vpW > 0 && vpH > 0) {
    const s = Math.min(vpW / SLIDE_STAGE_WIDTH, vpH / SLIDE_STAGE_HEIGHT);
    const left = Math.max(0, (vpW - SLIDE_STAGE_WIDTH * s) / 2);
    const top = Math.max(0, (vpH - SLIDE_STAGE_HEIGHT * s) / 2);
    initialScaleCss = `.r1-canvas-frame,.r1-elements-stage{position:absolute;left:${left.toFixed(2)}px;top:${top.toFixed(2)}px;transform:scale(${s.toFixed(6)});}`;
  }

  let bodyContent = '';
  if (rawHtml.trim()) {
    const overlayInner = includeOverlay
      ? renderStructuredElementsInnerHtml(elements, {
          baseUrl: safeBaseUrl,
          filter: parts?.elementsFilter,
        })
      : '';
    const scopeClass = safeSlideId ? `r1s-${safeSlideId} r1-stage-root` : 'r1-stage-root';
    bodyContent = [
      '<div class="r1-canvas-frame r1-stage" data-slide-stage="true">',
      `<div class="${scopeClass}" data-r1-slide-root="true">${rawHtml}</div>`,
      overlayInner ? `<div class="r1-elements-overlay">${overlayInner}</div>` : '',
      '</div>',
    ].join('');
  } else {
    bodyContent = renderStructuredElementsHtml(elements, {
      baseUrl: safeBaseUrl,
      filter: parts?.elementsFilter,
    });
  }

  return [
    '<!DOCTYPE html>',
    '<html>',
    '<head>',
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />',
    safeBaseUrl ? `<base href="${escapeHtml(safeBaseUrl)}/" />` : '',
    `<title>${title}</title>`,
    '<style>',
    buildThemeCssBlock(parts?.theme),
    `html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:${bg.css};color:var(--r1-stage-ink,#1C1917);font-family:var(--r1-font-body,Inter,system-ui,sans-serif);}`,
    '*{box-sizing:border-box;}',
    MOBILE_STAGE_BASELINE_CSS,
    initialScaleCss,
    escapeStyleBody(rawCss),
    '</style>',
    '</head>',
    '<body>',
    bodyContent,
    rawJs ? `<script>${escapeScriptBody(rawJs)}</script>` : '',
    '</body>',
    '</html>',
  ].filter(Boolean).join('\n');
}

export interface SourceSizeReport {
  bytes: number;
  ok: boolean;
  limit: number;
}

export function sourceSizeReport(
  parts: Pick<SlideDocumentParts, 'html' | 'css' | 'js'>,
  limit = MAX_SLIDE_SOURCE_BYTES,
): SourceSizeReport {
  const bytes =
    byteLength(asString(parts?.html)) +
    byteLength(asString(parts?.css)) +
    byteLength(asString(parts?.js));
  return { bytes, ok: bytes <= limit, limit };
}

/** Measure total preview payload size across `source` and v3 `elements[]`. */
export function slidePayloadSizeReport(
  slide: Slide | null | undefined,
  limit = MAX_SLIDE_SOURCE_BYTES,
): SourceSizeReport {
  if (!slide) return { bytes: 0, ok: true, limit };
  const sourceReport = sourceSizeReport(
    {
      html: asString(slide.source?.html),
      css: asString(slide.source?.css),
      js: asString(slide.source?.js),
    },
    limit,
  );
  if (Array.isArray(slide.elements) && slide.elements.length > 0 && !asString(slide.source?.html).trim()) {
    let elBytes = 0;
    try {
      elBytes = byteLength(JSON.stringify(slide.elements));
    } catch {
      elBytes = limit + 1;
    }
    const bytes = sourceReport.bytes + elBytes;
    return { bytes, ok: bytes <= limit, limit };
  }
  return sourceReport;
}

/** Plain text for list rows — React Native never parses markup. */
export function stripMarkup(html: string): string {
  return asString(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function excerpt(value: string, maxChars = 120): string {
  const text = stripMarkup(value);
  return text.length <= maxChars ? text : `${text.slice(0, maxChars - 1).trimEnd()}...`;
}
