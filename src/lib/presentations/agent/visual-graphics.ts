/**
 * R1 Presentation Design Engine — Bespoke Vector Graphics & Domain Visual Synthesis.
 *
 * Generates self-contained, sanitizer-verified inline `<svg>` visualizations
 * (cover artwork, layered system architectures, bezier process flows, network
 * topologies, spatial cartographic maps, timelines, conceptual metaphors, and
 * quantitative charts with axes and legends).
 *
 * CRITICAL SECURITY & SANITIZER CONTRACT:
 *  - Only allowlisted SVG tags and attributes from `custom-code.ts`.
 *  - All void SVG primitives (`<rect />`, `<path />`, `<circle />`, `<ellipse />`,
 *    `<line />`, `<polygon />`, `<polyline />`, `<stop />`) are strictly self-closing
 *    so `sanitizeCustomHtml` stays byte-idempotent.
 *  - Linear/radial gradients and arrowhead markers are referenced ONLY via SVG
 *    attributes (`fill="url(#...)"`, `marker-end="url(#...)"`), NEVER in CSS `url()`.
 */

import type { ArtDirectedDesignSystem, VisualMotifKind } from './design-system';
import type { SlideVisualModel, VisualChartModel } from './content-transformer';

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function clampLabel(text: string, max = 24): string {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trim()}…`;
}

function wrapTwoLines(text: string, maxPerLine = 22): [string, string] {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxPerLine) return [clean, ''];
  const words = clean.split(' ');
  let l1 = '';
  let i = 0;
  while (i < words.length) {
    const cand = l1 ? `${l1} ${words[i]}` : words[i];
    if (cand.length > maxPerLine && l1) break;
    l1 = cand;
    i += 1;
  }
  const rest = words.slice(i).join(' ');
  return [clampLabel(l1, maxPerLine), rest ? clampLabel(rest, maxPerLine) : ''];
}

function deriveKickerLabel(
  text: string,
  fallback: { en: string; ar: string; fr: string },
  max = 28,
): string {
  const clean = String(text ?? '')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const isAr = /[\u0600-\u06FF]/.test(clean);
  const words = clean.split(/\s+/).filter((w) => w.length >= 2);
  if (words.length >= 2) {
    return clampLabel(words.slice(0, 3).join(' '), max);
  }
  if (isAr) return clampLabel(fallback.ar, max);
  if (/[àâçéèêëîïôùûüÿœæ]/i.test(clean)) return clampLabel(fallback.fr, max);
  return clean ? clampLabel(clean, max) : clampLabel(fallback.en, max);
}

/** Format quantitative ticks compactly cleanly without overflow. */
function formatTick(v: number): string {
  if (!Number.isFinite(v)) return '0';
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (Math.abs(v) >= 1_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

// ─── 1. Domain Hero Cover Artwork ────────────────────────────────────────────

export function renderHeroMotifSvg(
  motif: VisualMotifKind,
  ds: ArtDirectedDesignSystem,
  slideNumber: number,
  title: string,
): string {
  const t = ds.tokens;
  const uid = `h${slideNumber}`;
  const W = 520;
  const H = 560;
  const label = clampLabel(title, 28);

  const defs =
    `<defs>` +
    `<linearGradient id="${uid}-g1" x1="0%" y1="0%" x2="100%" y2="100%">` +
    `<stop offset="0%" stop-color="${esc(t.accent)}" stop-opacity="0.32" />` +
    `<stop offset="100%" stop-color="${esc(t.accentSecondary)}" stop-opacity="0.06" />` +
    `</linearGradient>` +
    `<linearGradient id="${uid}-g2" x1="0%" y1="100%" x2="100%" y2="0%">` +
    `<stop offset="0%" stop-color="${esc(t.accentSecondary)}" stop-opacity="0.45" />` +
    `<stop offset="100%" stop-color="${esc(t.accent)}" stop-opacity="0.9" />` +
    `</linearGradient>` +
    `<marker id="${uid}-arr" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">` +
    `<path d="M0,0 L6,3 L0,6" fill="none" stroke="${esc(t.accent)}" stroke-width="1.6" />` +
    `</marker>` +
    `</defs>`;

  const frameBg =
    `<rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="22" fill="${esc(t.surface)}" stroke="${esc(t.line)}" stroke-width="1.5" />` +
    `<rect x="18" y="18" width="${W - 36}" height="${H - 36}" rx="16" fill="url(#${uid}-g1)" opacity="0.55" />`;

  let inner = '';
  switch (motif) {
    case 'neural-lattice': {
      // Multi-layer neural attention tensor mesh
      const cols = [105, 260, 415];
      const ys = [130, 240, 350, 460];
      const edges: string[] = [];
      for (const y1 of ys) {
        for (const y2 of ys) {
          edges.push(
            `<path d="M${cols[0]},${y1} C180,${y1} 185,${y2} ${cols[1]},${y2}" fill="none" stroke="${esc(t.accent)}" stroke-opacity="0.32" stroke-width="1.4" />`,
            `<path d="M${cols[1]},${y1} C335,${y1} 340,${y2} ${cols[2]},${y2}" fill="none" stroke="${esc(t.accentSecondary)}" stroke-opacity="0.34" stroke-width="1.4" />`,
          );
        }
      }
      const nodes = cols
        .flatMap((cx, ci) =>
          ys.map((cy, ri) => {
            const r = ci === 1 && (ri === 1 || ri === 2) ? 14 : 9;
            const stroke = ci === 2 ? t.accentSecondary : t.accent;
            return `<circle cx="${cx}" cy="${cy}" r="${r + 7}" fill="${esc(stroke)}" fill-opacity="0.14" /><circle cx="${cx}" cy="${cy}" r="${r}" fill="${esc(t.bg)}" stroke="${esc(stroke)}" stroke-width="2.4" />`;
          }),
        )
        .join('');
      const latticeBadge = deriveKickerLabel(title, {
        en: 'SYSTEM ARCHITECTURE',
        ar: 'البنية المفاهيمية',
        fr: 'ARCHITECTURE SYSTÈME',
      });
      inner =
        `<g class="r1-anim-svg-group">${edges.join('')}</g>` +
        nodes +
        `<rect x="70" y="44" width="380" height="44" rx="10" fill="${esc(t.bg)}" stroke="${esc(t.line)}" stroke-width="1.2" />` +
        `<text x="260" y="71" font-size="13" font-weight="700" text-anchor="middle" fill="${esc(t.accent)}">${esc(latticeBadge)}</text>`;
      break;
    }

    case 'archival-meridian': {
      // Classical astrolabe, meridian arcs & stepped temple pediment lines
      inner =
        `<circle cx="260" cy="272" r="172" fill="none" stroke="${esc(t.line)}" stroke-width="1.5" stroke-dasharray="6 6" />` +
        `<circle cx="260" cy="272" r="128" fill="none" stroke="${esc(t.accent)}" stroke-width="2" />` +
        `<ellipse cx="260" cy="272" rx="172" ry="68" fill="none" stroke="${esc(t.accentSecondary)}" stroke-width="1.6" transform="rotate(-18 260 272)" />` +
        `<ellipse cx="260" cy="272" rx="172" ry="68" fill="none" stroke="${esc(t.accent)}" stroke-width="1.4" stroke-opacity="0.65" transform="rotate(22 260 272)" />` +
        `<line class="r1-anim-svg-draw" x1="68" y1="272" x2="452" y2="272" stroke="${esc(t.accent)}" stroke-width="1.5" stroke-opacity="0.7" />` +
        `<line class="r1-anim-svg-draw" x1="260" y1="78" x2="260" y2="466" stroke="${esc(t.accent)}" stroke-width="1.5" stroke-opacity="0.7" />` +
        `<polygon points="260,154 344,272 260,390 176,272" fill="url(#${uid}-g1)" stroke="${esc(t.accent)}" stroke-width="2" />` +
        `<circle cx="260" cy="272" r="16" fill="${esc(t.accent)}" />` +
        `<circle cx="388" cy="272" r="8" fill="${esc(t.accentSecondary)}" />` +
        `<circle cx="132" cy="272" r="8" fill="${esc(t.accentSecondary)}" />` +
        `<text x="260" y="502" font-size="12" font-weight="700" text-anchor="middle" letter-spacing="1.5" fill="${esc(t.muted)}">${esc(deriveKickerLabel(title, { en: 'HISTORICAL ARCHIVE', ar: 'السجل التاريخي', fr: 'ARCHIVE HISTORIQUE' }))}</text>`;
      break;
    }

    case 'field-vectors': {
      // Relativistic wave interference + vector field paths
      const curves: string[] = [];
      for (let i = 0; i < 6; i += 1) {
        const yOff = 130 + i * 56;
        const amp = 46 - i * 4;
        curves.push(
          `<path d="M58,${yOff} C150,${yOff - amp} 210,${yOff + amp} 300,${yOff} S410,${yOff - amp} 462,${yOff}" fill="none" stroke="${i % 2 === 0 ? esc(t.accent) : esc(t.accentSecondary)}" stroke-width="${i === 2 ? 3 : 1.8}" stroke-opacity="${i === 2 ? 0.95 : 0.55}" />`,
        );
      }
      inner =
        `<circle cx="260" cy="280" r="158" fill="url(#${uid}-g1)" stroke="${esc(t.line)}" stroke-width="1.2" />` +
        `<g class="r1-anim-svg-group">${curves.join('')}</g>` +
        `<line x1="120" y1="430" x2="390" y2="130" stroke="${esc(t.accent)}" stroke-width="2" stroke-dasharray="6 5" marker-end="url(#${uid}-arr)" />` +
        `<circle cx="260" cy="280" r="11" fill="${esc(t.accent)}" stroke="${esc(t.surface)}" stroke-width="3" />` +
        `<circle cx="195" cy="348" r="7" fill="${esc(t.accentSecondary)}" />` +
        `<circle cx="326" cy="208" r="7" fill="${esc(t.accentSecondary)}" />` +
        `<text x="260" y="502" font-size="12" font-weight="700" text-anchor="middle" letter-spacing="1.5" fill="${esc(t.accent)}">${esc(deriveKickerLabel(title, { en: 'DYNAMIC SYSTEM MODEL', ar: 'النموذج الديناميكي', fr: 'MODÈLE DYNAMIQUE' }))}</text>`;
      break;
    }

    case 'biosphere-contours': {
      // Concentric organic elevation contours & oceanic current loops
      inner =
        `<circle cx="260" cy="264" r="176" fill="none" stroke="${esc(t.line)}" stroke-width="1.4" />` +
        `<ellipse cx="264" cy="262" rx="154" ry="122" fill="url(#${uid}-g1)" stroke="${esc(t.accent)}" stroke-width="1.8" transform="rotate(-14 264 262)" />` +
        `<ellipse cx="256" cy="266" rx="116" ry="86" fill="none" stroke="${esc(t.accentSecondary)}" stroke-width="1.8" stroke-dasharray="8 6" transform="rotate(12 256 266)" />` +
        `<ellipse cx="260" cy="264" rx="76" ry="52" fill="${esc(t.accent)}" fill-opacity="0.16" stroke="${esc(t.accent)}" stroke-width="2" />` +
        `<path class="r1-anim-svg-draw" d="M108,334 C166,220 264,200 412,188" fill="none" stroke="${esc(t.accentSecondary)}" stroke-width="3" marker-end="url(#${uid}-arr)" />` +
        `<path class="r1-anim-svg-draw" d="M402,326 C318,384 202,366 116,258" fill="none" stroke="${esc(t.accent)}" stroke-width="2.6" marker-end="url(#${uid}-arr)" />` +
        `<circle cx="260" cy="264" r="10" fill="${esc(t.accent)}" />` +
        `<text x="260" y="502" font-size="12" font-weight="700" text-anchor="middle" letter-spacing="1.5" fill="${esc(t.muted)}">${esc(deriveKickerLabel(title, { en: 'ECOSYSTEM BALANCE', ar: 'توازن المنظومة', fr: 'ÉQUILIBRE SYSTÉMIQUE' }))}</text>`;
      break;
    }

    default: {
      // Isometric Swiss / Tectonic structural composition
      const words = title.replace(/[^A-Za-z0-9\s-]/g, ' ').trim().split(/\s+/).filter(Boolean);
      const pillText = (words.slice(0, 2).join(' ') || 'SYSTEM MODEL').slice(0, 20).toUpperCase();
      inner =
        `<line x1="60" y1="140" x2="460" y2="140" stroke="${esc(t.line)}" stroke-width="1" />` +
        `<line x1="60" y1="280" x2="460" y2="280" stroke="${esc(t.line)}" stroke-width="1" />` +
        `<line x1="60" y1="420" x2="460" y2="420" stroke="${esc(t.line)}" stroke-width="1" />` +
        `<line x1="160" y1="60" x2="160" y2="490" stroke="${esc(t.line)}" stroke-width="1" />` +
        `<line x1="360" y1="60" x2="360" y2="490" stroke="${esc(t.line)}" stroke-width="1" />` +
        `<polygon points="260,108 408,184 260,260 112,184" fill="${esc(t.accent)}" fill-opacity="0.18" stroke="${esc(t.accent)}" stroke-width="2" />` +
        `<polygon points="260,208 408,284 260,360 112,284" fill="${esc(t.surfaceAlt)}" stroke="${esc(t.accentSecondary)}" stroke-width="2" />` +
        `<polygon points="260,308 408,384 260,460 112,384" fill="${esc(t.surface)}" stroke="${esc(t.line)}" stroke-width="2" />` +
        `<circle cx="260" cy="184" r="12" fill="url(#${uid}-g2)" />` +
        `<rect x="64" y="46" width="196" height="30" rx="15" fill="${esc(t.accent)}" />` +
        `<text x="162" y="65" font-size="11" font-weight="700" text-anchor="middle" fill="${esc(t.bg)}">${esc(pillText)}</text>`;
      break;
    }
  }

  return (
    `<svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(label)}">${defs}${frameBg}${inner}</svg>`
  );
}

