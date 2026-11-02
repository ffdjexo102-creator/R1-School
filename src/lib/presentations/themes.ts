// ─── R1 Presentation Studio: design system themes (M2) ───────────────────────
// Themes extend the M1 theme model (tokens + fontPair + variant) — no second
// theme system. applyTheme() recolors and re-fonts ONLY elements the user has
// not explicitly styled (metadata.styleTouched), so theme changes never
// silently destroy overrides.

import type { Presentation } from './schema';

export interface ThemeDef {
  name: string;
  variant: 'hero' | 'editorial' | 'minimal' | 'two-column' | 'data' | 'quote' | 'divider';
  tokens: Record<string, string>;
  fontPair: { display: string; body: string };
  slideBackground: string;
  textColor: string;
  mutedColor: string;
  accentColor: string;
  surfaceColor: string;
}

const SERIF = 'Charter, Georgia, serif';
const SANS = 'Inter, system-ui, sans-serif';

export const R1_THEMES: ThemeDef[] = [
  {
    name: 'R1 Editorial',
    variant: 'editorial',
    tokens: { bg: '#FAF7F1', surface: '#FFFFFF', text: '#1C1917', muted: '#78716C', accent: '#047857', line: '#E7E0D3' },
    fontPair: { display: SERIF, body: SANS },
    slideBackground: '#FAF7F1',
    textColor: '#1C1917',
    mutedColor: '#78716C',
    accentColor: '#047857',
    surfaceColor: '#FFFFFF',
  },
  {
    name: 'R1 Ink',
    variant: 'hero',
    tokens: { bg: '#1C1917', surface: '#292524', text: '#FAF7F1', muted: '#A8A29E', accent: '#10B981', line: '#44403C' },
    fontPair: { display: SERIF, body: SANS },
    slideBackground: '#1C1917',
    textColor: '#FAF7F1',
    mutedColor: '#A8A29E',
    accentColor: '#10B981',
    surfaceColor: '#292524',
  },
  {
    name: 'R1 Minimal',
    variant: 'minimal',
    tokens: { bg: '#FFFFFF', surface: '#F8FAFC', text: '#0F172A', muted: '#64748B', accent: '#1D4ED8', line: '#E2E8F0' },
    fontPair: { display: SANS, body: SANS },
    slideBackground: '#FFFFFF',
    textColor: '#0F172A',
    mutedColor: '#64748B',
    accentColor: '#1D4ED8',
    surfaceColor: '#F8FAFC',
  },
  {
    name: 'R1 Data',
    variant: 'data',
    tokens: { bg: '#F1F5F9', surface: '#FFFFFF', text: '#0F172A', muted: '#475569', accent: '#0E7490', line: '#CBD5E1' },
    fontPair: { display: SANS, body: SANS },
    slideBackground: '#F1F5F9',
    textColor: '#0F172A',
    mutedColor: '#475569',
    accentColor: '#0E7490',
    surfaceColor: '#FFFFFF',
  },
];

export function getTheme(name: string): ThemeDef {
  return R1_THEMES.find((t) => t.name === name) ?? R1_THEMES[0];
}

/**
 * Diagram colours as CSS custom properties for a slide stage.
 *
 * Native diagrams the author cannot recolor per-run (timeline, flowchart) used
 * to be painted with a fixed light-theme emerald. On a dark theme that green
 * sits at ~2.9:1 against the slide, which reads as a faint, muddy line. The
 * stage now inherits the theme's own accent/ink/surface, and the renderers read
 * these variables with the old light-theme values as fallbacks — so a surface
 * that does not set them (a filmstrip thumbnail) is unchanged.
 */
export function themeCssVars(
  tokens?: Record<string, string> | null,
): Record<string, string> {
  const t = tokens ?? {};
  return {
    '--r1-diagram-accent': t.accent ?? '#047857',
    '--r1-diagram-muted': t.muted ?? '#78716C',
    '--r1-diagram-surface': t.surface ?? '#FFFFFF',
    '--r1-diagram-text': t.text ?? '#111827',
    '--r1-diagram-line': t.line ?? '#E7E0D3',
  };
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

const TEXT_KINDS = new Set([
  'heading', 'subheading', 'paragraph', 'caption', 'quote', 'label',
  'list', 'numbered-list', 'slide-title', 'header', 'footer',
  'page-number', 'citation', 'metric',
]);

const MUTED_KINDS = new Set(['caption', 'header', 'footer', 'page-number', 'citation', 'label']);

// Kinds that carry the display face; everything else takes the body face. The
// export already treats fontPair as authoritative (--r1-font-display on
// headings), so applying it here keeps the editor, Present mode and the
// standalone file typographically identical instead of leaving every run on
// one inherited sans.
const DISPLAY_KINDS = new Set(['heading', 'slide-title', 'quote', 'metric', 'subheading']);

/**
 * Apply a theme without destroying explicit overrides. Elements carrying
 * metadata.styleTouched are left byte-identical (except group membership).
 */
export function applyTheme(doc: Presentation, def: ThemeDef): Presentation {
  const next: Presentation = clone(doc);
  next.theme = {
    name: def.name,
    variant: def.variant,
    tokens: { ...def.tokens },
    fontPair: { ...def.fontPair },
  };
  for (const slide of next.slides) {
    // A slide with an authored scene owns its own surface. Theme tokens can
    // restyle native elements, but they cannot touch the scene's markup or CSS
    // — so the only thing a theme could do to it is repaint the backdrop
    // underneath, which washes the design out (light ink over a new light fill
    // reads as a blank slide). The scene's own palette wins.
    if (!slide.source) slide.background = { ...slide.background, fill: def.slideBackground };
    for (const el of slide.elements) {
      if ((el.metadata as Record<string, unknown>)?.styleTouched === true) continue;
      if (el.text && TEXT_KINDS.has(el.kind)) {
        const color = MUTED_KINDS.has(el.kind) ? def.mutedColor : def.textColor;
        const family = DISPLAY_KINDS.has(el.kind) ? def.fontPair.display : def.fontPair.body;
        for (const p of el.text.paragraphs) {
          for (const r of p.runs) {
            r.color = color;
            r.fontFamily = family;
          }
        }
      }
      if (el.kind === 'rect' || el.kind === 'rounded-rect' || el.kind === 'media-frame') {
        el.appearance = { ...(el.appearance ?? {}), fill: def.surfaceColor };
      }
      if (el.kind === 'label' || el.kind === 'callout') {
        el.appearance = { ...(el.appearance ?? {}), stroke: def.accentColor };
      }
      if (el.kind === 'line' || el.kind === 'arrow' || el.kind === 'divider' || el.kind === 'diagram-connector') {
        el.appearance = { ...(el.appearance ?? {}), stroke: def.mutedColor };
      }
    }
  }
  next.metadata = { ...next.metadata, updatedAt: new Date().toISOString() };
  return next;
}
