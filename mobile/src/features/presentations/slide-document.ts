/**
 * Slide document assembly and safety guards.
 *
 * Generated slides are arbitrary HTML/CSS/JS (or canonical v3 structured
 * element arrays) of unbounded length. On the web the editor renders them inside
 * a 1280x720 scaled stage / sandboxed iframe; on a phone we hand them to a
 * WebView, so this module owns three safety-critical behaviours:
 *
 *  1. TYPE SAFETY — the server stores `slide.background` as `{ fill, imageUrl }`
 *     objects, and persisted decks may contain partial/legacy fields. All
 *     background, theme, element, and string inputs are normalized safely so a
 *     preview build never throws synchronously into native Hermes.
 *  2. SIZE — the API rejects documents over 2 MB (`MAX_DOC_BYTES` in the web
 *     app's `src/lib/presentations/schema.ts`). We refuse to *build* a preview
 *     for a slide that is already implausibly large, so the user gets an
 *     explicit message instead of an opaque 413 or a wedged WebView.
 *  3. BREAKOUT — a slide whose JS contains `</script>` (or CSS containing
 *     `</style>`) would terminate the wrapper tag and inject markup into the
 *     wrapper document. Both are escaped here.
 */

import type { DeckTheme, Slide } from './deck-api';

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
      i += 1; // surrogate pair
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

function sanitizeCssValue(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = escapeStyleBody(value).replace(/[{};<>]/g, '').trim();
  return trimmed || fallback;
}

function sanitizeImageUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  if (
    /^https?:\/\//i.test(trimmed) ||
    /^data:image\/[a-z0-9.+-]+;base64,/i.test(trimmed)
  ) {
    return trimmed.replace(/["'()\\\r\n<>]/g, '');
  }
  return null;
}

export interface ResolvedSlideBackground {
  css: string;
  fill: string;
}

/**
 * Safely resolve `slide.background`, supporting canonical `{ fill, imageUrl }`
 * objects, plain CSS color/gradient strings, or missing/malformed values.
 */
export function resolveSlideBackground(background: unknown): ResolvedSlideBackground {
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
    const img = sanitizeImageUrl(obj.imageUrl);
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
    display: 'Charter, Georgia, serif',
    body: 'Inter, system-ui, sans-serif',
  },
  'R1 Ink': {
    tokens: { bg: '#1C1917', surface: '#292524', text: '#FAF7F1', muted: '#A8A29E', accent: '#10B981', line: '#44403C' },
    display: 'Charter, Georgia, serif',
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
    display: 'Charter, Georgia, serif',
    body: 'Inter, system-ui, sans-serif',
  },
  'R1 Parchment': {
    tokens: { bg: '#F5F2EB', surface: '#FFFFFF', text: '#1C1917', muted: '#57534E', accent: '#B45309', line: '#E5E0D5' },
    display: 'Charter, Georgia, serif',
    body: 'Inter, system-ui, sans-serif',
  },
};