// ─── 2. Layered System Architecture Stack SVG ────────────────────────────────

export function renderLayeredArchitectureSvg(
  model: SlideVisualModel,
  ds: ArtDirectedDesignSystem,
  slideNumber: number,
): string {
  const t = ds.tokens;
  const uid = `arch${slideNumber}`;
  const W = 720;
  const H = 430;
  const tiers = model.nodes.slice(0, 4);
  const n = Math.max(1, tiers.length);
  const tierH = 74;
  const gap = 22;
  const totalH = n * tierH + (n - 1) * gap;
  const startY = Math.max(24, Math.round((H - totalH) / 2));

  const defs =
    `<defs>` +
    `<marker id="${uid}-down" markerWidth="8" markerHeight="8" refX="4" refY="6" orient="auto">` +
    `<path d="M0,0 L4,6 L8,0" fill="none" stroke="${esc(t.accent)}" stroke-width="1.8" />` +
    `</marker>` +
    `<linearGradient id="${uid}-hi" x1="0%" y1="0%" x2="100%" y2="0%">` +
    `<stop offset="0%" stop-color="${esc(t.accent)}" stop-opacity="0.22" />` +
    `<stop offset="100%" stop-color="${esc(t.accentSecondary)}" stop-opacity="0.06" />` +
    `</linearGradient>` +
    `</defs>`;

  const parts: string[] = [];
  // Subtle blueprint frame grid
  parts.push(
    `<rect x="6" y="6" width="${W - 12}" height="${H - 12}" rx="18" fill="${esc(t.surface)}" stroke="${esc(t.line)}" stroke-width="1.4" />`,
  );

  tiers.forEach((tier, idx) => {
    const y = startY + idx * (tierH + gap);
    const padX = 46 + idx * 12;
    const boxW = W - padX * 2;
    const stroke = idx === 0 ? t.accent : idx === tiers.length - 1 ? t.accentSecondary : t.line;
    const [d1, d2] = wrapTwoLines(tier.detail, 54);
    parts.push(
      `<g>`,
      `<rect x="${padX}" y="${y}" width="${boxW}" height="${tierH}" rx="14" fill="${idx === 0 ? `url(#${uid}-hi)` : esc(t.bg)}" stroke="${esc(stroke)}" stroke-width="${idx === 0 ? 2 : 1.5}" />`,
      `<rect x="${padX + 14}" y="${y + 18}" width="38" height="38" rx="10" fill="${esc(idx % 2 === 0 ? t.accent : t.accentSecondary)}" fill-opacity="0.16" stroke="${esc(idx % 2 === 0 ? t.accent : t.accentSecondary)}" stroke-width="1.2" />`,
      `<text x="${padX + 33}" y="${y + 42}" font-size="14" font-weight="700" text-anchor="middle" fill="${esc(idx % 2 === 0 ? t.accent : t.accentSecondary)}">${esc(tier.badge)}</text>`,
      `<text x="${padX + 68}" y="${y + 30}" font-size="17" font-weight="700" fill="${esc(t.text)}">${esc(clampLabel(tier.label, 38))}</text>`,
      `<text x="${padX + 68}" y="${y + 52}" font-size="13" fill="${esc(t.muted)}">${esc(clampLabel(d2 ? `${d1} ${d2}` : d1, 66))}</text>`,
      `</g>`,
    );

    if (idx < tiers.length - 1) {
      const nextY = y + tierH;
      const midX = W / 2;
      parts.push(
        `<line class="r1-anim-svg-draw" x1="${midX}" y1="${nextY + 2}" x2="${midX}" y2="${nextY + gap - 4}" stroke="${esc(t.accent)}" stroke-width="2" marker-end="url(#${uid}-down)" />`,
      );
    }
  });

  return `<svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Architecture Diagram">${defs}${parts.join('')}</svg>`;
}

// ─── 3. Horizontal Bezier Process Flow SVG ────────────────────────────────────

export function renderProcessPipelineSvg(
  model: SlideVisualModel,
  ds: ArtDirectedDesignSystem,
  slideNumber: number,
): string {
  const t = ds.tokens;
  const uid = `proc${slideNumber}`;
  const W = 1120;
  const H = 310;
  const steps = model.nodes.slice(0, 4);
  const n = Math.max(2, steps.length);
  const cardW = n <= 3 ? 310 : 244;
  const totalCardsW = n * cardW;
  const gap = Math.round((W - 40 - totalCardsW) / Math.max(1, n - 1));
  const startX = 20;

  const defs =
    `<defs>` +
    `<marker id="${uid}-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">` +
    `<path d="M0,0 L6,3 L0,6" fill="none" stroke="${esc(t.accent)}" stroke-width="1.8" />` +
    `</marker>` +
    `<linearGradient id="${uid}-bar" x1="0%" y1="0%" x2="100%" y2="0%">` +
    `<stop offset="0%" stop-color="${esc(t.accent)}" />` +
    `<stop offset="100%" stop-color="${esc(t.accentSecondary)}" />` +
    `</linearGradient>` +
    `</defs>`;

  const parts: string[] = [];
  // Top feedback arc connecting last node back toward first
  const firstCx = startX + cardW / 2;
  const lastCx = startX + (n - 1) * (cardW + gap) + cardW / 2;
  const processCaption = deriveKickerLabel(model.headline || steps[0]?.label || '', {
    en: 'ITERATIVE WORKFLOW',
    ar: 'دورة التحسين المستمر',
    fr: 'CYCLE ITÉRATIF',
  }, 26);
  parts.push(
    `<path class="r1-choreo-panel" d="M${lastCx},54 C${lastCx - 80},14 ${firstCx + 80},14 ${firstCx},54" fill="none" stroke="${esc(t.accentSecondary)}" stroke-width="1.6" stroke-dasharray="6 5" stroke-opacity="0.7" marker-end="url(#${uid}-arrow)" />`,
    `<rect x="${W / 2 - 110}" y="8" width="220" height="22" rx="11" fill="${esc(t.surface)}" stroke="${esc(t.line)}" stroke-width="1" />`,
    `<text x="${W / 2}" y="23" font-size="11" font-weight="700" text-anchor="middle" fill="${esc(t.accentSecondary)}">${esc(processCaption)}</text>`,
  );

  steps.forEach((step, idx) => {
    const x = startX + idx * (cardW + gap);
    const y = 62;
    const h = 216;
    const [titleL1, titleL2] = wrapTwoLines(step.label, n <= 3 ? 24 : 19);
    const [det1, det2] = wrapTwoLines(step.detail, n <= 3 ? 32 : 25);

    parts.push(
      `<g>`,
      `<rect x="${x}" y="${y}" width="${cardW}" height="${h}" rx="16" fill="${esc(t.surface)}" stroke="${esc(idx === n - 1 ? t.accent : t.line)}" stroke-width="${idx === n - 1 ? 2 : 1.4}" />`,
      `<rect x="${x + 20}" y="${y}" width="${cardW - 40}" height="4" rx="2" fill="url(#${uid}-bar)" />`,
      `<circle cx="${x + 36}" cy="${y + 38}" r="16" fill="${esc(t.accent)}" fill-opacity="0.16" stroke="${esc(t.accent)}" stroke-width="1.5" />`,
      `<text x="${x + 36}" y="${y + 43}" font-size="13" font-weight="700" text-anchor="middle" fill="${esc(t.accent)}">${esc(step.badge)}</text>`,
      `<text x="${x + 20}" y="${y + 84}" font-size="18" font-weight="700" fill="${esc(t.text)}">${esc(titleL1)}</text>`,
      titleL2 ? `<text x="${x + 20}" y="${y + 106}" font-size="18" font-weight="700" fill="${esc(t.text)}">${esc(titleL2)}</text>` : '',
      `<text x="${x + 20}" y="${titleL2 ? y + 140 : y + 124}" font-size="13.5" fill="${esc(t.muted)}">${esc(det1)}</text>`,
      det2 ? `<text x="${x + 20}" y="${titleL2 ? y + 160 : y + 144}" font-size="13.5" fill="${esc(t.muted)}">${esc(det2)}</text>` : '',
      `</g>`,
    );

    if (idx < n - 1) {
      const x1 = x + cardW + 4;
      const x2 = x + cardW + gap - 6;
      const ym = y + h / 2;
      parts.push(
        `<line class="r1-anim-svg-draw" x1="${x1}" y1="${ym}" x2="${x2}" y2="${ym}" stroke="${esc(t.accent)}" stroke-width="2.4" marker-end="url(#${uid}-arrow)" />`,
      );
    }
  });

  return `<svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Process Flow">${defs}${parts.join('')}</svg>`;
}

// ─── 4. Hub-and-Spoke Relational Network SVG ─────────────────────────────────

export function renderNetworkTopologySvg(
  model: SlideVisualModel,
  ds: ArtDirectedDesignSystem,
  slideNumber: number,
): string {
  const t = ds.tokens;
  const uid = `net${slideNumber}`;
  const W = 680;
  const H = 460;
  const cx = 340;
  const cy = 230;
  const nodes = model.nodes.slice(0, 4);
  const satAnchors = [
    { x: 126, y: 98 },
    { x: 554, y: 98 },
    { x: 126, y: 362 },
    { x: 554, y: 362 },
  ];

  const defs =
    `<defs>` +
    `<marker id="${uid}-end" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">` +
    `<path d="M0,0 L5,3 L0,6" fill="none" stroke="${esc(t.accent)}" stroke-width="1.6" />` +
    `</marker>` +
    `</defs>`;

  const parts: string[] = [
    `<rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="18" fill="${esc(t.surface)}" stroke="${esc(t.line)}" stroke-width="1.4" />`,
    `<circle cx="${cx}" cy="${cy}" r="168" fill="none" stroke="${esc(t.line)}" stroke-width="1.2" stroke-dasharray="6 6" />`,
    `<circle cx="${cx}" cy="${cy}" r="96" fill="${esc(t.accent)}" fill-opacity="0.08" stroke="${esc(t.accent)}" stroke-width="1.5" stroke-opacity="0.5" />`,
  ];

  nodes.forEach((node, idx) => {
    const pos = satAnchors[idx % satAnchors.length];
    const stroke = idx % 2 === 0 ? t.accent : t.accentSecondary;
    // Edge from center rim to satellite box
    parts.push(
      `<line class="r1-anim-svg-draw" x1="${cx}" y1="${cy}" x2="${pos.x}" y2="${pos.y}" stroke="${esc(stroke)}" stroke-width="2" stroke-opacity="0.65" marker-end="url(#${uid}-end)" />`,
    );
  });

  // Ring edges connecting adjacent satellites
  if (nodes.length >= 2) {
    parts.push(
      `<line x1="${satAnchors[0].x}" y1="${satAnchors[0].y}" x2="${satAnchors[1].x}" y2="${satAnchors[1].y}" stroke="${esc(t.line)}" stroke-width="1.2" stroke-dasharray="4 4" />`,
    );
  }
  if (nodes.length >= 4) {
    parts.push(
      `<line x1="${satAnchors[2].x}" y1="${satAnchors[2].y}" x2="${satAnchors[3].x}" y2="${satAnchors[3].y}" stroke="${esc(t.line)}" stroke-width="1.2" stroke-dasharray="4 4" />`,
    );
  }

  // Central hub
  const [hubL1, hubL2] = wrapTwoLines(model.headline, 18);
  parts.push(
    `<rect x="${cx - 102}" y="${cy - 44}" width="204" height="88" rx="18" fill="${esc(t.bg)}" stroke="${esc(t.accent)}" stroke-width="2.4" />`,
    `<text x="${cx}" y="${hubL2 ? cy - 4 : cy + 5}" font-size="16" font-weight="700" text-anchor="middle" fill="${esc(t.text)}">${esc(hubL1)}</text>`,
    hubL2 ? `<text x="${cx}" y="${cy + 18}" font-size="14" font-weight="600" text-anchor="middle" fill="${esc(t.accent)}">${esc(hubL2)}</text>` : '',
  );

  nodes.forEach((node, idx) => {
    const pos = satAnchors[idx % satAnchors.length];
    const bw = 204;
    const bh = 88;
    const bx = pos.x - bw / 2;
    const by = pos.y - bh / 2;
    const stroke = idx % 2 === 0 ? t.accent : t.accentSecondary;
    const [l1, l2] = wrapTwoLines(node.label, 20);
    const det = clampLabel(node.detail, 26);

    parts.push(
      `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="14" fill="${esc(t.bg)}" stroke="${esc(stroke)}" stroke-width="1.6" />`,
      `<circle cx="${bx + 22}" cy="${by + 24}" r="11" fill="${esc(stroke)}" fill-opacity="0.18" />`,
      `<text x="${bx + 22}" y="${by + 28}" font-size="11" font-weight="700" text-anchor="middle" fill="${esc(stroke)}">${esc(node.badge)}</text>`,
      `<text x="${bx + 42}" y="${by + 28}" font-size="14" font-weight="700" fill="${esc(t.text)}">${esc(l1)}</text>`,
      l2 ? `<text x="${bx + 16}" y="${by + 48}" font-size="13" font-weight="600" fill="${esc(t.text)}">${esc(l2)}</text>` : '',
      `<text x="${bx + 16}" y="${l2 ? by + 68 : by + 56}" font-size="12" fill="${esc(t.muted)}">${esc(det)}</text>`,
    );
  });

  return `<svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Network Topology">${defs}${parts.join('')}</svg>`;
}

// ─── 5. Quantitative SVG Chart (Bar / Lollipop / Line-Area / Donut) ──────────

export function renderQuantitativeChartSvg(
  chart: VisualChartModel,
  ds: ArtDirectedDesignSystem,
  slideNumber: number,
): string {
  const t = ds.tokens;
  const uid = `ch${slideNumber}`;
  const W = 680;
  const H = 410;
  const palette = ds.chartPalette;
  const n = Math.min(6, chart.labels.length, chart.values.length);
  const values = chart.values.slice(0, n);
  const labels = chart.labels.slice(0, n);
  const displays = chart.displayValues.slice(0, n);

  if (chart.chartKind === 'donut') {
    const total = values.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    const cx = 186;
    const cy = 205;
    const r = 132;
    const inner = 78;
    let acc = 0;
    const slices = values.map((v, i) => {
      const a0 = (acc / total) * Math.PI * 2 - Math.PI / 2;
      acc += Math.max(0, v);
      const a1 = (acc / total) * Math.PI * 2 - Math.PI / 2;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const x0 = cx + r * Math.cos(a0);
      const y0 = cy + r * Math.sin(a0);
      const x1 = cx + r * Math.cos(a1);
      const y1 = cy + r * Math.sin(a1);
      const ix0 = cx + inner * Math.cos(a1);
      const iy0 = cy + inner * Math.sin(a1);
      const ix1 = cx + inner * Math.cos(a0);
      const iy1 = cy + inner * Math.sin(a0);
      const col = palette[i % palette.length];
      return `<path d="M${x0.toFixed(1)},${y0.toFixed(1)} A${r},${r} 0 ${large} 1 ${x1.toFixed(1)},${y1.toFixed(1)} L${ix0.toFixed(1)},${iy0.toFixed(1)} A${inner},${inner} 0 ${large} 0 ${ix1.toFixed(1)},${iy1.toFixed(1)} Z" fill="${esc(col)}" stroke="${esc(t.surface)}" stroke-width="2.5" />`;
    });

    const legend = values.map((_, i) => {
      const ly = 72 + i * 52;
      const col = palette[i % palette.length];
      return (
        `<g>` +
        `<rect x="364" y="${ly}" width="14" height="14" rx="4" fill="${esc(col)}" />` +
        `<text x="388" y="${ly + 12}" font-size="14" font-weight="600" fill="${esc(t.text)}">${esc(clampLabel(labels[i], 20))}</text>` +
        `<text x="644" y="${ly + 12}" font-size="15" font-weight="700" text-anchor="end" fill="${esc(col)}">${esc(displays[i] ?? '')}</text>` +
        `</g>`
      );
    });

    return (
      `<svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(chart.seriesName)}">` +
      `<rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="18" fill="${esc(t.surface)}" stroke="${esc(t.line)}" stroke-width="1.4" />` +
      `${slices.join('')}` +
      `<text x="${cx}" y="${cy + 2}" font-size="24" font-weight="700" text-anchor="middle" fill="${esc(t.text)}">${esc(chart.headlineMetric || displays[0] || '')}</text>` +
      `<text x="${cx}" y="${cy + 22}" font-size="12" font-weight="600" text-anchor="middle" fill="${esc(t.muted)}">${esc(clampLabel(chart.seriesName, 18))}</text>` +
      `${legend.join('')}` +
      `</svg>`
    );
  }

  const max = Math.max(...values.map((v) => Math.max(0, v)), 1);
  const padL = 68;
  const padR = 34;
  const padT = 78;
  const padB = 56;
  const iw = W - padL - padR;
  const ih = H - padT - padB;
  const yOf = (v: number) => padT + ih - (Math.max(0, v) / max) * ih;

  const grid = [0, 0.25, 0.5, 0.75, 1]
    .map((f) => {
      const gy = yOf(max * f);
      const valLabel = formatTick(max * f);
      return (
        `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${padL + iw}" y2="${gy.toFixed(1)}" stroke="${esc(t.line)}" stroke-width="${f === 0 ? 1.6 : 1}" ${f > 0 ? 'stroke-dasharray="4 4"' : ''} />` +
        `<text x="${padL - 10}" y="${(gy + 4).toFixed(1)}" font-size="12" font-weight="600" text-anchor="end" fill="${esc(t.muted)}">${esc(valLabel)}</text>`
      );
    })
    .join('');

  const slot = iw / Math.max(1, n);
  let seriesSvg = '';

  if (chart.chartKind === 'line-area') {
    const pts = values.map((v, i) => ({
      x: padL + (n === 1 ? iw / 2 : (i / (n - 1)) * iw),
      y: yOf(v),
    }));
    const polyPts = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const areaPts = `${pts[0].x.toFixed(1)},${(padT + ih).toFixed(1)} ${polyPts} ${pts[pts.length - 1].x.toFixed(1)},${(padT + ih).toFixed(1)}`;
    seriesSvg =
      `<defs><linearGradient id="${uid}-area" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="${esc(t.accent)}" stop-opacity="0.34" /><stop offset="100%" stop-color="${esc(t.accent)}" stop-opacity="0.02" /></linearGradient></defs>` +
      `<polygon points="${areaPts}" fill="url(#${uid}-area)" />` +
      `<polyline class="r1-anim-svg-draw" points="${polyPts}" fill="none" stroke="${esc(t.accent)}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />` +
      pts
        .map(
          (p, i) =>
            `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="6" fill="${esc(t.bg)}" stroke="${esc(palette[i % palette.length])}" stroke-width="3" />` +
            `<text x="${p.x.toFixed(1)}" y="${Math.max(52, p.y - 12).toFixed(1)}" font-size="13" font-weight="700" text-anchor="middle" fill="${esc(t.text)}">${esc(displays[i])}</text>` +
            `<text x="${p.x.toFixed(1)}" y="${H - 22}" font-size="12.5" font-weight="600" text-anchor="middle" fill="${esc(t.muted)}">${esc(clampLabel(labels[i], 14))}</text>`,
        )
        .join('');
  } else {
    // Bar or Lollipop chart
    const isLollipop = chart.chartKind === 'lollipop';
    const bw = Math.min(72, Math.max(32, slot * 0.56));
    seriesSvg = values
      .map((v, i) => {
        const cx = padL + slot * (i + 0.5);
        const y = yOf(v);
        const bh = Math.max(4, padT + ih - y);
        const col = i === values.length - 1 ? t.accent : palette[i % palette.length];
        const barPart = isLollipop
          ? `<line x1="${cx.toFixed(1)}" y1="${(padT + ih).toFixed(1)}" x2="${cx.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${esc(col)}" stroke-width="5" stroke-linecap="round" />` +
            `<circle cx="${cx.toFixed(1)}" cy="${y.toFixed(1)}" r="11" fill="${esc(col)}" stroke="${esc(t.surface)}" stroke-width="3" />`
          : `<rect x="${(cx - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="7" fill="${esc(col)}" />`;

        return (
          barPart +
          `<text x="${cx.toFixed(1)}" y="${Math.max(52, y - 12).toFixed(1)}" font-size="14" font-weight="700" text-anchor="middle" fill="${esc(t.text)}">${esc(displays[i])}</text>` +
          `<text x="${cx.toFixed(1)}" y="${H - 22}" font-size="12.5" font-weight="600" text-anchor="middle" fill="${esc(t.muted)}">${esc(clampLabel(labels[i], 14))}</text>`
        );
      })
      .join('');
  }

  return (
    `<svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(chart.seriesName)}">` +
    `<rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="18" fill="${esc(t.surface)}" stroke="${esc(t.line)}" stroke-width="1.4" />` +
    `<text x="${padL}" y="28" font-size="13" font-weight="700" letter-spacing="1" fill="${esc(t.accent)}">${esc(clampLabel(chart.seriesName.toUpperCase(), 38))}</text>` +
    `${grid}${seriesSvg}` +
    `</svg>`
  );
}

// ─── 6. Cartographic Spatial Map & Circulation Vectors SVG ───────────────────

export function renderSpatialMapSvg(
  model: SlideVisualModel,
  ds: ArtDirectedDesignSystem,
  slideNumber: number,
): string {
  const t = ds.tokens;
  const uid = `map${slideNumber}`;
  const W = 720;
  const H = 440;
  const zones = model.spatialZones ?? [];

  const defs =
    `<defs>` +
    `<marker id="${uid}-vec" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">` +
    `<path d="M0,0 L6,3 L0,6" fill="none" stroke="${esc(t.accentSecondary)}" stroke-width="1.8" />` +
    `</marker>` +
    `</defs>`;

  // Graticule grid (lat/lon reference)
  const grid: string[] = [];
  for (let gx = 90; gx < W; gx += 90) {
    grid.push(`<line x1="${gx}" y1="24" x2="${gx}" y2="${H - 24}" stroke="${esc(t.line)}" stroke-width="1" stroke-dasharray="4 6" />`);
  }
  for (let gy = 70; gy < H; gy += 70) {
    grid.push(`<line x1="24" y1="${gy}" x2="${W - 24}" y2="${gy}" stroke="${esc(t.line)}" stroke-width="1" stroke-dasharray="4 6" />`);
  }

  // Stylized landmass / planetary contour polygons
  const contours =
    `<path d="M68,140 C138,76 266,86 320,146 C364,194 294,258 214,254 C132,250 48,204 68,140 Z" fill="${esc(t.surfaceAlt)}" stroke="${esc(t.line)}" stroke-width="1.4" />` +
    `<path d="M368,94 C478,66 606,104 636,184 C658,244 590,278 492,258 C408,240 330,174 368,94 Z" fill="${esc(t.surfaceAlt)}" stroke="${esc(t.line)}" stroke-width="1.4" />` +
    `<path d="M168,304 C282,272 486,282 574,344 C612,372 528,408 378,402 C226,396 120,348 168,304 Z" fill="${esc(t.accent)}" fill-opacity="0.1" stroke="${esc(t.accent)}" stroke-width="1.2" stroke-opacity="0.4" />`;

  const pts = zones.map((z) => ({
    ...z,
    cx: Math.round(90 + (z.xPct / 100) * (W - 180)),
    cy: Math.round(70 + (z.yPct / 100) * (H - 150)),
  }));

  const routes: string[] = [];
  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[i];
    const b = pts[i + 1];
    const mx = (a.cx + b.cx) / 2;
    const my = Math.min(a.cy, b.cy) - 42;
    routes.push(
      `<path class="r1-anim-svg-draw" d="M${a.cx},${a.cy} Q${mx},${my} ${b.cx},${b.cy}" fill="none" stroke="${esc(t.accentSecondary)}" stroke-width="2.4" marker-end="url(#${uid}-vec)" />`,
    );
  }

  const markers = pts
    .map((p, idx) => {
      const boxW = 190;
      const boxX = Math.max(24, Math.min(W - boxW - 24, p.cx - boxW / 2));
      const boxY = p.cy + 16 + 44 < H - 14 ? p.cy + 16 : p.cy - 62;
      return (
        `<circle cx="${p.cx}" cy="${p.cy}" r="14" fill="${esc(t.accent)}" fill-opacity="0.18" />` +
        `<circle cx="${p.cx}" cy="${p.cy}" r="7" fill="${esc(t.accent)}" stroke="${esc(t.bg)}" stroke-width="2.2" />` +
        `<rect x="${boxX}" y="${boxY}" width="${boxW}" height="44" rx="10" fill="${esc(t.bg)}" stroke="${esc(idx === 0 ? t.accent : t.line)}" stroke-width="1.4" />` +
        `<text x="${boxX + 12}" y="${boxY + 18}" font-size="12.5" font-weight="700" fill="${esc(t.text)}">${esc(clampLabel(p.region, 21))}</text>` +
        `<text x="${boxX + 12}" y="${boxY + 34}" font-size="11" font-weight="600" fill="${esc(t.accent)}">${esc(clampLabel(p.role, 22))}</text>`
      );
    })
    .join('');

  return (
    `<svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Spatial Circulation Map">` +
    defs +
    `<rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="18" fill="${esc(t.surface)}" stroke="${esc(t.line)}" stroke-width="1.4" />` +
    grid.join('') +
    contours +
    routes.join('') +
    markers +
    `</svg>`
  );
}

