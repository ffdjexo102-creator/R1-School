/**
 * Mobile Web-parity renderer for canonical v3 `PresentationElement[]`.
 *
 * Mirrors Web `src/lib/presentations/html-mapping.ts`, `ElementView.tsx`, and
 * `icons.ts` so every element kind (typography, custom HTML blocks, SVG
 * polygons, all 5 chart families, tables with status pills, timelines,
 * flowcharts, diagram connectors/nodes, architectural image-slot SVGs,
 * cropped images, gradients, shadows, and stat cards) renders identically
 * inside Android's `.r1-stage` WebView without modifying any Web code.
 */

import type { DeckTheme, PresentationElement, Slide } from './deck-api';

export const SLIDE_STAGE_WIDTH = 1280;
export const SLIDE_STAGE_HEIGHT = 720;

const DISPLAY_KINDS = new Set(['heading', 'slide-title', 'quote', 'metric', 'subheading']);

const ANDROID_SERIF_TAIL = "'Noto Serif', 'Droid Serif', Charter, Georgia, serif";

const KNOWN_SERIF_HINTS = [
  'serif',
  'charter',
  'georgia',
  'cambria',
  'times',
  'garamond',
  'palatino',
  'baskerville',
  'playfair',
  'merriweather',
  'lora',
  'crimson',
  'sitka',
  'book antiqua',
  'noto serif',
  'droid serif',
];

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeCssValue(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.replace(/<\/style/gi, '<\\/style').replace(/[{};<>]/g, '').trim();
  return trimmed || fallback;
}

/** True when a font-family string designates a serif face (never sans-serif). */
export function isSerifFontFamily(fontFamily?: string | null): boolean {
  if (!fontFamily) return false;
  const lower = fontFamily.toLowerCase();
  if (lower.includes('sans-serif') && !lower.includes('noto serif') && !lower.includes('charter')) {
    return false;
  }
  return KNOWN_SERIF_HINTS.some((hint) => lower.includes(hint));
}

/**
 * Ensure Android Chromium WebView has a real installed serif fallback
 * (`Noto Serif`, `Droid Serif`) in serif font stacks instead of falling back
 * to Roboto sans-serif when Charter/Georgia are absent on Android AOSP.
 */
export function enhanceSerifStack(fontFamily: string): string {
  const clean = sanitizeCssValue(fontFamily, '');
  if (!clean) return ANDROID_SERIF_TAIL;
  if (!isSerifFontFamily(clean)) return clean;
  if (/noto serif/i.test(clean) && /droid serif/i.test(clean)) return clean;
  // Preserve author choices first, append Android serif system fonts cleanly.
  const withoutTrailingSerif = clean.replace(/,\s*serif\s*$/i, '').trim();
  return `${withoutTrailingSerif}, 'Noto Serif', 'Droid Serif', Georgia, serif`;
}

