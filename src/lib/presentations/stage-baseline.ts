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

import { findTheme, themeCssVars } from './themes';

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
.r1-stage table { border-collapse: collapse; width: 100%; }

/* ─── R1 Agency Slide UI Kit (shared by Canvas, Present, Preview & Export) ─── */
.r1-stage .r1-scene {
  position: absolute;
  inset: 0;
  padding: 64px 80px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 24px;
  overflow: hidden;
  min-height: 0;
}
.r1-stage .r1-scene > * {
  min-height: 0;
  min-width: 0;
}
.r1-stage .r1-header-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.r1-stage .r1-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: var(--r1-font-body, Inter, system-ui, sans-serif);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--r1-accent, #047857);
  margin: 0;
}
.r1-stage .r1-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  background: var(--r1-bg, #ffffff);
  color: var(--r1-accent, #047857);
  border: 1px solid var(--r1-accent, #047857);
  width: fit-content;
}
.r1-stage .r1-split-stage {
  display: grid;
  grid-template-columns: 1.15fr 0.85fr;
  gap: 44px;
  align-items: center;
  flex: 1;
  min-height: 0;
}
.r1-stage .r1-bento-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
  flex: 1;
}
.r1-stage .r1-bento-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 22px;
  flex: 1;
}
.r1-stage .r1-card,
.r1-stage .r1-bento-card,
.r1-stage .r1-kpi-card {
  position: relative;
  background: var(--r1-surface, #ffffff);
  border: 1px solid var(--r1-line, #e2e8f0);
  border-radius: 16px;
  padding: 24px 26px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-shadow: 0 10px 28px -12px rgba(15, 23, 42, 0.14);
}
.r1-stage .r1-glass-card {
  position: relative;
  background: var(--r1-surface, #151F32);
  border: 1px solid var(--r1-line, rgba(255, 255, 255, 0.14));
  border-radius: 16px;
  padding: 24px 26px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  backdrop-filter: blur(10px);
}
.r1-stage .r1-kpi-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 22px;
}
.r1-stage .r1-kpi-card::before {
  content: '';
  position: absolute;
  top: 0;
  left: 24px;
  right: 24px;
  height: 3px;
  border-radius: 0 0 3px 3px;
  background: var(--r1-accent, #047857);
}
.r1-stage .r1-kpi-value {
  font-family: var(--r1-font-display, Charter, Georgia, serif);
  font-size: 56px;
  font-weight: 700;
  line-height: 1.18;
  letter-spacing: -0.02em;
  color: var(--r1-text, #0f172a);
  margin: 4px 0 0;
}
.r1-stage .r1-kpi-label {
  font-size: 17px;
  font-weight: 600;
  color: var(--r1-text, #0f172a);
  margin: 0;
}
.r1-stage .r1-kpi-delta {
  font-size: 13px;
  font-weight: 600;
  color: var(--r1-accent, #047857);
  margin: 0;
}
.r1-stage .r1-compare-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
  align-items: stretch;
  flex: 1;
}
.r1-stage .r1-compare-col {
  background: var(--r1-surface, #ffffff);
  border: 1px solid var(--r1-line, #e2e8f0);
  border-radius: 16px;
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.r1-stage .r1-compare-col.is-featured {
  border: 2px solid var(--r1-accent, #047857);
  box-shadow: 0 18px 36px -14px rgba(15, 23, 42, 0.22);
}
.r1-stage .r1-process-flow {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 18px;
  align-items: stretch;
  flex: 1;
}
.r1-stage .r1-process-node {
  position: relative;
  background: var(--r1-surface, #ffffff);
  border: 1px solid var(--r1-line, #e2e8f0);
  border-radius: 16px;
  padding: 22px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.r1-stage .r1-step-badge {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: var(--r1-bg, #ffffff);
  color: var(--r1-accent, #047857);
  border: 1.5px solid var(--r1-accent, #047857);
  font-size: 14px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.r1-stage .r1-timeline-rail {
  position: relative;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
  gap: 18px;
  padding-top: 0;
  flex: 1;
  min-width: 0;
}
.r1-stage .r1-timeline-rail::before {
  content: '';
  position: absolute;
  top: 22px;
  left: 8px;
  right: 16px;
  height: 2px;
  background: var(--r1-accent, #047857);
  opacity: 0.35;
  z-index: 0;
}
.r1-stage .r1-timeline-step {
  position: relative;
  padding-top: 44px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  overflow-wrap: break-word;
}
.r1-stage .r1-timeline-step::before {
  content: '';
  box-sizing: border-box;
  position: absolute;
  top: 14px;
  left: 0;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--r1-accent, #047857);
  border: 3px solid var(--r1-bg, #ffffff);
  box-shadow: 0 0 0 2px var(--r1-accent, #047857);
  z-index: 1;
}
.r1-stage .r1-callout-box {
  border-left: 4px solid var(--r1-accent, #047857);
  background: var(--r1-surface, #f8fafc);
  border-radius: 0 12px 12px 0;
  padding: 16px 20px;
}
.r1-stage .r1-quote-stage {
  border-left: 5px solid var(--r1-accent, #047857);
  padding-left: 36px;
  display: flex;
  flex-direction: column;
  gap: 18px;
  justify-content: center;
}
.r1-stage .r1-matrix-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  background: var(--r1-surface, #ffffff);
  border: 1px solid var(--r1-line, #e2e8f0);
  border-radius: 14px;
  overflow: hidden;
}
.r1-stage .r1-matrix-table th {
  text-align: left;
  padding: 14px 18px;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  border-bottom: 2px solid var(--r1-accent, #047857);
  color: var(--r1-text, #0f172a);
}
.r1-stage .r1-matrix-table td {
  padding: 14px 18px;
  font-size: 15px;
  border-bottom: 1px solid var(--r1-line, #e2e8f0);
  color: var(--r1-text, #0f172a);
}
.r1-stage .r1-matrix-table tr:last-child td { border-bottom: none; }

/* ─── Extended Composition & Data Visualization Primitives ───────────────── */
.r1-stage .r1-editorial-grid {
  display: grid;
  grid-template-columns: 1.35fr 0.65fr;
  gap: 40px;
  align-items: start;
  flex: 1;
  min-height: 0;
}
.r1-stage .r1-split-50 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 36px;
  align-items: stretch;
  flex: 1;
  min-height: 0;
}
.r1-stage .r1-media-stage {
  display: grid;
  grid-template-columns: 0.95fr 1.05fr;
  gap: 36px;
  align-items: center;
  flex: 1;
  min-height: 0;
}
.r1-stage .r1-media-frame {
  position: relative;
  height: 100%;
  min-height: 360px;
  max-height: 480px;
  border-radius: 18px;
  background: var(--r1-surface, #f8fafc);
  border: 1px solid var(--r1-line, #e2e8f0);
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  padding: 20px;
  overflow: hidden;
}
.r1-stage .r1-media-caption {
  font-size: 13px;
  color: var(--r1-muted, #64748b);
  margin: 0;
}
.r1-stage .r1-compare-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 24px;
  align-items: stretch;
  flex: 1;
  min-height: 0;
}
.r1-stage .r1-data-stage {
  display: grid;
  grid-template-columns: 1.25fr 0.75fr;
  gap: 32px;
  align-items: stretch;
  flex: 1;
  min-height: 0;
}
.r1-stage .r1-chart-panel {
  background: var(--r1-surface, #ffffff);
  border: 1px solid var(--r1-line, #e2e8f0);
  border-radius: 16px;
  padding: 24px 28px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 16px;
  min-height: 0;
}
.r1-stage .r1-infographic-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
  flex: 1;
  min-height: 0;
}
.r1-stage .r1-bar-row {
  display: grid;
  grid-template-columns: 160px 1fr 72px;
  gap: 14px;
  align-items: center;
}
.r1-stage .r1-bar-track {
  height: 12px;
  border-radius: 999px;
  background: var(--r1-line, #e2e8f0);
  overflow: hidden;
}
.r1-stage .r1-bar-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--r1-accent, #047857);
}
.r1-stage .r1-diagram-stage {
  display: grid;
  grid-template-columns: 1.15fr 0.85fr;
  gap: 32px;
  align-items: center;
  flex: 1;
  min-height: 0;
}
.r1-stage .r1-divider-stage {
  justify-content: center;
  gap: 22px;
}
.r1-stage .r1-chapter-num {
  font-family: var(--r1-font-display, Charter, Georgia, serif);
  font-size: 96px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.03em;
  color: var(--r1-accent, #047857);
  margin: 0;
}
.r1-stage .r1-close-stage {
  justify-content: center;
  gap: 24px;
}
.r1-stage .r1-takeaway-strip {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}
.r1-stage .r1-pull-stat {
  font-family: var(--r1-font-display, Charter, Georgia, serif);
  font-size: 64px;
  font-weight: 700;
  line-height: 1.08;
  color: var(--r1-accent, #047857);
  margin: 0;
}
.r1-stage .r1-rule-divider {
  height: 1px;
  width: 100%;
  background: var(--r1-line, #e2e8f0);
}
.r1-stage .r1-source-note {
  font-size: 12px;
  line-height: 1.3;
  color: var(--r1-muted, #64748b);
  margin: 0;
}

/* ─── R1 Agency Pro Geometric, Photo-Frame & Infographic Kit ───────────────── */
.r1-stage .r1-photo-cover {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.r1-stage .r1-circle-photo {
  position: relative;
  width: 396px;
  height: 396px;
  border-radius: 9999px;
  overflow: hidden;
  border: 8px solid var(--r1-bg, #ffffff);
  background: var(--r1-surface, #f8fafc);
  box-shadow: 0 26px 56px -18px rgba(15, 23, 42, 0.34);
  flex-shrink: 0;
}
.r1-stage .r1-diag-mask {
  position: relative;
  width: 100%;
  height: 100%;
  clip-path: polygon(16% 0, 100% 0, 84% 100%, 0 100%);
  overflow: hidden;
  background: var(--r1-surface, #f8fafc);
}
.r1-stage .r1-dot-grid {
  display: grid;
  grid-template-columns: repeat(6, 7px);
  gap: 10px;
}
.r1-stage .r1-dot-grid > span {
  width: 7px;
  height: 7px;
  border-radius: 9999px;
  background: var(--r1-accent, #047857);
  opacity: 0.45;
}
.r1-stage .r1-band-header {
  margin: -48px -68px 0;
  padding: 36px 68px 28px;
  background: var(--r1-accent, #047857);
  color: #ffffff;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
}
.r1-stage .r1-service-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px 26px;
  flex: 1;
  min-height: 0;
}
.r1-stage .r1-service-card {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  background: var(--r1-surface, #ffffff);
  border: 1px solid var(--r1-line, #e2e8f0);
  border-radius: 16px;
  padding: 20px 22px;
}
.r1-stage .r1-icon-ring {
  width: 48px;
  height: 48px;
  border-radius: 9999px;
  border: 2px solid var(--r1-accent, #047857);
  color: var(--r1-accent, #047857);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.r1-stage .r1-kpi-bridge {
  position: relative;
  display: grid;
  grid-template-columns: 1.05fr 0.95fr;
  gap: 28px;
  align-items: stretch;
  flex: 1;
  min-height: 0;
}
.r1-stage .r1-kpi-banner {
  background: var(--r1-accent, #047857);
  color: #ffffff;
  border-radius: 16px;
  padding: 24px 28px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 22px;
  box-shadow: 0 20px 42px -16px rgba(15, 23, 42, 0.28);
}
.r1-stage .r1-kpi-circle {
  width: 72px;
  height: 72px;
  border-radius: 9999px;
  background: #ffffff;
  color: var(--r1-accent, #047857);
  font-family: var(--r1-font-display, Charter, Georgia, serif);
  font-size: 20px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8px 20px -8px rgba(15, 23, 42, 0.25);
}
.r1-stage .r1-chevron-flow {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  align-items: stretch;
  flex: 1;
  min-height: 0;
}
.r1-stage .r1-chevron-col {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}
.r1-stage .r1-chevron-head {
  height: 112px;
  background: var(--r1-accent, #047857);
  color: #ffffff;
  clip-path: polygon(0 0, 86% 0, 100% 50%, 86% 100%, 0 100%, 14% 50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 0 26px;
}
.r1-stage .r1-chevron-col:first-child .r1-chevron-head {
  clip-path: polygon(0 0, 86% 0, 100% 50%, 86% 100%, 0 100%);
  border-radius: 10px 0 0 10px;
  padding-left: 16px;
}
.r1-stage .r1-chevron-body {
  background: var(--r1-surface, #ffffff);
  border: 1px solid var(--r1-line, #e2e8f0);
  border-radius: 14px;
  padding: 18px 20px;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.r1-stage .r1-num-pill-stack {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 16px;
}
.r1-stage .r1-num-pill {
  display: flex;
  align-items: center;
  gap: 18px;
  background: var(--r1-surface, #ffffff);
  border: 1px solid var(--r1-line, #e2e8f0);
  border-radius: 999px;
  padding: 12px 24px 12px 12px;
  box-shadow: 0 10px 26px -14px rgba(15, 23, 42, 0.16);
}
.r1-stage .r1-num-pill-badge {
  width: 58px;
  height: 58px;
  border-radius: 9999px;
  background: var(--r1-accent, #047857);
  color: #ffffff;
  font-family: var(--r1-font-display, Charter, Georgia, serif);
  font-size: 22px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.r1-stage .r1-ring-row {
  display: flex;
  align-items: center;
  gap: 18px;
  flex-wrap: wrap;
}
.r1-stage .r1-ring-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

/* ─── Motion Choreography & HyperFrames System (finite <= 1.4s, safe) ──────── */
@keyframes r1FadeRise {
  from { opacity: 0; transform: translateY(16px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes r1MaskReveal {
  from { opacity: 0; clip-path: inset(0 0 100% 0); transform: translateY(10px); }
  to { opacity: 1; clip-path: inset(0 0 0% 0); transform: translateY(0); }
}
@keyframes r1PanelSlide {
  from { opacity: 0; transform: translateX(18px) scale(0.985); }
  to { opacity: 1; transform: translateX(0) scale(1); }
}
@keyframes r1ScaleX {
  from { opacity: 0; transform: scaleX(0.04); }
  to { opacity: 1; transform: scaleX(1); }
}
@keyframes r1ScaleY {
  from { opacity: 0; transform: scaleY(0.05); }
  to { opacity: 1; transform: scaleY(1); }
}
@keyframes r1DrawStroke {
  from { stroke-dashoffset: 1200; opacity: 0.25; }
  to { stroke-dashoffset: 0; opacity: 1; }
}
@keyframes r1NodePop {
  from { opacity: 0; transform: translateY(12px) scale(0.96); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes r1ClipCircle {
  from { opacity: 0; clip-path: circle(8% at 50% 50%); transform: scale(0.96); }
  to { opacity: 1; clip-path: circle(75% at 50% 50%); transform: scale(1); }
}
@keyframes r1ClipDiag {
  from { opacity: 0; clip-path: polygon(50% 0, 50% 0, 50% 100%, 50% 100%); }
  to { opacity: 1; clip-path: polygon(16% 0, 100% 0, 84% 100%, 0 100%); }
}
@keyframes r1ChevronIn {
  from { opacity: 0; transform: translateX(-22px) scale(0.97); }
  to { opacity: 1; transform: translateX(0) scale(1); }
}
@keyframes r1WaveRise {
  from { opacity: 0; transform: translateY(22px); }
  to { opacity: 1; transform: translateY(0); }
}

.r1-stage .r1-choreo-kicker {
  animation: r1FadeRise 0.42s cubic-bezier(0.22, 1, 0.36, 1) 0.04s 1 both;
}
.r1-stage .r1-choreo-title {
  animation: r1MaskReveal 0.56s cubic-bezier(0.22, 1, 0.36, 1) 0.1s 1 both;
}
.r1-stage .r1-choreo-sub {
  animation: r1FadeRise 0.48s cubic-bezier(0.22, 1, 0.36, 1) 0.2s 1 both;
}
.r1-stage .r1-choreo-panel {
  animation: r1PanelSlide 0.58s cubic-bezier(0.22, 1, 0.36, 1) 0.24s 1 both;
}
.r1-stage .r1-choreo-stagger-1 {
  animation: r1NodePop 0.46s cubic-bezier(0.22, 1, 0.36, 1) 0.22s 1 both;
}
.r1-stage .r1-choreo-stagger-2 {
  animation: r1NodePop 0.46s cubic-bezier(0.22, 1, 0.36, 1) 0.30s 1 both;
}
.r1-stage .r1-choreo-stagger-3 {
  animation: r1NodePop 0.46s cubic-bezier(0.22, 1, 0.36, 1) 0.38s 1 both;
}
.r1-stage .r1-choreo-stagger-4 {
  animation: r1NodePop 0.46s cubic-bezier(0.22, 1, 0.36, 1) 0.46s 1 both;
}
.r1-stage .r1-choreo-stagger-5 {
  animation: r1NodePop 0.46s cubic-bezier(0.22, 1, 0.36, 1) 0.54s 1 both;
}
.r1-stage .r1-choreo-stagger-6 {
  animation: r1NodePop 0.46s cubic-bezier(0.22, 1, 0.36, 1) 0.62s 1 both;
}
.r1-stage .r1-hf-clip-circle {
  animation: r1ClipCircle 0.72s cubic-bezier(0.22, 1, 0.36, 1) 0.18s 1 both;
}
.r1-stage .r1-hf-clip-diag {
  animation: r1ClipDiag 0.68s cubic-bezier(0.22, 1, 0.36, 1) 0.18s 1 both;
}
.r1-stage .r1-hf-chevron {
  animation: r1ChevronIn 0.52s cubic-bezier(0.22, 1, 0.36, 1) 0.2s 1 both;
}
.r1-stage .r1-hf-float-card {
  animation: r1WaveRise 0.56s cubic-bezier(0.22, 1, 0.36, 1) 0.28s 1 both;
}
.r1-stage .r1-hf-bar-rise {
  transform-origin: center bottom;
  animation: r1ScaleY 0.62s cubic-bezier(0.22, 1, 0.36, 1) 0.28s 1 both;
}
.r1-stage .r1-hf-ring-draw {
  stroke-dasharray: 280;
  animation: r1DrawStroke 0.85s cubic-bezier(0.22, 1, 0.36, 1) 0.28s 1 both;
}
.r1-stage .r1-hf-wave-in {
  animation: r1WaveRise 0.65s cubic-bezier(0.22, 1, 0.36, 1) 0.22s 1 both;
}
.r1-stage .r1-anim-rule {
  transform-origin: left center;
  animation: r1ScaleX 0.55s cubic-bezier(0.22, 1, 0.36, 1) 0.18s 1 both;
}
.r1-stage .r1-anim-bar-grow {
  transform-origin: left center;
  animation: r1ScaleX 0.65s cubic-bezier(0.22, 1, 0.36, 1) 0.3s 1 both;
}
.r1-stage .r1-anim-svg-draw,
.r1-stage .r1-anim-svg-group path,
.r1-stage .r1-anim-svg-group line,
.r1-stage .r1-anim-svg-group polyline {
  stroke-dasharray: 1200;
  stroke-dashoffset: 1200;
  animation: r1DrawStroke 0.85s cubic-bezier(0.22, 1, 0.36, 1) 0.26s 1 both;
}

.r1-stage[data-r1-reduced="true"] [class*="r1-choreo-"],
.r1-stage[data-r1-reduced="true"] [class*="r1-anim-"],
.r1-stage[data-r1-reduced="true"] [class*="r1-hf-"],
.r1-stage[data-r1-reduced="true"] .r1-anim-svg-group *,
.r1-stage[data-r1-reduced="true"] [data-fragment] {
  animation: none !important;
  transition: none !important;
  opacity: 1 !important;
  transform: none !important;
  clip-path: none !important;
  stroke-dashoffset: 0 !important;
}

@media (prefers-reduced-motion: reduce), print {
  .r1-stage [class*="r1-choreo-"],
  .r1-stage [class*="r1-anim-"],
  .r1-stage [class*="r1-hf-"],
  .r1-stage .r1-anim-svg-group *,
  .r1-stage [data-fragment] {
    animation: none !important;
    transition: none !important;
    opacity: 1 !important;
    transform: none !important;
    clip-path: none !important;
    stroke-dashoffset: 0 !important;
  }
}`;

export interface StageTheme {
  name?: string | null;
  tokens?: Record<string, string> | null;
  fontPair?: { display?: string; body?: string } | null;
}

/**
 * The CSS custom properties a stage needs for parity: the theme's diagram
 * colours (native timeline/flowchart inks), the two font faces, and the ink a
 * scene inherits when it sets no colour of its own.
 */
export function stageCssVars(theme?: StageTheme | null): Record<string, string> {
  const named = findTheme(theme?.name);
  const t: Record<string, string> = {
    ...(named?.tokens ?? {}),
    ...(theme?.tokens ?? {}),
  };
  const body = theme?.fontPair?.body || named?.fontPair?.body || 'Inter, system-ui, sans-serif';
  const display = theme?.fontPair?.display || named?.fontPair?.display || 'Charter, Georgia, serif';
  const bg = t.bg ?? '#ffffff';
  const surface = t.surface ?? '#f8fafc';
  const surfaceAlt = t.surfaceAlt ?? t['surface-alt'] ?? t.surface2 ?? t.line ?? surface;
  const text = t.text ?? '#0f172a';
  const muted = t.muted ?? '#64748b';
  const accent = t.accent ?? '#047857';
  const accent2 = t.accent2 ?? t['accent-2'] ?? t.secondary ?? accent;
  const line = t.line ?? '#e2e8f0';
  const ink = t.text ?? '#111';
  return {
    ...themeCssVars(t),
    '--r1-font-body': body,
    '--r1-font-display': display,
    '--r1-stage-ink': ink,
    '--r1-bg': bg,
    '--r1-surface': surface,
    '--r1-surface-alt': surfaceAlt,
    '--r1-text': text,
    '--r1-muted': muted,
    '--r1-accent': accent,
    '--r1-accent-2': accent2,
    '--r1-line': line,
    '--r1-color-bg': bg,
    '--r1-color-surface': surface,
    '--r1-color-surface-alt': surfaceAlt,
    '--r1-color-text': text,
    '--r1-color-muted': muted,
    '--r1-color-accent': accent,
    '--r1-color-accent-2': accent2,
    '--r1-color-line': line,
  };
}