function buildThemeCssBlock(theme?: DeckTheme | null): string {
  const preset =
    (typeof theme?.name === 'string' && KNOWN_THEME_DEFAULTS[theme.name]) ||
    KNOWN_THEME_DEFAULTS['R1 Editorial'];
  const tokens = {
    ...preset.tokens,
    ...(theme?.tokens && typeof theme.tokens === 'object' ? theme.tokens : {}),
  };
  const body = sanitizeCssValue(theme?.fontPair?.body, preset.body);
  const display = sanitizeCssValue(theme?.fontPair?.display, preset.display);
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

interface RawRun {
  text?: unknown;
  bold?: unknown;
  italic?: unknown;
  underline?: unknown;
  fontSize?: unknown;
  fontFamily?: unknown;
  color?: unknown;
}

interface RawParagraph {
  align?: unknown;
  runs?: unknown;
}

function renderStructuredElementsHtml(elements: unknown[]): string {
  const sorted = elements
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .filter((item) => item.hidden !== true)
    .slice()
    .sort((a, b) => Number(a.layerIndex ?? 0) - Number(b.layerIndex ?? 0));

  if (sorted.length === 0) return '';

  const nodes: string[] = [];
  for (const el of sorted) {
    const x = Number.isFinite(Number(el.x)) ? Number(el.x) : 0;
    const y = Number.isFinite(Number(el.y)) ? Number(el.y) : 0;
    const w = Number.isFinite(Number(el.w)) ? Math.max(1, Number(el.w)) : 200;
    const h = Number.isFinite(Number(el.h)) ? Math.max(1, Number(el.h)) : 60;
    const rot = Number.isFinite(Number(el.rotation)) ? Number(el.rotation) : 0;
    const appearance = (el.appearance && typeof el.appearance === 'object'
      ? el.appearance
      : {}) as Record<string, unknown>;
    const kind = typeof el.kind === 'string' ? el.kind : 'paragraph';

    const styleParts = [
      'position:absolute',
      `left:${x}px`,
      `top:${y}px`,
      `width:${w}px`,
      `height:${h}px`,
      rot ? `transform:rotate(${rot}deg)` : '',
      typeof appearance.fill === 'string' ? `background:${sanitizeCssValue(appearance.fill, 'transparent')}` : '',
      typeof appearance.stroke === 'string' && Number(appearance.strokeWidth ?? 0) > 0
        ? `border:${Math.min(20, Math.max(1, Number(appearance.strokeWidth)))}px solid ${sanitizeCssValue(appearance.stroke, 'transparent')}`
        : '',
      Number.isFinite(Number(appearance.radius)) ? `border-radius:${Number(appearance.radius)}px` : '',
      Number.isFinite(Number(appearance.opacity)) ? `opacity:${Math.min(1, Math.max(0, Number(appearance.opacity)))}` : '',
    ].filter(Boolean);

    if (kind === 'circle' || kind === 'ellipse') {
      styleParts.push('border-radius:9999px');
    } else if (kind === 'divider') {
      const dividerColor = sanitizeCssValue(appearance.stroke ?? appearance.fill, 'var(--r1-line)');
      styleParts.push(`border-top:2px solid ${dividerColor}`);
    }

    let inner = '';
    const imageUrl = sanitizeImageUrl(el.imageUrl ?? (el.imageSlot as Record<string, unknown> | undefined)?.imageUrl);
    if (imageUrl && (kind === 'image' || kind === 'image-slot' || kind === 'media-frame')) {
      const fit = el.fit === 'fit' ? 'contain' : 'cover';
      inner = `<img src="${escapeHtml(imageUrl)}" alt="" style="width:100%;height:100%;object-fit:${fit};display:block;" />`;
    } else if (el.text && typeof el.text === 'object') {
      const textObj = el.text as { paragraphs?: unknown };
      const paragraphs = Array.isArray(textObj.paragraphs) ? (textObj.paragraphs as RawParagraph[]) : [];
      const pHtml = paragraphs
        .map((p, idx) => {
          const runs = Array.isArray(p?.runs) ? (p.runs as RawRun[]) : [];
          const align = p?.align === 'center' || p?.align === 'right' || p?.align === 'justify' ? p.align : 'left';
          const runHtml = runs
            .map((run) => {
              const txt = escapeHtml(asString(run?.text));
              if (!txt) return '';
              const rStyles: string[] = [];
              if (Number.isFinite(Number(run?.fontSize))) {
                rStyles.push(`font-size:${Math.max(8, Math.min(200, Number(run.fontSize)))}px`);
              }
              if (typeof run?.color === 'string') {
                rStyles.push(`color:${sanitizeCssValue(run.color, 'var(--r1-text)')}`);
              }
              if (typeof run?.fontFamily === 'string') {
                rStyles.push(`font-family:${sanitizeCssValue(run.fontFamily, 'var(--r1-font-body)')}`);
              }
              if (run?.bold) rStyles.push('font-weight:700');
              if (run?.italic) rStyles.push('font-style:italic');
              if (run?.underline) rStyles.push('text-decoration:underline');
              return `<span style="${rStyles.join(';')}">${txt}</span>`;
            })
            .join('');
          const prefix = kind === 'list' ? '• ' : kind === 'numbered-list' ? `${idx + 1}. ` : '';
          return `<p style="margin:0 0 0.35em 0;text-align:${align};line-height:1.3;">${prefix}${runHtml}</p>`;
        })
        .join('');
      inner = pHtml;
    }

    nodes.push(`<div style="${styleParts.join(';')}">${inner}</div>`);
  }

  return `<div class="r1-stage r1-elements-stage" data-slide-stage="true">${nodes.join('')}</div>`;
}

export interface SlideDocumentParts {
  title?: string;
  html: string;
  css: string;
  js: string;
  background?: unknown;
  elements?: unknown[];
  theme?: DeckTheme | null;
}

/** Build the self-contained document the WebView renders for one slide. */
export function buildSlideDocument(parts: SlideDocumentParts): string {
  const title = escapeHtml(asString(parts?.title) || 'Slide');
  const bg = resolveSlideBackground(parts?.background);
  const rawHtml = asString(parts?.html);
  const rawCss = asString(parts?.css);
  const rawJs = asString(parts?.js);
  const elements = Array.isArray(parts?.elements) ? parts.elements : [];
  const bodyContent = rawHtml.trim() ? rawHtml : renderStructuredElementsHtml(elements);

  return [
    '<!DOCTYPE html>',
    '<html>',
    '<head>',
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />',
    `<title>${title}</title>`,
    '<style>',
    buildThemeCssBlock(parts?.theme),
    `html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:${bg.css};color:var(--r1-stage-ink,#1C1917);font-family:var(--r1-font-body,Inter,system-ui,sans-serif);}`,
    '*{box-sizing:border-box;}',
    '.r1-elements-stage{position:relative;width:1280px;height:720px;transform-origin:0 0;overflow:hidden;}',
    escapeStyleBody(rawCss),
    '</style>',
    '</head>',
    '<body>',
    bodyContent,
    rawJs ? `<script>${escapeScriptBody(rawJs)}</script>` : '',
    '</body>',
    '</html>',
  ].join('\n');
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
