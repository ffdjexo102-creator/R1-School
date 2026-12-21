/**
 * Scoped stylesheet for `@r1/player` (12×8 Spatial Grid, RTL-native logical CSS,
 * minimum font floors, container-query responsiveness, and reduced-motion rules).
 */
export function buildPlayerStylesheet(): string {
  return `
.r1p-root {
  --r1p-bg: #FAF8F5;
  --r1p-secondary: #1C1917;
  --r1p-accent: #166549;
  --r1p-text: #1C1917;
  --r1p-muted: #57534E;
  --r1p-surface: #FFFFFF;
  --r1p-border: #E7E5E4;
  --r1p-radius: 12px;
  --r1p-font-latin: "Inter", system-ui, -apple-system, sans-serif;
  --r1p-font-arabic: "IBM Plex Sans Arabic", "Inter", system-ui, sans-serif;
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 420px;
  background: var(--r1p-bg);
  color: var(--r1p-text);
  font-family: var(--r1p-font-latin);
  box-sizing: border-box;
  overflow: hidden;
  -webkit-font-smoothing: antialiased;
}

.r1p-root[dir="rtl"] {
  font-family: var(--r1p-font-arabic);
}

.r1p-root *, .r1p-root *::before, .r1p-root *::after {
  box-sizing: border-box;
}

.r1p-viewport {
  position: relative;
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 0;
  padding: clamp(8px, 1.8vw, 24px);
  overflow: hidden;
}

.r1p-stage {
  container-type: inline-size;
  container-name: r1stage;
  position: relative;
  width: 100%;
  max-width: 1280px;
  aspect-ratio: 16 / 9;
  max-height: 100%;
  background: var(--r1p-bg);
  border-radius: calc(var(--r1p-radius) + 4px);
  border: 1px solid var(--r1p-border);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.08);
  overflow: hidden;
}

.r1p-slide {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  grid-template-rows: repeat(8, minmax(0, 1fr));
  gap: clamp(8px, 1.2cqi, 18px);
  padding: clamp(20px, 3.6cqi, 48px);
  background: var(--r1p-bg);
  overflow: hidden;
}

.r1p-slot {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

/* Text spans */
.r1p-span-bold { font-weight: 700; }
.r1p-span-accent { color: var(--r1p-accent); font-weight: 600; }
.r1p-span-muted { color: var(--r1p-muted); }

/* 1. HeroHeadline */
.r1p-hero {
  display: flex;
  flex-direction: column;
  gap: 0.35em;
  width: 100%;
}
.r1p-hero[data-align="start"] { text-align: start; align-items: flex-start; }
.r1p-hero[data-align="center"] { text-align: center; align-items: center; }
.r1p-hero[data-align="end"] { text-align: end; align-items: flex-end; }
.r1p-hero-title {
  margin: 0;
  font-weight: 700;
  line-height: 1.14;
  letter-spacing: -0.02em;
  font-size: clamp(28px, 4.2cqi, 56px);
  color: var(--r1p-text);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.r1p-hero[data-emphasis="normal"] .r1p-hero-title { font-size: clamp(28px, 3.1cqi, 40px); font-weight: 600; }
.r1p-hero[data-emphasis="strong"] .r1p-hero-title { font-size: clamp(28px, 3.6cqi, 48px); }
.r1p-root[dir="rtl"] .r1p-hero-title { line-height: 1.28; letter-spacing: 0; }
.r1p-hero-subtitle {
  margin: 0;
  font-size: clamp(16px, 1.8cqi, 22px);
  line-height: 1.45;
  color: var(--r1p-muted);
  max-width: 64ch;
}

/* 2. BodyText */
.r1p-body {
  margin: 0;
  font-size: clamp(16px, 1.55cqi, 20px);
  line-height: 1.58;
  max-width: 70ch;
  color: var(--r1p-text);
  text-align: start;
}
.r1p-root[dir="rtl"] .r1p-body { line-height: 1.72; }
.r1p-body[data-tone="muted"] { color: var(--r1p-muted); }
.r1p-body[data-tone="accent"] { color: var(--r1p-accent); }
.r1p-body[data-size="sm"] { font-size: 16px; }
.r1p-body[data-size="lg"] { font-size: clamp(18px, 2cqi, 24px); }

/* 3. BulletList */
.r1p-bullets {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: clamp(8px, 1.1cqi, 16px);
  width: 100%;
}
.r1p-bullet-item {
  display: flex;
  align-items: flex-start;
  gap: 0.65em;
  font-size: clamp(16px, 1.55cqi, 19px);
  line-height: 1.48;
  color: var(--r1p-text);
}
.r1p-bullet-marker {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.45em;
  height: 1.45em;
  margin-inline-end: 0.15em;
  color: var(--r1p-accent);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.r1p-bullet-dot {
  width: 0.5em;
  height: 0.5em;
  border-radius: 999px;
  background: var(--r1p-accent);
  margin-top: 0.48em;
}
.r1p-bullet-text {
  flex: 1 1 auto;
  min-width: 0;
  text-align: start;
}

/* 4. BentoCard */
.r1p-bento {
  display: flex;
  flex-direction: column;
  gap: clamp(8px, 1cqi, 14px);
  height: 100%;
  width: 100%;
  padding-block: clamp(12px, 1.8cqi, 22px);
  padding-inline: clamp(14px, 2cqi, 24px);
  border-radius: var(--r1p-radius);
  border: 1px solid var(--r1p-border);
  background: var(--r1p-surface);
  overflow: hidden;
}
.r1p-bento[data-surface="elevated"] { box-shadow: 0 8px 24px rgba(0, 0, 0, 0.08); }
.r1p-bento[data-surface="tinted"] {
  background: color-mix(in srgb, var(--r1p-accent) 8%, var(--r1p-surface));
  border-color: color-mix(in srgb, var(--r1p-accent) 26%, var(--r1p-border));
}
.r1p-bento[data-surface="outline"] { background: transparent; border-width: 1.5px; }
.r1p-bento-title {
  margin: 0;
  font-size: clamp(16px, 1.35cqi, 18px);
  font-weight: 700;
  color: var(--r1p-text);
  text-align: start;
}
.r1p-bento-body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: clamp(6px, 0.8cqi, 12px);
  justify-content: center;
}

/* 5. MediaFrame */
.r1p-media {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: color-mix(in srgb, var(--r1p-secondary) 8%, var(--r1p-surface));
  border: 1px solid var(--r1p-border);
}
.r1p-media[data-mask="none"] { border-radius: 0; }
.r1p-media[data-mask="rounded"] { border-radius: var(--r1p-radius); }
.r1p-media[data-mask="circle"] { border-radius: 999px; aspect-ratio: 1 / 1; margin-inline: auto; }
.r1p-media[data-mask="arch"] { border-radius: 999px 999px var(--r1p-radius) var(--r1p-radius); }
.r1p-media[data-mask="diagonal"] { clip-path: polygon(0 0, 100% 0, 100% 88%, 0 100%); border-radius: var(--r1p-radius); }
.r1p-root[dir="rtl"] .r1p-media[data-mask="diagonal"] { clip-path: polygon(0 0, 100% 0, 100% 100%, 0 88%); }
.r1p-media-img {
  width: 100%;
  height: 100%;
  display: block;
}
.r1p-media-tint {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.r1p-media-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--r1p-muted);
  font-size: 16px;
}

/* 6. MetricSpotlight */
.r1p-metric {
  display: flex;
  flex-direction: column;
  gap: 4px;
  text-align: start;
}
.r1p-metric-row {
  display: flex;
  align-items: baseline;
  gap: 0.25em;
  font-variant-numeric: tabular-nums;
}
.r1p-metric-value {
  font-size: clamp(32px, 4.4cqi, 64px);
  font-weight: 800;
  line-height: 1.05;
  color: var(--r1p-accent);
  unicode-bidi: isolate;
}
.r1p-metric-unit {
  font-size: clamp(16px, 1.8cqi, 24px);
  font-weight: 600;
  color: var(--r1p-muted);
}
.r1p-metric-label {
  font-size: clamp(16px, 1.4cqi, 18px);
  font-weight: 600;
  color: var(--r1p-text);
}
.r1p-metric-delta {
  display: inline-flex;
  align-self: flex-start;
  padding-inline: 10px;
  padding-block: 2px;
  border-radius: 999px;
  font-size: 14px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  background: color-mix(in srgb, var(--r1p-accent) 14%, transparent);
  color: var(--r1p-accent);
  unicode-bidi: isolate;
}

/* 7. ChartBlock */
.r1p-chart-wrap {
  width: 100%;
  height: 100%;
  min-height: 180px;
  padding: 8px;
  background: var(--r1p-surface);
  border: 1px solid var(--r1p-border);
  border-radius: var(--r1p-radius);
}
.r1p-chart-canvas {
  width: 100%;
  height: 100%;
  min-height: 160px;
}

/* 8. ProcessFlow */
.r1p-flow {
  display: flex;
  flex-direction: row;
  align-items: stretch;
  gap: clamp(6px, 0.9cqi, 12px);
  width: 100%;
}
.r1p-flow[data-orientation="vertical"] { flex-direction: column; }
.r1p-flow-step {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-block: clamp(10px, 1.4cqi, 16px);
  padding-inline: clamp(10px, 1.4cqi, 16px);
  border-radius: var(--r1p-radius);
  border: 1px solid var(--r1p-border);
  background: var(--r1p-surface);
  text-align: start;
}
.r1p-flow-index {
  font-size: 14px;
  font-weight: 700;
  color: var(--r1p-accent);
  font-variant-numeric: tabular-nums;
}
.r1p-flow-label {
  font-size: clamp(16px, 1.4cqi, 18px);
  font-weight: 700;
  color: var(--r1p-text);
}
.r1p-flow-detail {
  font-size: 15px;
  line-height: 1.4;
  color: var(--r1p-muted);
}
.r1p-flow-arrow {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--r1p-accent);
}
.r1p-flow[data-orientation="vertical"] .r1p-flow-arrow {
  transform: rotate(90deg);
}

/* 9. ComparisonTable */
.r1p-table-wrap {
  width: 100%;
  overflow-x: auto;
  border-radius: var(--r1p-radius);
  border: 1px solid var(--r1p-border);
  background: var(--r1p-surface);
}
.r1p-table {
  width: 100%;
  border-collapse: collapse;
  font-size: clamp(15px, 1.35cqi, 17px);
  font-variant-numeric: tabular-nums;
}
.r1p-table th, .r1p-table td {
  padding-block: clamp(8px, 1.1cqi, 12px);
  padding-inline: clamp(10px, 1.4cqi, 16px);
  text-align: start;
  border-bottom: 1px solid var(--r1p-border);
}
.r1p-table thead th {
  font-weight: 700;
  color: var(--r1p-text);
  background: color-mix(in srgb, var(--r1p-secondary) 5%, var(--r1p-surface));
}
.r1p-table tbody tr:last-child td { border-bottom: 0; }
.r1p-table [data-highlight="true"] {
  background: color-mix(in srgb, var(--r1p-accent) 10%, var(--r1p-surface));
  color: var(--r1p-text);
  font-weight: 600;
}

/* 10. QuoteBlock */
.r1p-quote {
  margin: 0;
  padding-inline-start: clamp(16px, 2cqi, 28px);
  border-inline-start: 4px solid var(--r1p-accent);
  display: flex;
  flex-direction: column;
  gap: 10px;
  text-align: start;
}
.r1p-quote-text {
  margin: 0;
  font-size: clamp(18px, 2.2cqi, 28px);
  line-height: 1.45;
  font-weight: 500;
  color: var(--r1p-text);
}
.r1p-root[dir="rtl"] .r1p-quote-text { line-height: 1.65; }
.r1p-quote-caption {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: baseline;
  font-size: 16px;
}
.r1p-quote-author { font-weight: 700; color: var(--r1p-text); }
.r1p-quote-role { color: var(--r1p-muted); }

/* 11. SvgDiagram */
.r1p-diagram-wrap {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 6px;
}
.r1p-diagram-svg {
  width: 100%;
  height: 100%;
  max-height: 100%;
  display: block;
}

/* 12. CalloutBanner */
.r1p-callout {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding-block: clamp(10px, 1.4cqi, 16px);
  padding-inline: clamp(14px, 1.8cqi, 20px);
  border-radius: var(--r1p-radius);
  border: 1px solid var(--r1p-border);
  border-inline-start: 4px solid var(--r1p-accent);
  background: color-mix(in srgb, var(--r1p-accent) 8%, var(--r1p-surface));
  text-align: start;
}
.r1p-callout[data-variant="warning"] {
  border-inline-start-color: #B45309;
  background: color-mix(in srgb, #B45309 10%, var(--r1p-surface));
}
.r1p-callout[data-variant="success"] {
  border-inline-start-color: #15803D;
  background: color-mix(in srgb, #15803D 10%, var(--r1p-surface));
}
.r1p-callout[data-variant="info"] {
  border-inline-start-color: var(--r1p-secondary);
  background: color-mix(in srgb, var(--r1p-secondary) 6%, var(--r1p-surface));
}
.r1p-callout-icon { flex: 0 0 auto; margin-top: 2px; color: var(--r1p-accent); }
.r1p-callout[data-variant="warning"] .r1p-callout-icon { color: #B45309; }
.r1p-callout[data-variant="success"] .r1p-callout-icon { color: #15803D; }
.r1p-callout[data-variant="info"] .r1p-callout-icon { color: var(--r1p-secondary); }
.r1p-callout-content { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.r1p-callout-label { font-size: 14px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--r1p-text); }
.r1p-callout-message { font-size: 16px; line-height: 1.45; color: var(--r1p-text); }

/* Container-query narrow collapse */
@container r1stage (max-width: 640px) {
  .r1p-flow { flex-direction: column; }
  .r1p-flow-arrow { transform: rotate(90deg); }
  .r1p-table th, .r1p-table td { padding-block: 6px; padding-inline: 8px; }
}

/* Navigation Controls */
.r1p-controls {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  border-top: 1px solid var(--r1p-border);
  background: var(--r1p-surface);
}
.r1p-nav-btn {
  appearance: none;
  border: 1px solid var(--r1p-border);
  background: var(--r1p-surface);
  color: var(--r1p-text);
  border-radius: 8px;
  padding: 7px 14px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: background-color 140ms ease, border-color 140ms ease;
}
.r1p-nav-btn:hover:not(:disabled) {
  background: color-mix(in srgb, var(--r1p-accent) 10%, var(--r1p-surface));
  border-color: var(--r1p-accent);
}
.r1p-nav-btn:focus-visible {
  outline: 2px solid var(--r1p-accent);
  outline-offset: 2px;
}
.r1p-nav-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.r1p-counter {
  font-size: 14px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--r1p-muted);
}
.r1p-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (prefers-reduced-motion: reduce) {
  .r1p-nav-btn { transition: none; }
}
`;
}
