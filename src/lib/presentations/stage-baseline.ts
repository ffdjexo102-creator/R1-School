// ─── R1 Presentation Studio: canonical stage baseline ───────────────────────
//
// ONE definition of what a slide stage inherits, shared by every surface that
// draws a slide:
//
//   · the editor canvas (`SlideCanvas`),
//   · the filmstrip thumbnail (`SlideNavigator`),
//   · the scaled preview / Present stage / phone preview / rendered-verification
//     harness (`ScaledSlide`),
//   · the Coding-mode preview (`SourceEditor`),
//   · the standalone HTML export (`export-html`).
//
// Before this module each surface either invented its own base styles or had
// none at all. That is the root of the Editor/Present parity defect: the export
// defined `body { color:#111; font-family: var(--r1-font-body) }` and
// `h1,h2,h3 { font-family: var(--r1-font-display) }`, but the editor and the
// filmstrip never applied them. Under the app's dark theme an authored scene
// that relied on inherited ink therefore rendered near-white on a white slide
// in the editor and thumbnails (looked blank), while Present — which forced
// `text-black` — looked correct. Fonts drifted the same way.
//
// Parity is now structural: there is one baseline string, and every surface
// applies it to a stage carrying the shared class. It is deliberately tiny and
// theme-driven — colour and the two font faces come from CSS custom properties
// the caller sets, so a light deck and a dark deck both get correct, matching
// ink without per-surface special-casing.

import { themeCssVars } from './themes';

/** The class every slide stage carries, so the baseline applies identically. */
export const STAGE_BASELINE_CLASS = 'r1-stage';

/**
 * The shared baseline declarations. Scoped to `.r1-stage` so it can be dropped
 * into the editor DOM, a thumbnail or the export without leaking into the app
 * chrome. Mirrors — and is the single source of truth for — the block the
 * standalone export used to hand-write.
 */
export const STAGE_BASELINE_CSS = `.r1-stage {
  box-sizing: border-box;
  color: var(--r1-stage-ink, #111);
  font-family: var(--r1-font-body, Inter, system-ui, sans-serif);
  font-size: 16px;
  line-height: 1.35;
  text-align: start;
  -webkit-font-smoothing: antialiased;
}
.r1-stage *,
.r1-stage *::before,
.r1-stage *::after { box-sizing: border-box; }
.r1-stage h1,
.r1-stage h2,
.r1-stage h3,
.r1-stage h4 { font-family: var(--r1-font-display, Charter, Georgia, serif); margin: 0 0 .4em; }
.r1-stage p,
.r1-stage ul,
.r1-stage ol,
.r1-stage blockquote { margin: 0 0 .5em; }
.r1-stage figure { margin: 0; }
.r1-stage img { max-width: 100%; height: auto; display: block; }
.r1-stage table { border-collapse: collapse; width: 100%; }`;

export interface StageTheme {
  tokens?: Record<string, string> | null;
  fontPair?: { display?: string; body?: string } | null;
}

/**
 * The CSS custom properties a stage needs for parity: the theme's diagram
 * colours (native timeline/flowchart inks), the two font faces, and the ink a
 * scene inherits when it sets no colour of its own.
 */
export function stageCssVars(theme?: StageTheme | null): Record<string, string> {
  const body = theme?.fontPair?.body ?? 'Inter, system-ui, sans-serif';
  const display = theme?.fontPair?.display ?? 'Charter, Georgia, serif';
  const ink = theme?.tokens?.text ?? '#111';
  return {
    ...themeCssVars(theme?.tokens),
    '--r1-font-body': body,
    '--r1-font-display': display,
    '--r1-stage-ink': ink,
  };
}