export function resolveElementUrl(raw: unknown, baseUrl?: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 4096) return null;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/["'()\\\r\n<>]/g, '');
  }
  if (/^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=\s]+$/i.test(trimmed)) {
    return trimmed.replace(/["'()\\\r\n<>]/g, '');
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    const cleanPath = trimmed.replace(/["'()\\\r\n<>]/g, '');
    if (baseUrl && /^https?:\/\//i.test(baseUrl)) {
      return `${baseUrl.replace(/\/+$/, '')}${cleanPath}`;
    }
    return cleanPath;
  }
  return null;
}

/** Returns true when a slide element requires the WebView surface for Web parity. */
export function isRichWebViewElement(el: PresentationElement | null | undefined): boolean {
  if (!el || el.hidden) return false;
  const kind = el.kind;
  if (
    kind === 'html' ||
    kind === 'polygon' ||
    kind === 'bar-chart' ||
    kind === 'line-chart' ||
    kind === 'area-chart' ||
    kind === 'pie-chart' ||
    kind === 'donut-chart' ||
    kind === 'table' ||
    kind === 'timeline' ||
    kind === 'flowchart' ||
    kind === 'diagram-connector' ||
    kind === 'diagram-node' ||
    kind === 'stat-card' ||
    kind === 'callout' ||
    kind === 'quote' ||
    kind === 'metric'
  ) {
    return true;
  }
  if (kind === 'image-slot') {
    const filledUrl = el.imageSlot?.status === 'filled' ? (el.imageSlot.imageUrl || el.imageUrl) : '';
    return !filledUrl;
  }
  if (kind === 'image' && Boolean(el.crop || el.imageSlot?.crop)) {
    return true;
  }
  if (typeof el.appearance?.fill === 'string' && /gradient\s*\(/i.test(el.appearance.fill)) {
    return true;
  }
  if (el.appearance?.shadow?.enabled) {
    return true;
  }
  return false;
}

/** Returns true if the slide should mount `<SlidePreview>` behind native interaction boxes. */
export function slideNeedsWebViewSurface(slide: Slide | null | undefined): boolean {
  if (!slide) return false;
  if (slide.source && (slide.source.html?.trim() || slide.source.js?.trim())) {
    return true;
  }
  const bg = slide.background;
  if (typeof bg === 'string' && /gradient\s*\(/i.test(bg)) {
    return true;
  }
  if (bg && typeof bg === 'object' && !Array.isArray(bg)) {
    if (typeof bg.fill === 'string' && /gradient\s*\(/i.test(bg.fill)) return true;
  }
  return Array.isArray(slide.elements) && slide.elements.some((el) => isRichWebViewElement(el));
}

// ─── Polygons (mirrors src/lib/presentations/geometry.ts) ────────────────────

export function clampPolygonSides(sides: unknown): number {
  const n = Math.floor(Number(sides));
  if (!Number.isFinite(n)) return 6;
  return Math.max(3, Math.min(12, n));
}

export function polygonPoints(sides: number, w = 100, h = 100): string {
  const n = clampPolygonSides(sides);
  const rx = Math.max(0, w / 2);
  const ry = Math.max(0, h / 2);
  const pts: string[] = [];
  for (let i = 0; i < n; i += 1) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    const x = Math.round((rx + rx * Math.cos(a)) * 100) / 100;
    const y = Math.round((ry + ry * Math.sin(a)) * 100) / 100;
    pts.push(`${x},${y}`);
  }
  return pts.join(' ');
}

// ─── Icons & image-slot architectural SVGs (mirrors src/lib/presentations/icons.ts) ───

const R1_ICON_PATHS: Record<string, string> = {
  chart: '<path d="M3 3v18h18"/><path d="M7 16v-4"/><path d="M12 16V8"/><path d="M17 16V5"/>',
  'trend-up': '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  cpu: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3"/><path d="M15 1v3"/><path d="M9 20v3"/><path d="M15 20v3"/><path d="M20 9h3"/><path d="M20 14h3"/><path d="M1 9h3"/><path d="M1 14h3"/>',
  globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  sparkles: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 3v4"/><path d="M21 5h-4"/>',
  'heart-pulse': '<path d="M19.5 12.572l-7.5 7.428-7.5-7.428A5 5 0 1 1 12 6.006a5 5 0 1 1 7.5 6.572"/><path d="M3 12h4l2-3 3 6 2-3h7"/>',
  rocket: '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/>',
  microscope: '<path d="M6 18h8"/><path d="M3 22h18"/><path d="M14 22a7 7 0 1 0 0-14h-1"/><path d="M9 14h2"/><path d="M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2Z"/>',
};

const KEYWORD_ICON_RULES: Array<[RegExp, string]> = [
  [/\b(health|medical|clinic|hospital|patient|diagnos|biotech|care)\b/i, 'heart-pulse'],
  [/\b(ai|neural|model|compute|chip|gpu|algorithm|agent|ml)\b/i, 'cpu'],
  [/\b(growth|revenue|market|cagr|tam|sam|scale|roi|forecast|arr)\b/i, 'trend-up'],
  [/\b(chart|metric|stat|data|analytics|score|percent|rate|completion)\b/i, 'chart'],
  [/\b(security|hipaa|gdpr|compliance|privacy|trust|protect|audit)\b/i, 'shield'],
  [/\b(speed|fast|latency|real[- ]time|instant|energy|power)\b/i, 'zap'],
  [/\b(users?|teams?|students?|doctors?|customers?|people|cohort)\b/i, 'users'],
  [/\b(global|world|country|region|scale|network|cloud)\b/i, 'globe'],
  [/\b(time|timeline|roadmap|q[1-4]|phase|month|year|schedule)\b/i, 'clock'],
  [/\b(stack|layer|platform|architecture|system|infra|module|courses?|curriculum)\b/i, 'layers'],
  [/\b(goal|target|milestone|mission|objective|accuracy|precision)\b/i, 'target'],
  [/\b(launch|deploy|ship|pilot|rollout)\b/i, 'rocket'],
  [/\b(lab|research|science|trial|experiment|discovery)\b/i, 'microscope'],
];

function inferIcon(text: string): string {
  for (const [re, name] of KEYWORD_ICON_RULES) {
    if (re.test(text)) return name;
  }
  return 'sparkles';
}

function renderIconSvg(name: string, size = 17): string {
  const path = R1_ICON_PATHS[name] ?? R1_ICON_PATHS.sparkles;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

export function renderSubjectIllustrationSvg(subject: string): string {
  const cleanSubject = String(subject ?? 'Visual illustration').trim() || 'Visual illustration';
  const icon = inferIcon(cleanSubject);
  const shortLabel = cleanSubject.length > 48 ? `${cleanSubject.slice(0, 45)}…` : cleanSubject;
  const gridLines: string[] = [];
  for (let x = 80; x < 640; x += 80) {
    gridLines.push(`<line x1="${x}" y1="0" x2="${x}" y2="360" stroke="#e2e8f0" stroke-width="1" stroke-opacity="0.55"/>`);
  }
  for (let y = 60; y < 360; y += 60) {
    gridLines.push(`<line x1="0" y1="${y}" x2="640" y2="${y}" stroke="#e2e8f0" stroke-width="1" stroke-opacity="0.55"/>`);
  }
  return (
    `<svg width="100%" height="100%" viewBox="0 0 640 360" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${escapeHtml(cleanSubject)}">` +
    `<rect x="0" y="0" width="640" height="360" rx="14" fill="var(--r1-surface, #f8fafc)"/>` +
    `${gridLines.join('')}` +
    `<circle cx="490" cy="96" r="118" fill="var(--r1-accent, #047857)" fill-opacity="0.08"/>` +
    `<circle cx="490" cy="96" r="76" fill="var(--r1-accent, #047857)" fill-opacity="0.12"/>` +
    `<circle cx="150" cy="260" r="88" fill="var(--r1-accent, #047857)" fill-opacity="0.07"/>` +
    `<path d="M96 250 C180 180, 260 220, 340 150 S480 120, 560 88" fill="none" stroke="var(--r1-accent, #047857)" stroke-width="3" stroke-opacity="0.45" stroke-dasharray="6 6"/>` +
    `<rect x="190" y="76" width="260" height="148" rx="18" fill="#ffffff" fill-opacity="0.92" stroke="var(--r1-line, #e2e8f0)" stroke-width="1.5"/>` +
    `<circle cx="320" cy="134" r="28" fill="var(--r1-accent, #047857)" fill-opacity="0.14"/>` +
    `<g transform="translate(306 120) scale(1.16)" fill="none" stroke="var(--r1-accent, #047857)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${R1_ICON_PATHS[icon] ?? R1_ICON_PATHS.sparkles}</g>` +
    `<text x="320" y="194" font-size="13" font-weight="600" text-anchor="middle" fill="var(--r1-text, #0f172a)">${escapeHtml(shortLabel)}</text>` +
    `<rect x="156" y="254" width="328" height="32" rx="16" fill="#ffffff" fill-opacity="0.92" stroke="var(--r1-line, #e2e8f0)" stroke-width="1"/>` +
    `<text x="320" y="274" font-size="12" font-weight="600" text-anchor="middle" fill="var(--r1-muted, #64748b)">VISUAL CONCEPT</text>` +
    `</svg>`
  );
}

// ─── Timeline & Flowchart deterministic layout (mirrors src/lib/presentations/compose.ts) ───

function layoutTimeline(
  events: Array<{ id?: string; label?: string; date?: string; description?: string }>,
  bounds: { w: number; h: number },
  horizontal: boolean,
) {
  const n = Math.max(1, events.length);
  const padX = 70;
  const padY = 46;
  if (horizontal) {
    const y = bounds.h / 2;
    const x0 = padX;
    const x1 = bounds.w - padX;
    return {
      axis: { x1: x0, y1: y, x2: x1, y2: y },
      nodes: events.map((e, i) => ({
        id: e.id || `ev-${i}`,
        label: e.label || '',
        date: e.date || '',
        description: e.description || '',
        x: n === 1 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (n - 1),
        y,
      })),
    };
  }
  const x = bounds.w / 2;
  const y0 = padY;
  const y1 = bounds.h - padY;
  return {
    axis: { x1: x, y1: y0, x2: x, y2: y1 },
    nodes: events.map((e, i) => ({
      id: e.id || `ev-${i}`,
      label: e.label || '',
      date: e.date || '',
      description: e.description || '',
      x,
      y: n === 1 ? (y0 + y1) / 2 : y0 + ((y1 - y0) * i) / (n - 1),
    })),
  };
}

function layoutFlowchart(
  nodesIn: Array<{ id: string; label: string }>,
  edgesIn: Array<{ id?: string; from: string; to: string; label?: string }>,
  bounds: { w: number; h: number },
) {
  const incoming = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const n of nodesIn) {
    incoming.set(n.id, 0);
    adj.set(n.id, []);
  }
  for (const e of edgesIn) {
    if (!adj.has(e.from) || !incoming.has(e.to)) continue;
    adj.get(e.from)!.push(e.to);
    incoming.set(e.to, (incoming.get(e.to) ?? 0) + 1);
  }
  const depth = new Map<string, number>();
  const queue = nodesIn.filter((n) => (incoming.get(n.id) ?? 0) === 0).map((n) => n.id);
  queue.forEach((id) => depth.set(id, 0));
  const seen = new Set(queue);
  while (queue.length > 0) {
    const id = queue.shift()!;
    for (const next of adj.get(id) ?? []) {
      const d = Math.max(depth.get(next) ?? 0, (depth.get(id) ?? 0) + 1);
      depth.set(next, d);
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  const maxD = Math.max(0, ...depth.values());
  nodesIn.forEach((n) => {
    if (!depth.has(n.id)) depth.set(n.id, maxD + 1);
  });

  const layers = new Map<number, typeof nodesIn>();
  for (const n of nodesIn) {
    const d = depth.get(n.id) ?? 0;
    const list = layers.get(d) ?? [];
    list.push(n);
    layers.set(d, list);
  }
  const sorted = [...layers.entries()].sort((a, b) => a[0] - b[0]);
  const cols = Math.max(1, sorted.length);
  const nodeW = Math.min(200, (bounds.w - 40) / cols - 24);
  const nodeH = 64;
  const placed: Array<{ id: string; label: string; x: number; y: number; w: number; h: number }> = [];
  const byId = new Map<string, (typeof placed)[number]>();
  sorted.forEach(([, members], ci) => {
    const cx = ((ci + 0.5) / cols) * bounds.w;
    members.forEach((m, ri) => {
      const cy = ((ri + 0.5) / members.length) * bounds.h;
      const node = { id: m.id, label: m.label, x: cx - nodeW / 2, y: cy - nodeH / 2, w: nodeW, h: nodeH };
      placed.push(node);
      byId.set(m.id, node);
    });
  });
  const edges = edgesIn
    .map((e, i) => {
      const a = byId.get(e.from);
      const b = byId.get(e.to);
      if (!a || !b) return null;
      return {
        id: e.id || `edge-${i}`,
        label: e.label ?? '',
        x1: a.x + a.w,
        y1: a.y + a.h / 2,
        x2: b.x,
        y2: b.y + b.h / 2,
      };
    })
    .filter((e): e is NonNullable<typeof e> => e !== null);
  return { nodes: placed, edges };
}

// ─── Charts (mirrors src/lib/presentations/html-mapping.ts) ──────────────────

const CHART_COLORS = ['#1d4ed8', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#64748b'];
const CHART_SVG_ATTRS = 'width="100%" height="100%" preserveAspectRatio="xMidYMid meet"';

function formatChartTick(v: number): string {
  if (!Number.isFinite(v)) return '';
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (Math.abs(v) >= 10_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

export function renderChartSvg(el: Record<string, unknown>): string {
  const rawData = (el.chartData && typeof el.chartData === 'object' ? el.chartData : {}) as {
    labels?: unknown[];
    series?: Array<{ name?: string; values?: number[]; color?: string }>;
  };
  const labels = Array.isArray(rawData.labels) ? rawData.labels.map((l) => String(l ?? '')) : [];
  const seriesRaw = Array.isArray(rawData.series) ? rawData.series : [];
  const W = 560;
  const H = 320;
  const first = seriesRaw[0];
  if (!first || !Array.isArray(first.values) || first.values.length === 0) {
    return `<svg ${CHART_SVG_ATTRS} viewBox="0 0 ${W} ${H}" role="img" aria-label="Empty chart"></svg>`;
  }

  const kind = String(el.kind ?? 'bar-chart');
  if (kind === 'pie-chart' || kind === 'donut-chart') {
    const vals = first.values.map((v) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0));
    const total = vals.reduce((a, b) => a + b, 0) || 1;
    let acc = 0;
    const hasLegend = labels.length > 0 && labels.length <= 6;
    const cx = hasLegend ? 168 : W / 2;
    const cy = H / 2;
    const r = 116;
    const inner = kind === 'donut-chart' ? 66 : 0;
    const slices = vals.map((v, i) => {
      const a0 = (acc / total) * Math.PI * 2 - Math.PI / 2;
      acc += v;
      const a1 = (acc / total) * Math.PI * 2 - Math.PI / 2;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const x0 = cx + r * Math.cos(a0);
      const y0 = cy + r * Math.sin(a0);
      const x1 = cx + r * Math.cos(a1);
      const y1 = cy + r * Math.sin(a1);
      const color = escapeHtml(first.color ?? CHART_COLORS[i % CHART_COLORS.length]);
      if (inner > 0) {
        const ix0 = cx + inner * Math.cos(a1);
        const iy0 = cy + inner * Math.sin(a1);
        const ix1 = cx + inner * Math.cos(a0);
        const iy1 = cy + inner * Math.sin(a0);
        return `<path d="M${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1} L${ix0},${iy0} A${inner},${inner} 0 ${large} 0 ${ix1},${iy1} Z" fill="${color}" stroke="#ffffff" stroke-width="2"><title>${escapeHtml(labels[i] ?? '')}: ${v}</title></path>`;
      }
      return `<path d="M${cx},${cy} L${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1} Z" fill="${color}" stroke="#ffffff" stroke-width="2"><title>${escapeHtml(labels[i] ?? '')}: ${v}</title></path>`;
    });
    const centerLabel =
      inner > 0
        ? `<text x="${cx}" y="${cy - 2}" font-size="24" font-weight="700" text-anchor="middle" fill="#0f172a">${escapeHtml(formatChartTick(total))}</text>` +
          `<text x="${cx}" y="${cy + 18}" font-size="12" font-weight="600" text-anchor="middle" fill="#64748b">${escapeHtml(first.name || 'Total')}</text>`
        : '';
    const legendItems = hasLegend
      ? vals
          .map((v, i) => {
            const ly = 64 + i * 38;
            const color = escapeHtml(first.color ?? CHART_COLORS[i % CHART_COLORS.length]);
            const pct = Math.round((v / total) * 100);
            return `<g><rect x="330" y="${ly}" width="12" height="12" rx="3" fill="${color}"/><text x="350" y="${ly + 11}" font-size="13" font-weight="600" fill="#334155">${escapeHtml(labels[i] ?? '')}</text><text x="536" y="${ly + 11}" font-size="13" font-weight="700" text-anchor="end" fill="#0f172a">${pct}%</text></g>`;
          })
          .join('')
      : '';
    return `<svg ${CHART_SVG_ATTRS} viewBox="0 0 ${W} ${H}" role="img" aria-label="Chart">${slices.join('')}${centerLabel}${legendItems}</svg>`;
  }

  const allSeries = (seriesRaw.length > 1 ? seriesRaw : [first]).map((s, idx) => ({
    name: s?.name ?? `Series ${idx + 1}`,
    values: Array.isArray(s?.values) ? s.values.map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0)) : [],
    color: s?.color,
  }));
  const meta = (el.metadata && typeof el.metadata === 'object' ? el.metadata : {}) as Record<string, unknown>;
  const stacked = meta.stacked === true;
  const padL = 52;
  const padB = 34;
  const padT = allSeries.length > 1 ? 46 : 30;
  const iw = W - padL - 20;
  const ih = H - padT - padB;
  const n = Math.max(1, ...allSeries.map((s) => s.values.length));
  const max = Math.max(
    ...allSeries.map((s) => (stacked ? s.values.reduce((a, b) => a + b, 0) : Math.max(...s.values, 0))),
    1,
  );
  const ys = (v: number) => padT + ih - (v / max) * ih;
  const xs = (i: number) => padL + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const colors = allSeries.map((s, i) => escapeHtml(s.color ?? CHART_COLORS[i % CHART_COLORS.length]));

  const gridLines = [0, 0.5, 1]
    .map((frac) => {
      const val = max * frac;
      const gy = ys(val);
      const dash = frac === 0 ? '' : ' stroke-dasharray="4 4"';
      const stroke = frac === 0 ? '#cbd5e1' : '#e2e8f0';
      return (
        `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${padL + iw}" y2="${gy.toFixed(1)}" stroke="${stroke}" stroke-width="1"${dash}/>` +
        `<text x="${padL - 8}" y="${(gy + 4).toFixed(1)}" font-size="12" text-anchor="end" fill="#64748b">${escapeHtml(formatChartTick(val))}</text>`
      );
    })
    .join('');

  let body = '';
  const slot = iw / Math.max(1, n);
  if (kind === 'bar-chart') {
    const groupW = slot * 0.72;
    const gap = allSeries.length > 1 && !stacked ? 3 : 0;
    const bw = stacked ? Math.max(8, groupW) : Math.max(6, (groupW - gap * (allSeries.length - 1)) / allSeries.length);
    const showValLabels = !stacked && n <= 8 && allSeries.length <= 2;
    body = allSeries
      .map((s, si) => {
        let acc = 0;
        return s.values
          .map((v, i) => {
            const base = stacked ? acc : 0;
            if (stacked) acc += v;
            const totalGroupW = stacked ? bw : bw * allSeries.length + gap * (allSeries.length - 1);
            const x = stacked
              ? padL + slot * i + (slot - totalGroupW) / 2
              : padL + slot * i + (slot - totalGroupW) / 2 + si * (bw + gap);
            const y = ys(base + v);
            const hh = Math.max(0, ys(base) - y);
            const rx = stacked ? 0 : 4;
            const valText =
              showValLabels && v > 0 && y > 22
                ? `<text x="${(x + bw / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" font-size="12" font-weight="600" text-anchor="middle" fill="#475569">${escapeHtml(formatChartTick(v))}</text>`
                : '';
            return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${hh.toFixed(1)}" rx="${rx}" fill="${colors[si]}"><title>${escapeHtml(s.name)} ${escapeHtml(labels[i] ?? '')}: ${v}</title></rect>${valText}`;
          })
          .join('');
      })
      .join('');
  } else if (kind === 'area-chart') {
    body = allSeries
      .map((s, si) => {
        const pts = s.values.map((v, i) => `${xs(i).toFixed(1)},${ys(v).toFixed(1)}`).join(' ');
        return (
          `<polygon points="${padL},${padT + ih} ${pts} ${padL + iw},${padT + ih}" fill="${colors[si]}" opacity="0.22"/>` +
          `<polyline points="${pts}" fill="none" stroke="${colors[si]}" stroke-width="2.5"/>` +
          s.values
            .map((v, i) => `<circle cx="${xs(i).toFixed(1)}" cy="${ys(v).toFixed(1)}" r="4" fill="${colors[si]}"/>`)
            .join('')
        );
      })
      .join('');
  } else {
    body = allSeries
      .map((s, si) => {
        const pts = s.values.map((v, i) => `${xs(i).toFixed(1)},${ys(v).toFixed(1)}`).join(' ');
        return (
          `<polyline points="${pts}" fill="none" stroke="${colors[si]}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>` +
          s.values
            .map((v, i) => `<circle cx="${xs(i).toFixed(1)}" cy="${ys(v).toFixed(1)}" r="4.5" fill="${colors[si]}" stroke="#ffffff" stroke-width="1.5"/>`)
            .join('')
        );
      })
      .join('');
  }

  const labelX = (i: number) => (kind === 'bar-chart' ? padL + slot * (i + 0.5) : xs(i));
  const labelsSvg = labels
    .map((l, i) => `<text x="${labelX(i).toFixed(1)}" y="${H - 10}" font-size="12" font-weight="500" text-anchor="middle" fill="#64748b">${escapeHtml(l)}</text>`)
    .join('');
  const legendStep = Math.min(140, Math.max(96, Math.floor(iw / Math.max(1, allSeries.length))));
  const legend =
    allSeries.length > 1
      ? allSeries
          .map((s, i) => `<g><rect x="${padL + i * legendStep}" y="4" width="11" height="11" rx="3" fill="${colors[i]}"/><text x="${padL + i * legendStep + 16}" y="14" font-size="12" font-weight="600" fill="#334155">${escapeHtml(s.name)}</text></g>`)
          .join('')
      : '';
  return `<svg ${CHART_SVG_ATTRS} viewBox="0 0 ${W} ${H}" role="img" aria-label="Chart">${legend}${gridLines}${body}${labelsSvg}</svg>`;
}

// ─── Text & Structured Element Helpers ───────────────────────────────────────

interface RawRun {
  text?: unknown;
  bold?: unknown;
  weight?: unknown;
  italic?: unknown;
  underline?: unknown;
  fontSize?: unknown;
  fontFamily?: unknown;
  color?: unknown;
}

interface RawParagraph {
  id?: unknown;
  align?: unknown;
  spaceAfter?: unknown;
  runs?: unknown;
}

function resolveAlignment(textObj: Record<string, unknown>, para?: RawParagraph): string {
  const align = textObj.alignment;
  if (align === 'center' || align === 'justify') return align;
  if (align === 'end') return 'end';
  if (align === 'start') return 'start';
  if (para?.align === 'left') return 'left';
  if (para?.align === 'right') return 'right';
  if (para?.align === 'center' || para?.align === 'justify') return para.align;
  return 'start';
}

function renderRunSpan(run: RawRun, kind: string): string {
  const txt = escapeHtml(run?.text ?? '');
  if (!txt) return '';
  const styles: string[] = [];
  if (Number.isFinite(Number(run?.fontSize))) {
    styles.push(`font-size:${Math.max(8, Math.min(240, Number(run.fontSize)))}px`);
  }
  if (typeof run?.color === 'string' && run.color.trim()) {
    styles.push(`color:${sanitizeCssValue(run.color, 'var(--r1-text)')}`);
  }
  if (typeof run?.fontFamily === 'string' && run.fontFamily.trim()) {
    styles.push(`font-family:${enhanceSerifStack(run.fontFamily)}`);
  } else if (DISPLAY_KINDS.has(kind)) {
    styles.push('font-family:var(--r1-font-display, Charter, Georgia, serif)');
  }
  if (run?.weight === 'bold' || run?.bold) styles.push('font-weight:700');
  if (run?.italic) styles.push('font-style:italic');
  if (run?.underline) styles.push('text-decoration:underline');
  return `<span${styles.length ? ` style="${styles.join(';')}"` : ''}>${txt}</span>`;
}

export function renderTextElementInnerHtml(kind: string, textObj: Record<string, unknown>): string {
  const paragraphs = Array.isArray(textObj.paragraphs) ? (textObj.paragraphs as RawParagraph[]) : [];
  const lineHeight = Number.isFinite(Number(textObj.lineHeight)) ? Number(textObj.lineHeight) : 1.25;
  const letterSpacing = Number.isFinite(Number(textObj.letterSpacing)) ? Number(textObj.letterSpacing) : 0;
  const overflow = textObj.overflow === 'hidden' ? 'hidden' : 'visible';
  const align = resolveAlignment(textObj, paragraphs[0]);
  const baseStyle = `text-align:${align};line-height:${lineHeight};letter-spacing:${letterSpacing}px;width:100%;height:100%;overflow:${overflow};white-space:pre-wrap;overflow-wrap:break-word;margin:0;`;

  if (kind === 'list' || kind === 'numbered-list') {
    const tag = kind === 'numbered-list' ? 'ol' : 'ul';
    const items = paragraphs
      .map((p) => {
        const runs = Array.isArray(p?.runs) ? (p.runs as RawRun[]) : [];
        const mb = Number.isFinite(Number(p?.spaceAfter)) && Number(p.spaceAfter) > 0 ? ` style="margin-bottom:${Number(p.spaceAfter)}px"` : '';
        return `<li${mb}>${runs.map((r) => renderRunSpan(r, kind)).join('') || '&nbsp;'}</li>`;
      })
      .join('');
    return `<${tag} dir="auto" style="${baseStyle}padding-inline-start:24px;">${items}</${tag}>`;
  }

  const paraHtml = paragraphs
    .map((p) => {
      const runs = Array.isArray(p?.runs) ? (p.runs as RawRun[]) : [];
      const pAlign = p?.align
        ? resolveAlignment({}, p)
        : undefined;
      const mb = Number.isFinite(Number(p?.spaceAfter)) ? Number(p.spaceAfter) : 0;
      const spanStyle = `display:block;${pAlign ? `text-align:${pAlign};` : ''}${mb ? `margin-bottom:${mb}px;` : ''}`;
      const body = runs.map((r) => renderRunSpan(r, kind)).join('') || '&nbsp;';
      return `<span style="${spanStyle}">${body}</span>`;
    })
    .join('');

  switch (kind) {
    case 'heading':
    case 'slide-title':
      return `<h1 dir="auto" style="${baseStyle}font-family:var(--r1-font-display, ${ANDROID_SERIF_TAIL});">${paraHtml}</h1>`;
    case 'subheading':
      return `<h2 dir="auto" style="${baseStyle}font-family:var(--r1-font-display, ${ANDROID_SERIF_TAIL});">${paraHtml}</h2>`;
    case 'caption':
    case 'label':
    case 'citation':
    case 'page-number':
      return `<h3 dir="auto" style="${baseStyle}">${paraHtml}</h3>`;
    case 'quote':
      return `<blockquote dir="auto" style="${baseStyle}font-family:var(--r1-font-display, ${ANDROID_SERIF_TAIL});">${paraHtml}</blockquote>`;
    default:
      return `<p dir="auto" style="${baseStyle}">${paraHtml}</p>`;
  }
}

function renderCroppedImageHtml(el: Record<string, unknown>, src: string, alt: string): string {
  const imageSlot = (el.imageSlot && typeof el.imageSlot === 'object' ? el.imageSlot : {}) as Record<string, unknown>;
  const fit = (el.fit ?? imageSlot.fit ?? 'fill') === 'fit' ? 'contain' : 'cover';
  const focalX = Number.isFinite(Number(el.focalX ?? imageSlot.focalX)) ? Math.min(1, Math.max(0, Number(el.focalX ?? imageSlot.focalX))) : 0.5;
  const focalY = Number.isFinite(Number(el.focalY ?? imageSlot.focalY)) ? Math.min(1, Math.max(0, Number(el.focalY ?? imageSlot.focalY))) : 0.5;
  const cropRaw = (el.crop ?? imageSlot.crop) as { x?: number; y?: number; w?: number; h?: number; zoom?: number } | undefined;
  const url = escapeHtml(src).replace(/"/g, '%22');

  if (!cropRaw || typeof cropRaw !== 'object') {
    return `<img src="${url}" alt="${escapeHtml(alt)}" style="width:100%;height:100%;object-fit:${fit};object-position:${focalX * 100}% ${focalY * 100}%;display:block;" />`;
  }
  const zoom = Number.isFinite(Number(cropRaw.zoom)) && Number(cropRaw.zoom) > 0 ? Number(cropRaw.zoom) : 1;
  const cw = Number.isFinite(Number(cropRaw.w)) ? Number(cropRaw.w) : 1;
  const ch = Number.isFinite(Number(cropRaw.h)) ? Number(cropRaw.h) : 1;
  const cx = Number.isFinite(Number(cropRaw.x)) ? Number(cropRaw.x) : 0;
  const cy = Number.isFinite(Number(cropRaw.y)) ? Number(cropRaw.y) : 0;
  const ew = Math.max(0.05, Math.min(1, cw / zoom));
  const eh = Math.max(0.05, Math.min(1, ch / zoom));
  const ecx = cx + (cw - ew) / 2;
  const ecy = cy + (ch - eh) / 2;
  const px = ew >= 1 ? 50 : (ecx / (1 - ew)) * 100;
  const py = eh >= 1 ? 50 : (ecy / (1 - eh)) * 100;
  return `<div role="img" aria-label="${escapeHtml(alt)}" style="width:100%;height:100%;background-image:url(&quot;${url}&quot;);background-size:${100 / ew}% ${100 / eh}%;background-position:${px}% ${py}%;background-repeat:no-repeat;"></div>`;
}

function statusPillHtml(text: string): string | null {
  const trimmed = text.trim();
  const key = trimmed.toLowerCase();
  const styles: Record<string, { bg: string; fg: string; border: string }> = {
    high: { bg: '#fee2e2', fg: '#991b1b', border: '#fecaca' },
    critical: { bg: '#fee2e2', fg: '#991b1b', border: '#fecaca' },
    fail: { bg: '#fee2e2', fg: '#991b1b', border: '#fecaca' },
    no: { bg: '#f1f5f9', fg: '#475569', border: '#cbd5e1' },
    medium: { bg: '#fef3c7', fg: '#92400e', border: '#fde68a' },
    moderate: { bg: '#fef3c7', fg: '#92400e', border: '#fde68a' },
    low: { bg: '#dcfce7', fg: '#166534', border: '#bbf7d0' },
    pass: { bg: '#dcfce7', fg: '#166534', border: '#bbf7d0' },
    yes: { bg: '#dcfce7', fg: '#166534', border: '#bbf7d0' },
    active: { bg: '#dcfce7', fg: '#166534', border: '#bbf7d0' },
    done: { bg: '#dcfce7', fg: '#166534', border: '#bbf7d0' },
  };
  const s = styles[key];
  if (!s) return null;
  return `<span style="display:inline-block;padding:3px 10px;border-radius:999px;font-size:13px;font-weight:700;background:${s.bg};color:${s.fg};border:1px solid ${s.border};line-height:1.25;">${escapeHtml(trimmed)}</span>`;
}

function renderTableElementHtml(el: Record<string, unknown>): string {
  const t = (el.tableData && typeof el.tableData === 'object' ? el.tableData : {}) as {
    headers?: unknown[];
    rows?: unknown[][];
    style?: Record<string, unknown>;
    cells?: Record<string, { background?: string; color?: string }>;
  };
  const headers = Array.isArray(t.headers) ? t.headers.map((h) => String(h ?? '')) : [];
  const rows = Array.isArray(t.rows) ? t.rows.map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '')) : [])) : [];
  const style = (t.style && typeof t.style === 'object' ? t.style : {}) as Record<string, unknown>;
  const cells = (t.cells && typeof t.cells === 'object' ? t.cells : {}) as Record<string, { background?: string; color?: string }>;
  const hasExplicitBorder = style.borderColor !== undefined || style.borderWidth !== undefined;
  const bw = Number.isFinite(Number(style.borderWidth)) ? Number(style.borderWidth) : 1;
  const border = bw > 0 ? `${bw}px solid ${sanitizeCssValue(style.borderColor, '#d1d5db')}` : 'none';
  const fontSize = Number.isFinite(Number(style.fontSize)) ? Number(style.fontSize) : 15;

  const cellHtml = (header: boolean, row: number, col: number, value: string): string => {
    const key = `${header ? 0 : row + 1}:${col}`;
    const override = cells[key];
    const bgRaw = override?.background ?? (header ? style.headerBackground : style.background);
    const fgRaw = override?.color ?? (header ? style.headerColor : style.color);
    const bgVal = header
      ? (typeof bgRaw === 'string' ? sanitizeCssValue(bgRaw, 'var(--r1-diagram-surface, #f8fafc)') : 'var(--r1-diagram-surface, #f8fafc)')
      : (typeof bgRaw === 'string' ? sanitizeCssValue(bgRaw, '') : row % 2 === 1 ? 'rgba(148,163,184,0.06)' : '');
    const fg = typeof fgRaw === 'string' ? `color:${sanitizeCssValue(fgRaw, 'var(--r1-text)')};` : '';
    const bg = bgVal ? `background:${bgVal};` : '';
    const borderCss = hasExplicitBorder
      ? `border:${border};`
      : header
        ? 'border:none;border-bottom:2px solid var(--r1-diagram-accent, #047857);'
        : 'border:none;border-bottom:1px solid var(--r1-diagram-line, #e2e8f0);';
    const inner = !header && !override && !fg ? (statusPillHtml(value) ?? escapeHtml(value)) : escapeHtml(value);
    return header
      ? `<th dir="auto" style="${borderCss}padding:12px 16px;text-align:start;font-size:${Math.max(13, fontSize - 2)}px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;${bg}${fg}">${inner}</th>`
      : `<td dir="auto" style="${borderCss}padding:12px 16px;text-align:start;font-size:${fontSize}px;${bg}${fg}">${inner}</td>`;
  };

  return (
    `<table style="border-collapse:collapse;width:100%;">` +
    `<thead><tr>${headers.map((h, i) => cellHtml(true, 0, i, h)).join('')}</tr></thead>` +
    `<tbody>${rows.map((r, i) => `<tr>${r.map((c, j) => cellHtml(false, i, j, c)).join('')}</tr>`).join('')}</tbody>` +
    `</table>`
  );
}

function renderStatCardInnerHtml(el: Record<string, unknown>, appearance: Record<string, unknown>): string {
  const txt = (el.text && typeof el.text === 'object' ? el.text : {}) as Record<string, unknown>;
  const paragraphs = Array.isArray(txt.paragraphs) ? (txt.paragraphs as RawParagraph[]) : [];
  const lines = paragraphs
    .flatMap((p) => {
      const runs = Array.isArray(p?.runs) ? (p.runs as RawRun[]) : [];
      const joined = runs.map((r) => String(r?.text ?? '')).join('');
      const firstRun = runs[0];
      return joined.split('\n').map((line) => ({
        text: line.trim(),
        fontSize: Number.isFinite(Number(firstRun?.fontSize)) ? Number(firstRun.fontSize) : undefined,
        color: typeof firstRun?.color === 'string' ? firstRun.color : undefined,
      }));
    })
    .filter((l) => l.text.length > 0);

  const fill = typeof appearance.fill === 'string' ? sanitizeCssValue(appearance.fill, 'var(--r1-diagram-surface, #ffffff)') : 'var(--r1-diagram-surface, #ffffff)';
  const stroke =
    typeof appearance.stroke === 'string' && Number(appearance.strokeWidth ?? 0) > 0
      ? `${Number(appearance.strokeWidth)}px solid ${sanitizeCssValue(appearance.stroke, '#e2e8f0')}`
      : '1px solid var(--r1-diagram-line, #e2e8f0)';
  const radius = Number.isFinite(Number(appearance.radius)) ? Number(appearance.radius) : 16;
  const shellStyle = `position:relative;width:100%;height:100%;padding:24px 26px;background:${fill};border:${stroke};border-radius:${radius}px;box-shadow:0 12px 28px -12px rgba(15,23,42,0.14);display:flex;flex-direction:column;justify-content:space-between;gap:8px;`;
  const accentBar = `<div style="position:absolute;top:0;left:22px;right:22px;height:4px;border-radius:0 0 4px 4px;background:var(--r1-diagram-accent, #047857);"></div>`;
  const iconBadge = `<div style="position:absolute;top:20px;right:20px;width:32px;height:32px;border-radius:10px;background:rgba(16,185,129,0.1);color:var(--r1-diagram-accent, #047857);display:flex;align-items:center;justify-content:center;">${renderIconSvg(inferIcon(lines.map((l) => l.text).join(' ')), 17)}</div>`;

  if (lines.length >= 2 && (lines[0].fontSize ?? 24) <= 44) {
    const valSize = Math.max(lines[0].fontSize ?? 48, 44);
    const valColor = lines[0].color ? sanitizeCssValue(lines[0].color, 'var(--r1-diagram-text)') : 'var(--r1-diagram-text, #0f172a)';
    const lblSize = Math.max(lines[1].fontSize ?? 18, 16);
    const lblColor = lines[1].color ? sanitizeCssValue(lines[1].color, 'var(--r1-diagram-muted)') : 'var(--r1-diagram-muted, #475569)';
    const deltas = lines
      .slice(2)
      .map((d) => `<div style="font-size:13px;font-weight:700;color:var(--r1-diagram-accent, #047857);margin-top:2px;">${escapeHtml(d.text)}</div>`)
      .join('');
    return `<div style="${shellStyle}">${accentBar}${iconBadge}<div style="font-family:var(--r1-font-display, ${ANDROID_SERIF_TAIL});font-size:${valSize}px;font-weight:700;line-height:1.05;letter-spacing:-0.02em;color:${valColor};padding-right:38px;">${escapeHtml(lines[0].text)}</div><div><div style="font-size:${lblSize}px;font-weight:600;line-height:1.3;color:${lblColor};">${escapeHtml(lines[1].text)}</div>${deltas}</div></div>`;
  }
  return `<div style="${shellStyle}">${accentBar}${renderTextElementInnerHtml('stat-card', txt)}</div>`;
}

function sanitizeCustomCodeHtml(rawHtml: string): string {
  return String(rawHtml ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
}

function sanitizeCustomCodeCss(rawCss: string): string {
  return String(rawCss ?? '')
    .replace(/<\/style/gi, '<\\/style')
    .replace(/expression\s*\(|javascript\s*:|@import\b/gi, '');
}

export interface RenderElementsOptions {
  baseUrl?: string;
  filter?: (el: PresentationElement) => boolean;
}

export function renderStructuredElementsInnerHtml(
  elements: unknown[],
  options: RenderElementsOptions = {},
): string {
  const sorted = elements
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .filter((item) => item.hidden !== true)
    .filter((item) => (!options.filter ? true : options.filter(item as unknown as PresentationElement)))
    .slice()
    .sort((a, b) => Number(a.layerIndex ?? 0) - Number(b.layerIndex ?? 0));

  if (sorted.length === 0) return '';

  const nodes: string[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const el = sorted[i];
    const id = String(el.id ?? `el-${i}`);
    const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
    const kind = typeof el.kind === 'string' ? el.kind : 'paragraph';
    const x = Number.isFinite(Number(el.x)) ? Number(el.x) : 0;
    const y = Number.isFinite(Number(el.y)) ? Number(el.y) : 0;
    const w = Number.isFinite(Number(el.w)) ? Math.max(1, Number(el.w)) : 200;
    const h = Number.isFinite(Number(el.h)) ? Math.max(1, Number(el.h)) : 60;
    const zIndex = Number.isFinite(Number(el.layerIndex)) ? Number(el.layerIndex) : i;
    const rot = Number.isFinite(Number(el.rotation)) ? Number(el.rotation) : 0;
    const appearance = (el.appearance && typeof el.appearance === 'object' ? el.appearance : {}) as Record<string, unknown>;
    const meta = (el.metadata && typeof el.metadata === 'object' ? el.metadata : {}) as Record<string, unknown>;

    const transforms: string[] = [];
    if (rot) transforms.push(`rotate(${rot}deg)`);
    if (meta.flipX) transforms.push('scaleX(-1)');
    if (meta.flipY) transforms.push('scaleY(-1)');

    const shadow = appearance.shadow as { enabled?: boolean; offsetX?: number; offsetY?: number; blur?: number; color?: string } | undefined;
    const shadowCss =
      shadow && shadow.enabled && kind !== 'polygon' && kind !== 'stat-card'
        ? `box-shadow:${Number(shadow.offsetX ?? 0)}px ${Number(shadow.offsetY ?? 2)}px ${Number(shadow.blur ?? 8)}px ${sanitizeCssValue(shadow.color, 'rgba(0,0,0,0.18)')}`
        : '';

    const skipShellPaint =
      kind === 'line' ||
      kind === 'arrow' ||
      kind === 'divider' ||
      kind === 'diagram-connector' ||
      kind === 'polygon' ||
      kind === 'stat-card';

    const styleParts = [
      'position:absolute',
      `left:${x}px`,
      `top:${y}px`,
      `width:${w}px`,
      `height:${h}px`,
      `z-index:${zIndex}`,
      transforms.length ? `transform:${transforms.join(' ')}` : '',
      !skipShellPaint && typeof appearance.fill === 'string'
        ? `background:${sanitizeCssValue(appearance.fill, 'transparent')}`
        : '',
      !skipShellPaint && typeof appearance.stroke === 'string' && Number(appearance.strokeWidth ?? 0) > 0
        ? `border:${Math.min(40, Math.max(1, Number(appearance.strokeWidth)))}px solid ${sanitizeCssValue(appearance.stroke, 'transparent')}`
        : '',
      !skipShellPaint && Number.isFinite(Number(appearance.radius)) && kind !== 'circle' && kind !== 'ellipse'
        ? `border-radius:${Number(appearance.radius)}px`
        : '',
      Number.isFinite(Number(appearance.opacity))
        ? `opacity:${Math.min(1, Math.max(0, Number(appearance.opacity)))}`
        : '',
      shadowCss,
    ].filter(Boolean);

    let inner = '';
    const slotObj = (el.imageSlot && typeof el.imageSlot === 'object' ? el.imageSlot : {}) as Record<string, unknown>;
    const rawUrl = el.imageUrl ?? (kind === 'image-slot' && slotObj.status === 'filled' ? slotObj.imageUrl : undefined);
    const resolvedUrl = resolveElementUrl(rawUrl, options.baseUrl);

    if (kind === 'html') {
      const code = (el.code && typeof el.code === 'object' ? el.code : {}) as { html?: unknown; css?: unknown };
      styleParts.push('overflow:hidden');
      inner = `<style>${sanitizeCustomCodeCss(String(code.css ?? ''))}</style><div class="r1cc-${safeId}" data-r1cc style="width:100%;height:100%;">${sanitizeCustomCodeHtml(String(code.html ?? ''))}</div>`;
    } else if (kind === 'stat-card') {
      inner = renderStatCardInnerHtml(el, appearance);
    } else if (kind === 'polygon') {
      const sides = clampPolygonSides(appearance.sides ?? 6);
      const fill = sanitizeCssValue(appearance.fill, '#3b82f6');
      const sw = Number.isFinite(Number(appearance.strokeWidth)) ? Number(appearance.strokeWidth) : 2;
      const stroke = sanitizeCssValue(appearance.stroke, '#1e40af');
      const polyShadow =
        shadow && shadow.enabled
          ? `box-shadow:${Number(shadow.offsetX ?? 0)}px ${Number(shadow.offsetY ?? 2)}px ${Number(shadow.blur ?? 8)}px ${sanitizeCssValue(shadow.color, 'rgba(0,0,0,0.18)')};`
          : '';
      inner = `<div style="width:100%;height:100%;${polyShadow}"><svg viewBox="0 0 100 100" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true" style="overflow:visible;display:block;"><polygon points="${polygonPoints(sides)}" fill="${fill}" stroke="${sw > 0 ? stroke : 'none'}" stroke-width="${sw}" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg></div>`;
    } else if (kind === 'bar-chart' || kind === 'line-chart' || kind === 'pie-chart' || kind === 'donut-chart' || kind === 'area-chart') {
      inner = renderChartSvg(el);
    } else if (kind === 'table') {
      inner = renderTableElementHtml(el);
    } else if (kind === 'timeline') {
      const t = (el.timelineData && typeof el.timelineData === 'object' ? el.timelineData : {}) as {
        title?: string;
        events?: Array<{ id?: string; label?: string; date?: string; description?: string }>;
      };
      const horizontal = w >= h;
      const laid = layoutTimeline(Array.isArray(t.events) ? t.events : [], { w, h }, horizontal);
      const sx = (vx: number) => `${((vx / Math.max(1, w)) * 100).toFixed(2)}%`;
      const sy = (vy: number) => `${((vy / Math.max(1, h)) * 100).toFixed(2)}%`;
      const ACCENT = 'var(--r1-diagram-accent, #047857)';
      const MUTED = 'var(--r1-diagram-muted, #64748b)';
      const TEXT = 'var(--r1-diagram-text, #0f172a)';
      const SURFACE = 'var(--r1-diagram-surface, #ffffff)';
      const LINE = 'var(--r1-diagram-line, #e2e8f0)';
      const titleHtml = t.title ? `<div style="font-weight:700;font-size:${Math.max(16, Math.round(w * 0.024))}px;color:${TEXT};margin-bottom:8px;">${escapeHtml(t.title)}</div>` : '';
      const axisStyle = horizontal
        ? `left:${sx(Math.min(laid.axis.x1, laid.axis.x2))};top:${sy(laid.axis.y1)};width:${(((Math.abs(laid.axis.x2 - laid.axis.x1)) / Math.max(1, w)) * 100).toFixed(2)}%;height:3px;transform:translateY(-50%);`
        : `left:44px;top:${sy(Math.min(laid.axis.y1, laid.axis.y2))};height:${(((Math.abs(laid.axis.y2 - laid.axis.y1)) / Math.max(1, h)) * 100).toFixed(2)}%;width:3px;transform:translateX(-50%);`;
      const nodesHtml = laid.nodes
        .map((n, ni) => {
          const above = ni % 2 === 0;
          const cardW = Math.max(160, Math.min(240, Math.round((w / Math.max(1, laid.nodes.length)) * 0.92)));
          const cardShift = ni === 0 ? '-18%' : ni === laid.nodes.length - 1 ? '-82%' : '-50%';
          const descHtml = n.description ? `<div style="font-size:13px;line-height:1.35;color:${MUTED};margin-top:4px;">${escapeHtml(n.description)}</div>` : '';
          const dateHtml = n.date ? `<div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${ACCENT};margin-bottom:3px;">${escapeHtml(n.date)}</div>` : '';
          if (!horizontal) {
            return (
              `<div data-event-id="${escapeHtml(n.id)}" style="position:absolute;left:44px;top:${sy(n.y)};transform:translateY(-50%);display:flex;align-items:center;gap:16px;">` +
              `<div style="width:16px;height:16px;border-radius:50%;background:${ACCENT};border:3px solid ${SURFACE};box-shadow:0 0 0 2px ${ACCENT};transform:translateX(-50%);flex-shrink:0;"></div>` +
              `<div style="background:${SURFACE};border:1px solid ${LINE};border-radius:12px;padding:10px 14px;min-width:140px;">${dateHtml}<div style="font-weight:700;font-size:15px;color:${TEXT};">${escapeHtml(n.label)}</div>${descHtml}</div></div>`
            );
          }
          const stemPos = above ? 'bottom:9px;' : 'top:9px;';
          const cardPos = above ? 'bottom:28px;' : 'top:28px;';
          return (
            `<div data-event-id="${escapeHtml(n.id)}" style="position:absolute;left:${sx(n.x)};top:${sy(n.y)};">` +
            `<div style="position:absolute;left:0;top:0;width:16px;height:16px;border-radius:50%;background:${ACCENT};border:3px solid ${SURFACE};box-shadow:0 0 0 2px ${ACCENT};transform:translate(-50%,-50%);z-index:2;"></div>` +
            `<div style="position:absolute;left:0;${stemPos}width:2px;height:20px;background:${ACCENT};opacity:0.45;transform:translateX(-50%);"></div>` +
            `<div style="position:absolute;left:0;${cardPos}transform:translateX(${cardShift});width:${cardW}px;background:${SURFACE};border:1px solid ${LINE};border-radius:12px;padding:12px 14px;box-shadow:0 8px 20px -8px rgba(15,23,42,0.14);text-align:start;">` +
            `${dateHtml}<div style="font-weight:700;font-size:16px;line-height:1.25;color:${TEXT};">${escapeHtml(n.label)}</div>${descHtml}</div></div>`
          );
        })
        .join('');
      inner = `<div class="r1-timeline" style="position:relative;width:100%;height:100%;color:${TEXT};">${titleHtml}<div style="position:absolute;${axisStyle}background:${MUTED};border-radius:2px;opacity:0.45;"></div>${nodesHtml}</div>`;
    } else if (kind === 'flowchart') {
      const d = (el.diagramData && typeof el.diagramData === 'object' ? el.diagramData : {}) as {
        title?: string;
        nodes?: Array<{ id: string; label: string }>;
        edges?: Array<{ id?: string; from: string; to: string; label?: string }>;
      };
      const laid = layoutFlowchart(Array.isArray(d.nodes) ? d.nodes : [], Array.isArray(d.edges) ? d.edges : [], { w, h });
      const px = (vx: number) => `${((vx / Math.max(1, w)) * 100).toFixed(2)}%`;
      const py = (vy: number) => `${((vy / Math.max(1, h)) * 100).toFixed(2)}%`;
      const ACCENT = 'var(--r1-diagram-accent, #047857)';
      const TEXT = 'var(--r1-diagram-text, #0f172a)';
      const SURFACE = 'var(--r1-diagram-surface, #ffffff)';
      const MUTED = 'var(--r1-diagram-muted, #64748b)';
      const titleHtml = d.title ? `<div style="font-weight:700;font-size:${Math.max(16, Math.round(w * 0.024))}px;color:${TEXT};margin-bottom:6px;">${escapeHtml(d.title)}</div>` : '';
      const edgesSvg = laid.edges
        .map((e) => `<line x1="${px(e.x1)}" y1="${py(e.y1)}" x2="${px(e.x2)}" y2="${py(e.y2)}" stroke-width="2.5" marker-end="url(#fl-${escapeHtml(safeId)})" style="stroke:${ACCENT};opacity:0.8;" />`)
        .join('');
      const edgeLabels = laid.edges
        .filter((e) => e.label)
        .map((e) => `<div style="position:absolute;left:${px((e.x1 + e.x2) / 2)};top:${py((e.y1 + e.y2) / 2)};transform:translate(-50%,-50%);background:${SURFACE};color:${MUTED};font-size:12px;font-weight:600;padding:2px 8px;border-radius:999px;border:1px solid var(--r1-diagram-line, #e2e8f0);">${escapeHtml(e.label)}</div>`)
        .join('');
      const nodesHtml = laid.nodes
        .map((n, ni) => `<div data-node-id="${escapeHtml(n.id)}" style="position:absolute;left:${px(n.x)};top:${py(n.y)};width:${((n.w / Math.max(1, w)) * 100).toFixed(2)}%;height:${((n.h / Math.max(1, h)) * 100).toFixed(2)}%;background:${SURFACE};border:2px solid ${ACCENT};border-radius:12px;box-shadow:0 8px 20px -8px rgba(15,23,42,0.14);display:flex;align-items:center;justify-content:center;gap:8px;font-size:15px;font-weight:700;padding:8px 12px;text-align:center;color:${TEXT};"><span style="display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:6px;background:${ACCENT};color:#ffffff;font-size:12px;font-weight:700;flex-shrink:0;">${ni + 1}</span><span>${escapeHtml(n.label)}</span></div>`)
        .join('');
      inner = `<div class="r1-diagram" style="position:relative;width:100%;height:100%;color:${TEXT};">${titleHtml}<svg style="position:absolute;inset:0;width:100%;height:100%;overflow:visible;"><defs><marker id="fl-${escapeHtml(safeId)}" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="none" stroke-width="1.5" style="stroke:${ACCENT};" /></marker></defs>${edgesSvg}</svg>${edgeLabels}${nodesHtml}</div>`;
    } else if (kind === 'diagram-node') {
      styleParts.push('display:flex', 'align-items:center', 'justify-content:center', 'padding:8px');
      inner = `<div class="r1-node" style="width:100%;">${el.text && typeof el.text === 'object' ? renderTextElementInnerHtml('paragraph', el.text as Record<string, unknown>) : ''}</div>`;
    } else if (kind === 'circle' || kind === 'ellipse') {
      styleParts.push('border-radius:50%');
      inner = `<div class="r1-shape r1-${escapeHtml(kind)}" style="width:100%;height:100%;border-radius:50%;"></div>`;
    } else if (kind === 'line' || kind === 'arrow' || kind === 'divider' || kind === 'diagram-connector') {
      const stroke = sanitizeCssValue(appearance.stroke ?? appearance.fill, '#374151');
      const sw = Number.isFinite(Number(appearance.strokeWidth)) ? Math.max(1, Number(appearance.strokeWidth)) : 2;
      const withMarker = kind === 'arrow' || kind === 'diagram-connector';
      const svgH = Math.max(h, 4);
      const marker = withMarker
        ? `<defs><marker id="ah-${escapeHtml(safeId)}" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="none" stroke="${stroke}" stroke-width="1.5"/></marker></defs>`
        : '';
      inner = `<svg viewBox="0 0 ${w} ${svgH}" width="100%" height="100%" aria-hidden="true" style="overflow:visible;">${marker}<line x1="0" y1="${svgH / 2}" x2="${w}" y2="${svgH / 2}" stroke="${stroke}" stroke-width="${sw}"${withMarker ? ` marker-end="url(#ah-${escapeHtml(safeId)})"` : ''}/></svg>`;
    } else if (kind === 'image-slot') {
      const subject = typeof slotObj.subject === 'string' ? slotObj.subject : 'Image needed';
      if (resolvedUrl) {
        inner = `<figure style="margin:0;width:100%;height:100%;overflow:hidden;">${renderCroppedImageHtml(el, resolvedUrl, subject)}</figure>`;
      } else {
        inner = `<figure style="margin:0;width:100%;height:100%;overflow:hidden;"><div class="r1-img-slot" style="width:100%;height:100%;" role="img" aria-label="${escapeHtml(subject)}">${renderSubjectIllustrationSvg(subject)}</div></figure>`;
      }
    } else if (kind === 'image') {
      const radiusCss = Number.isFinite(Number(appearance.radius)) ? `border-radius:${Number(appearance.radius)}px;` : '';
      inner = resolvedUrl
        ? `<figure style="margin:0;width:100%;height:100%;overflow:hidden;${radiusCss}">${renderCroppedImageHtml(el, resolvedUrl, '')}</figure>`
        : `<div style="width:100%;height:100%;background:#f3f4f6;display:flex;align-items:center;justify-content:center;color:#9ca3af;font-size:14px;">No image</div>`;
    } else if (kind === 'media-frame') {
      inner = resolvedUrl
        ? `<figure style="margin:0;width:100%;height:100%;overflow:hidden;">${renderCroppedImageHtml(el, resolvedUrl, '')}</figure>`
        : `<div class="r1-media-frame" style="width:100%;height:100%;"></div>`;
    } else if (kind === 'callout') {
      styleParts.push('padding:16px 20px', 'border-left:4px solid var(--r1-diagram-accent, #047857)');
      inner = el.text && typeof el.text === 'object' ? renderTextElementInnerHtml(kind, el.text as Record<string, unknown>) : '';
    } else if (kind === 'quote') {
      styleParts.push('border-left:4px solid var(--r1-diagram-accent, #047857)', 'padding-left:24px', 'display:flex', 'align-items:center');
      inner = el.text && typeof el.text === 'object' ? renderTextElementInnerHtml('quote', el.text as Record<string, unknown>) : '';
    } else if (el.text && typeof el.text === 'object') {
      inner = renderTextElementInnerHtml(kind, el.text as Record<string, unknown>);
    } else {
      inner = `<div class="r1-shape r1-${escapeHtml(kind)}" style="width:100%;height:100%;"></div>`;
    }

    nodes.push(
      `<div data-element-id="${escapeHtml(id)}" data-element-kind="${escapeHtml(kind)}" style="${styleParts.join(';')}">${inner}</div>`,
    );
  }

  return nodes.join('');
}

/** Resolve display font family helper shared with CanvasElementView & SlideThumbnail. */
export function isDisplayElementKind(kind: string): boolean {
  return DISPLAY_KINDS.has(kind);
}

export function themePrefersSerifDisplay(theme?: DeckTheme | null): boolean {
  if (theme?.fontPair?.display) {
    return isSerifFontFamily(theme.fontPair.display);
  }
  const name = typeof theme?.name === 'string' ? theme.name.trim().toLowerCase() : '';
  if (!name) return true; // Default R1 Editorial uses serif display
  return !name.includes('minimal') && !name.includes('data') && !name.includes('midnight') && !name.includes('swiss');
}