// ─── 7. Conceptual Metaphor Vector Illustration SVG ──────────────────────────

export function renderConceptualMetaphorSvg(
  model: SlideVisualModel,
  ds: ArtDirectedDesignSystem,
  slideNumber: number,
): string {
  const t = ds.tokens;
  const uid = `met${slideNumber}`;
  const W = 540;
  const H = 430;

  const defs =
    `<defs>` +
    `<linearGradient id="${uid}-mg" x1="0%" y1="0%" x2="100%" y2="100%">` +
    `<stop offset="0%" stop-color="${esc(t.accent)}" stop-opacity="0.28" />` +
    `<stop offset="100%" stop-color="${esc(t.accentSecondary)}" stop-opacity="0.06" />` +
    `</linearGradient>` +
    `<marker id="${uid}-ma" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">` +
    `<path d="M0,0 L6,3 L0,6" fill="none" stroke="${esc(t.accent)}" stroke-width="1.7" />` +
    `</marker>` +
    `</defs>`;

  let drawing = '';
  switch (model.metaphorKind) {
    case 'wave-optics': {
      const waves = [0, 1, 2, 3].map((i) => {
        const y = 135 + i * 48;
        return `<path class="r1-anim-svg-draw" d="M64,${y} Q150,${y - 44} 236,${y} T412,${y} T476,${y}" fill="none" stroke="${esc(i % 2 === 0 ? t.accent : t.accentSecondary)}" stroke-width="${i === 1 ? 3 : 1.8}" />`;
      });
      drawing =
        `<circle cx="270" cy="215" r="148" fill="url(#${uid}-mg)" stroke="${esc(t.line)}" stroke-width="1.2" />` +
        waves.join('') +
        `<polygon points="270,122 332,272 208,272" fill="none" stroke="${esc(t.accent)}" stroke-width="2.2" />` +
        `<circle cx="270" cy="215" r="9" fill="${esc(t.accentSecondary)}" />`;
      break;
    }

    case 'strategic-flywheel': {
      const [hubTop, hubSub] = wrapTwoLines(
        deriveKickerLabel(model.nodes[0]?.label || model.headline || '', {
          en: 'CORE THESIS',
          ar: 'المحور الرئيسي',
          fr: 'AXE CENTRAL',
        }, 18),
        10,
      );
      drawing =
        `<circle cx="270" cy="215" r="136" fill="none" stroke="${esc(t.line)}" stroke-width="18" />` +
        `<path class="r1-anim-svg-draw" d="M270,79 A136,136 0 0,1 398,170" fill="none" stroke="${esc(t.accent)}" stroke-width="8" stroke-linecap="round" marker-end="url(#${uid}-ma)" />` +
        `<path class="r1-anim-svg-draw" d="M398,260 A136,136 0 0,1 142,260" fill="none" stroke="${esc(t.accentSecondary)}" stroke-width="8" stroke-linecap="round" />` +
        `<path class="r1-anim-svg-draw" d="M142,170 A136,136 0 0,1 262,79" fill="none" stroke="${esc(t.positive)}" stroke-width="8" stroke-linecap="round" />` +
        `<circle cx="270" cy="215" r="64" fill="${esc(t.bg)}" stroke="${esc(t.accent)}" stroke-width="2" />` +
        `<text x="270" y="${hubSub ? '212' : '220'}" font-size="13" font-weight="700" text-anchor="middle" fill="${esc(t.text)}">${esc(hubTop)}</text>` +
        (hubSub ? `<text x="270" y="230" font-size="11.5" font-weight="600" text-anchor="middle" fill="${esc(t.accent)}">${esc(hubSub)}</text>` : '');
      break;
    }

    case 'stratigraphic-temple': {
      drawing =
        `<polygon points="270,64 436,130 104,130" fill="url(#${uid}-mg)" stroke="${esc(t.accent)}" stroke-width="2" />` +
        `<rect x="132" y="142" width="46" height="176" rx="6" fill="${esc(t.surfaceAlt)}" stroke="${esc(t.line)}" stroke-width="1.5" />` +
        `<rect x="247" y="142" width="46" height="176" rx="6" fill="${esc(t.surfaceAlt)}" stroke="${esc(t.accent)}" stroke-width="1.8" />` +
        `<rect x="362" y="142" width="46" height="176" rx="6" fill="${esc(t.surfaceAlt)}" stroke="${esc(t.line)}" stroke-width="1.5" />` +
        `<rect x="92" y="328" width="356" height="26" rx="6" fill="${esc(t.bg)}" stroke="${esc(t.accentSecondary)}" stroke-width="1.5" />` +
        `<rect x="68" y="362" width="404" height="28" rx="6" fill="${esc(t.bg)}" stroke="${esc(t.line)}" stroke-width="1.5" />`;
      break;
    }

    default: {
      drawing =
        `<polygon points="270,84 410,162 270,240 130,162" fill="${esc(t.accent)}" fill-opacity="0.16" stroke="${esc(t.accent)}" stroke-width="2" />` +
        `<polygon points="270,152 410,230 270,308 130,230" fill="url(#${uid}-mg)" stroke="${esc(t.accentSecondary)}" stroke-width="2" />` +
        `<polygon points="270,220 410,298 270,376 130,298" fill="${esc(t.bg)}" stroke="${esc(t.line)}" stroke-width="2" />` +
        `<line x1="270" y1="84" x2="270" y2="376" stroke="${esc(t.accent)}" stroke-width="2" stroke-dasharray="5 5" />` +
        `<circle cx="270" cy="162" r="9" fill="${esc(t.accent)}" />` +
        `<circle cx="270" cy="230" r="9" fill="${esc(t.accentSecondary)}" />`;
      break;
    }
  }

  return (
    `<svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Conceptual Illustration">` +
    defs +
    `<rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="18" fill="${esc(t.surface)}" stroke="${esc(t.line)}" stroke-width="1.4" />` +
    drawing +
    `</svg>`
  );
}
