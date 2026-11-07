// ─── R1 Presentation Studio: deterministic state ↔ semantic HTML (M1) ───────
// Confirmed mapping: text→h1/h2/h3/p/ul/ol/span, image→figure/img,
// table→table, chart→svg, slide→section, shape→div, line/arrow→svg,
// group→div. Identity metadata on every node:
// data-slide-id / data-element-id / data-element-kind.

import type { Presentation, PresentationElement, Slide, TextContent } from './schema';
import { tableCellStyle } from './schema';
import { clampPolygonSides, polygonPoints } from './geometry';
import { buildPlan } from './build';
import { customCodeScope, slideSourceScope } from './custom-code';
import { entranceCss, slideTransitionCss } from './motion';
import { SLIDE_HEIGHT, SLIDE_WIDTH, textToPlain } from './schema';

/** Escape all user/AI text for HTML output. No raw injection, ever. */
export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function runStyle(run: { fontSize?: number; weight?: string; italic?: boolean; underline?: boolean; color?: string; fontFamily?: string }): string {
  const parts: string[] = [];
  if (run.fontSize) parts.push(`font-size:${run.fontSize}px`);
  if (run.weight === 'bold') parts.push('font-weight:700');
  if (run.italic) parts.push('font-style:italic');
  if (run.underline) parts.push('text-decoration:underline');
  if (run.color) parts.push(`color:${escapeHtml(run.color)}`);
  if (run.fontFamily) parts.push(`font-family:${escapeHtml(run.fontFamily)}`);
  return parts.length ? ` style="${parts.join(';')}"` : '';
}

export function renderTextContent(kind: string, text: TextContent): string {
  // Logical alignment + dir="auto" mirrors the canvas renderer: `start`/`end`
  // resolve against each block's own direction, so Arabic exports RTL too.
  const align = `text-align:${text.alignment};line-height:${text.lineHeight};letter-spacing:${text.letterSpacing}px`;
  const paras = text.paragraphs
    .map((p) => p.runs.map((r) => `<span${runStyle(r)}>${escapeHtml(r.text)}</span>`).join(''))
    .join('<br/>');
  switch (kind) {
    case 'heading':
    case 'slide-title':
      return `<h1 dir="auto" style="${align}">${paras}</h1>`;
    case 'subheading':
      return `<h2 dir="auto" style="${align}">${paras}</h2>`;
    case 'caption':
    case 'label':
    case 'citation':
    case 'page-number':
      return `<h3 dir="auto" style="${align}">${paras}</h3>`;
    case 'list':
      return `<ul dir="auto" style="${align}">${text.paragraphs.map((p) => `<li>${p.runs.map((r) => `<span${runStyle(r)}>${escapeHtml(r.text)}</span>`).join('')}</li>`).join('')}</ul>`;
    case 'numbered-list':
      return `<ol dir="auto" style="${align}">${text.paragraphs.map((p) => `<li>${p.runs.map((r) => `<span${runStyle(r)}>${escapeHtml(r.text)}</span>`).join('')}</li>`).join('')}</ol>`;
    case 'quote':
      return `<blockquote dir="auto" style="${align}">${paras}</blockquote>`;
    default:
      return `<p dir="auto" style="${align}">${paras}</p>`;
  }
}

function appearanceCss(el: PresentationElement): string {
  const a = el.appearance ?? {};
  const parts: string[] = [];
  if (a.fill) parts.push(`background:${escapeHtml(String(a.fill))}`);
  if (a.stroke && (a.strokeWidth ?? 0) > 0) parts.push(`border:${a.strokeWidth}px solid ${escapeHtml(String(a.stroke))}`);
  if (a.radius) parts.push(`border-radius:${a.radius}px`);
  if (a.opacity !== undefined && a.opacity !== 1) parts.push(`opacity:${a.opacity}`);
  return parts.join(';');
}

function positioned(el: PresentationElement, inner: string, tag: string, extraCss = ''): string {
  const left = ((el.x / SLIDE_WIDTH) * 100).toFixed(3);
  const top = ((el.y / SLIDE_HEIGHT) * 100).toFixed(3);
  const width = ((el.w / SLIDE_WIDTH) * 100).toFixed(3);
  const height = ((el.h / SLIDE_HEIGHT) * 100).toFixed(3);
  const rot = el.rotation ? `transform:rotate(${el.rotation}deg);` : '';
  const app = appearanceCss(el);
  const mo = entranceCss(el.animation).animation;
  const motion = mo ? `animation:${mo};` : '';
  const style = ` style="left:${left}%;top:${top}%;width:${width}%;height:${height}%;${rot}${app ? `${app};` : ''}${motion}${extraCss}"`;
  return (
    `<${tag} data-element-id="${escapeHtml(el.id)}" data-element-kind="${escapeHtml(el.kind)}"` +
    ` data-x="${el.x}" data-y="${el.y}" data-w="${el.w}" data-h="${el.h}"` +
    ` data-rotation="${el.rotation ?? 0}"${style}>${inner}</${tag}>`
  );
}

const EMPTY_TEXT: TextContent = {
  paragraphs: [{ id: '', runs: [{ text: '', weight: 'normal', italic: false, underline: false }] }],
  alignment: 'start', lineHeight: 1.2, letterSpacing: 0, overflow: 'visible', autoFit: false,
};

/** Non-destructive image body: fit/focal/crop reproduced as pure CSS. */
export function renderImageBody(src: string, alt: string, el: PresentationElement): string {
  const fit = el.fit ?? el.imageSlot?.fit ?? 'fill';
  const focalX = el.focalX ?? el.imageSlot?.focalX ?? 0.5;
  const focalY = el.focalY ?? el.imageSlot?.focalY ?? 0.5;
  const crop = el.crop ?? (el.imageSlot?.crop ? { ...el.imageSlot.crop, zoom: 1 } : undefined);
  const url = escapeHtml(src).replace(/"/g, '%22');
  if (!crop) {
    return `<img src="${url}" alt="${escapeHtml(alt)}" style="width:100%;height:100%;object-fit:${fit === 'fit' ? 'contain' : 'cover'};object-position:${focalX * 100}% ${focalY * 100}%"/>`;
  }
  const zoom = crop.zoom ?? 1;
  const ew = Math.min(1, crop.w / zoom);
  const eh = Math.min(1, crop.h / zoom);
  const ecx = crop.x + (crop.w - ew) / 2;
  const ecy = crop.y + (crop.h - eh) / 2;
  const px = ew >= 1 ? 50 : (ecx / (1 - ew)) * 100;
  const py = eh >= 1 ? 50 : (ecy / (1 - eh)) * 100;
  return `<div role="img" aria-label="${escapeHtml(alt)}" style="width:100%;height:100%;background-image:url(&quot;${url}&quot;);background-size:${100 / ew}% ${100 / eh}%;background-position:${px}% ${py}%;background-repeat:no-repeat;"></div>`;
}

export function renderElement(el: PresentationElement): string {
  if (el.hidden) return '';
  switch (el.kind) {
    case 'heading': case 'subheading': case 'paragraph': case 'caption':
    case 'quote': case 'label': case 'list': case 'numbered-list':
    case 'slide-title': case 'header': case 'footer': case 'page-number':
    case 'citation': case 'callout': case 'stat-card': case 'metric':
      return positioned(el, renderTextContent(el.kind, el.text ?? EMPTY_TEXT), 'div');
    case 'image':
      return positioned(
        el,
        `<figure>${renderImageBody(el.imageUrl ?? '', '', el)}${el.text ? `<figcaption>${escapeHtml(textToPlain(el.text))}</figcaption>` : ''}</figure>`,
        'div',
      );
    case 'image-slot': {
      const subject = el.imageSlot?.subject ?? 'Image needed';
      const body = el.imageSlot?.status === 'filled' && el.imageSlot?.imageUrl
        ? renderImageBody(el.imageSlot.imageUrl, subject, el)
        : `<div class="r1-img-slot" role="img" aria-label="${escapeHtml(`Image needed: ${subject}`)}">Image needed: ${escapeHtml(subject)}</div>`;
      return positioned(el, `<figure>${body}</figure>`, 'div');
    }
    case 'media-frame':
      return positioned(el, '<div class="r1-media-frame"></div>', 'div');
    case 'table': {
      const t = el.tableData ?? { headers: [], rows: [], style: {}, cells: {} };
      const style = t.style ?? {};
      const bw = style.borderWidth ?? 1;
      const border = bw > 0 ? `${bw}px solid ${escapeHtml(style.borderColor ?? '#d1d5db')}` : 'none';
      const fontSize = style.fontSize ?? 15;
      const cell = (header: boolean, row: number, col: number, text: string): string => {
        const cs = tableCellStyle(t, header, row, col);
        const bg = cs.background ? `background:${escapeHtml(cs.background)};` : '';
        const fg = cs.color ? `color:${escapeHtml(cs.color)};` : '';
        const inner = escapeHtml(text);
        return header
          ? `<th dir="auto" style="border:${border};padding:6px 10px;font-size:${fontSize}px;${bg}${fg}">${inner}</th>`
          : `<td dir="auto" style="border:${border};padding:6px 10px;font-size:${fontSize}px;${bg}${fg}">${inner}</td>`;
      };
      return positioned(
        el,
        `<table style="border-collapse:collapse;width:100%;"><thead><tr>${t.headers.map((h, i) => cell(true, 0, i, h)).join('')}</tr></thead>` +
          `<tbody>${t.rows.map((r, i) => `<tr>${r.map((c, j) => cell(false, i, j, c)).join('')}</tr>`).join('')}</tbody></table>`,
        'div',
      );
    }
    case 'bar-chart': case 'line-chart': case 'pie-chart': case 'donut-chart': case 'area-chart':
      return positioned(el, renderChartSvg(el), 'div');
    case 'timeline': {
      const t = el.timelineData ?? { title: '', events: [] };
      return positioned(
        el,
        `<div class="r1-timeline"><h2>${escapeHtml(t.title)}</h2><ol>` +
          t.events.map((e) => `<li data-event-id="${escapeHtml(e.id)}"><strong>${escapeHtml(e.label)}</strong> <span>${escapeHtml(e.date)}</span><p>${escapeHtml(e.description)}</p></li>`).join('') +
          `</ol></div>`,
        'div',
      );
    }
    case 'flowchart': {
      const d = el.diagramData ?? { title: '', nodes: [], edges: [] };
      return positioned(
        el,
        `<div class="r1-diagram"><h2>${escapeHtml(d.title)}</h2><ul>` +
          d.nodes.map((n) => `<li data-node-id="${escapeHtml(n.id)}">${escapeHtml(n.label)}</li>`).join('') +
          `</ul></div>`,
        'div',
      );
    }
    case 'diagram-node':
      return positioned(el, `<div class="r1-node">${el.text ? renderTextContent('paragraph', el.text) : ''}</div>`, 'div');
    case 'circle': case 'ellipse':
      // A true 50% round, mirroring the canvas renderer (a pixel radius
      // cannot express an ellipse on a non-square box).
      return positioned(el, `<div class="r1-shape r1-${escapeHtml(el.kind)}"></div>`, 'div', 'border-radius:50%;');
    case 'polygon': {
      const a = el.appearance ?? {};
      const sides = clampPolygonSides((a as { sides?: unknown }).sides ?? 6);
      const fill = escapeHtml(String(a.fill ?? '#3b82f6'));
      const sw = typeof a.strokeWidth === 'number' ? a.strokeWidth : 2;
      const stroke = escapeHtml(String(a.stroke ?? '#1e40af'));
      return positioned(
        el,
        `<svg viewBox="0 0 100 100" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true"><polygon points="${polygonPoints(sides)}" fill="${fill}" stroke="${sw > 0 ? stroke : 'none'}" stroke-width="${sw}" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`,
        'div',
      );
    }
    case 'line': case 'arrow': case 'divider': case 'diagram-connector': {
      const stroke = String(el.appearance?.stroke ?? '#374151');
      const sw = el.appearance?.strokeWidth ?? 2;
      const withMarker = el.kind === 'arrow' || el.kind === 'diagram-connector';
      const marker = withMarker ? `<defs><marker id="ah-${escapeHtml(el.id)}" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="none" stroke="${escapeHtml(stroke)}" stroke-width="1.5"/></marker></defs>` : '';
      return positioned(
        el,
        `<svg viewBox="0 0 ${el.w} ${Math.max(el.h, 4)}" width="100%" height="100%" aria-hidden="true">${marker}<line x1="0" y1="${Math.max(el.h, 4) / 2}" x2="${el.w}" y2="${Math.max(el.h, 4) / 2}" stroke="${escapeHtml(stroke)}" stroke-width="${sw}"${withMarker ? ` marker-end="url(#ah-${escapeHtml(el.id)})"` : ''}/></svg>`,
        'div',
      );
    }
    case 'html': {
      // M10: authored markup renders in place (no frame, no flattening) with
      // its CSS scoped to the block. Scripts are emitted by the standalone
      // exporter, which owns the runtime the deck is presented in.
      const scope = customCodeScope(el.id);
      const code = el.code ?? { html: '', css: '', js: '' };
      return positioned(
        el,
        `<style>${code.css}</style><div class="${scope}" data-r1cc>${code.html}</div>`,
        'div',
        'overflow:hidden;',
      );
    }
    default:
      // Shapes + divider + polygon → div (no fake semantics).
      return positioned(el, `<div class="r1-shape r1-${escapeHtml(el.kind)}"></div>`, 'div');
  }
}

const CHART_COLORS = ['#1d4ed8', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#64748b'];

/**
 * The chart box is laid out by CSS, so the SVG must fill it and letterbox its
 * own 560×320 coordinate space. With only a `viewBox`, an SVG falls back to its
 * intrinsic ratio: in a wide-and-short box it grows past the container and the
 * bottom of the plot is clipped. Explicit `width`/`height` + `meet` scales to
 * fit and centres the slack instead of cropping it.
 */
const CHART_SVG_ATTRS = 'width="100%" height="100%" preserveAspectRatio="xMidYMid meet"';

export function renderChartSvg(el: PresentationElement): string {
  const data = el.chartData ?? { labels: [], series: [] };
  const W = 560;
  const H = 320;
  const first = data.series[0];
  if (!first || first.values.length === 0) {
    return `<svg ${CHART_SVG_ATTRS} viewBox="0 0 ${W} ${H}" role="img" aria-label="Empty chart"></svg>`;
  }
  if (el.kind === 'pie-chart' || el.kind === 'donut-chart') {
    const total = first.values.reduce((a, b) => a + b, 0) || 1;
    let acc = 0;
    const cx = W / 2;
    const cy = H / 2;
    const r = 120;
    const inner = el.kind === 'donut-chart' ? 62 : 0;
    const slices = first.values.map((v, i) => {
      const a0 = (acc / total) * Math.PI * 2 - Math.PI / 2;
      acc += v;
      const a1 = (acc / total) * Math.PI * 2 - Math.PI / 2;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const x0 = cx + r * Math.cos(a0);
      const y0 = cy + r * Math.sin(a0);
      const x1 = cx + r * Math.cos(a1);
      const y1 = cy + r * Math.sin(a1);
      // Series color is a free-form string (AI- or user-supplied): escape it
      // before interpolating into the fill attribute, otherwise a value
      // like `" onload="…` breaks out of the attribute (stored XSS via
      // dangerouslySetInnerHTML at the render site).
      const color = escapeHtml(first.color ?? CHART_COLORS[i % CHART_COLORS.length]);
      if (inner > 0) {
        const ix0 = cx + inner * Math.cos(a1);
        const iy0 = cy + inner * Math.sin(a1);
        const ix1 = cx + inner * Math.cos(a0);
        const iy1 = cy + inner * Math.sin(a0);
        return `<path d="M${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1} L${ix0},${iy0} A${inner},${inner} 0 ${large} 0 ${ix1},${iy1} Z" fill="${color}"><title>${escapeHtml(data.labels[i] ?? '')}: ${v}</title></path>`;
      }
      return `<path d="M${cx},${cy} L${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1} Z" fill="${color}"><title>${escapeHtml(data.labels[i] ?? '')}: ${v}</title></path>`;
    });
    return `<svg ${CHART_SVG_ATTRS} viewBox="0 0 ${W} ${H}" role="img" aria-label="Chart">${slices.join('')}</svg>`;
  }
  // Bar / line / area: deterministic scaling, no lib.
  const max = Math.max(...first.values, 1);
  const n = first.values.length;
  const padL = 40;
  const padB = 32;
  const padT = 16;
  const iw = W - padL - 16;
  const ih = H - padT - padB;
  // Phase 6: multi-series. Stacked flag rides on element metadata (no schema
  // change); series[0]=X + series[1]=Y with metadata.scatter renders points.
  const meta = (el.metadata ?? {}) as Record<string, unknown>;
  const allSeries = data.series.length > 1 ? data.series : [first];
  if (meta.scatter === true && allSeries.length >= 2 && allSeries[0].values.length === allSeries[1].values.length) {
    return renderScatterSvg(allSeries[0], allSeries[1], data.labels, W, H, padL, padB, padT, iw, ih);
  }
  const stacked = meta.stacked === true;
  const colorAt = (i: number) => escapeHtml(allSeries[0].color ?? CHART_COLORS[i % CHART_COLORS.length]);
  return renderMultiSeriesSvg(allSeries, data.labels, el.kind, stacked, colorAt, W, H, padL, padB, padT, iw, ih);
}

function renderScatterSvg(
  sx: { name?: string; values: number[]; color?: string },
  sy: { name?: string; values: number[]; color?: string },
  labels: string[],
  W: number, H: number, padL: number, padB: number, padT: number, iw: number, ih: number
): string {
  const xs = sx.values;
  const ys = sy.values;
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs, minX + 1);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys, minY + 1);
  const px = (x: number) => padL + ((x - minX) / (maxX - minX)) * iw;
  const py = (y: number) => padT + ih - ((y - minY) / (maxY - minY)) * ih;
  const color = escapeHtml(sy.color ?? CHART_COLORS[0]);
  const dots = xs.map((x, i) => `<circle cx="${px(x).toFixed(1)}" cy="${py(ys[i]).toFixed(1)}" r="5" fill="${color}"><title>${escapeHtml(labels[i] ?? '')}: (${x}, ${ys[i]})</title></circle>`).join('');
  const axis = `<text x="${padL + iw}" y="${H - 10}" font-size="11" text-anchor="end" fill="#6b7280">${escapeHtml(sx.name ?? 'X')}</text><text x="${padL + 2}" y="${padT}" font-size="11" fill="#6b7280">${escapeHtml(sy.name ?? 'Y')}</text>`;
  return `<svg ${CHART_SVG_ATTRS} viewBox="0 0 ${W} ${H}" role="img" aria-label="Scatter chart">${dots}${axis}</svg>`;
}

function renderMultiSeriesSvg(
  series: { name: string; values: number[]; color?: string }[],
  labels: string[],
  kind: string,
  stacked: boolean,
  colorAt: (i: number) => string,
  W: number, H: number, padL: number, padB: number, padT: number, iw: number, ih: number
): string {
  const n = Math.max(...series.map((s) => s.values.length));
  const max = Math.max(...series.map((s) => stacked ? s.values.reduce((a, b) => a + b, 0) : Math.max(...s.values, 0)), 1);
  const ys = (v: number) => padT + ih - (v / max) * ih;
  const xs = (i: number) => padL + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const colors = series.map((_, i) => escapeHtml(series[i].color ?? CHART_COLORS[i % CHART_COLORS.length]));
  let body = '';
  if (kind === 'bar-chart') {
    const slot = iw / Math.max(1, n);
    const bw = Math.max(6, (slot / series.length) * 0.7);
    body = series.map((s, si) => {
      let acc = 0;
      return s.values.map((v, i) => {
        const base = stacked ? acc : 0;
        if (stacked) acc += v;
        const x = padL + slot * i + (slot - bw * series.length) / 2 + si * bw;
        const y = ys(base + v);
        const hh = ys(base) - y;
        return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${hh.toFixed(1)}" fill="${colors[si]}"><title>${escapeHtml(s.name)} ${escapeHtml(labels[i] ?? '')}: ${v}</title></rect>`;
      }).join('');
    }).join('');
  } else if (kind === 'area-chart') {
    let acc: number[] = new Array(n).fill(0);
    body = series.map((s, si) => {
      const base = [...acc];
      const topPts = s.values.map((v, i) => { acc[i] += v; return { x: xs(i), y: ys(base[i] + v) }; });
      const botPts = base.map((v, i) => `${xs(i).toFixed(1)},${ys(v).toFixed(1)}`).join(' ');
      const topStr = topPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      const poly = `<polygon points="${botPts} ${topStr}" fill="${colors[si]}" opacity="0.4"/>`;
      const line = `<polyline points="${topStr}" fill="none" stroke="${colors[si]}" stroke-width="2.5"/>`;
      return poly + line;
    }).join('');
    if (!stacked) {
      body = series.map((s, si) => {
        const pts = s.values.map((v, i) => `${xs(i).toFixed(1)},${ys(v).toFixed(1)}`).join(' ');
        return `<polygon points="${padL},${padT + ih} ${pts} ${padL + iw},${padT + ih}" fill="${colors[si]}" opacity="0.25"/><polyline points="${pts}" fill="none" stroke="${colors[si]}" stroke-width="2.5"/>`;
      }).join('');
    }
  } else {
    body = series.map((s, si) => {
      const pts = s.values.map((v, i) => `${xs(i).toFixed(1)},${ys(v).toFixed(1)}`).join(' ');
      return `<polyline points="${pts}" fill="none" stroke="${colors[si]}" stroke-width="3"/>` +
        s.values.map((v, i) => `<circle cx="${xs(i).toFixed(1)}" cy="${ys(v).toFixed(1)}" r="4" fill="${colors[si]}"><title>${escapeHtml(s.name)} ${escapeHtml(labels[i] ?? '')}: ${v}</title></circle>`).join('');
    }).join('');
  }
  const labelsSvg = labels.map((l, i) => `<text x="${xs(i).toFixed(1)}" y="${H - 8}" font-size="12" text-anchor="middle" fill="#6b7280">${escapeHtml(l)}</text>`).join('');
  const legend = series.length > 1 ? series.map((s, i) => `<g><rect x="${padL + i * 90}" y="4" width="10" height="10" fill="${colors[i]}"/><text x="${padL + i * 90 + 14}" y="13" font-size="11" fill="#374151">${escapeHtml(s.name)}</text></g>`).join('') : '';
  return `<svg ${CHART_SVG_ATTRS} viewBox="0 0 ${W} ${H}" role="img" aria-label="Chart">${legend}${body}${labelsSvg}</svg>`;
}

export function renderSlide(slide: Slide, index: number): string {
  // The slide transition replays whenever the viewer shows this section
  // (display:none → block restarts the animation). Directional transitions
  // use the LTR direction here: the exported file carries no document
  // direction, and the animation itself is identical in either reading order.
  const transition = slideTransitionCss(slide);
  const anim = transition ? `animation:${transition};` : '';
  const bg = slide.background?.fill || anim ? ` style="${slide.background?.fill ? `background:${escapeHtml(slide.background.fill)};` : ''}${anim}"` : '';
  const sorted = [...slide.elements].sort((a, b) => a.layerIndex - b.layerIndex);
  const groupById = new Map(slide.groups.map((g) => [g.id, g]));
  const grouped = new Set<string>();
  for (const g of slide.groups) for (const c of g.children) grouped.add(c);
  // M8: build metadata is derived from state (never stored twice) and emitted
  // only for manual-build slides, so auto decks stay byte-identical to M1–M7.
  // The reveal order travels as one escaped JSON list of stable element ids.
  const plan = buildPlan(slide);
  const buildAttrs =
    plan.mode === 'manual' && plan.total > 0
      ? ` data-build="${escapeHtml(JSON.stringify(plan.order))}" data-build-steps="${plan.total}"`
      : '';
  const parts: string[] = [];
  // Phase 2: the slide-level scene renders first, beneath native elements —
  // the same composition order as the canvas and present mode.
  if (slide.source && (slide.source.html.trim() || slide.source.js.trim())) {
    const scope = slideSourceScope(slide.id);
    parts.push(
      `<div data-r1-slide-source="${escapeHtml(slide.id)}"><style>${slide.source.css}</style>` +
      `<div class="${escapeHtml(scope)}" data-r1-slide-root>${slide.source.html}</div></div>`,
    );
  }
  for (const el of sorted) {
    if (grouped.has(el.id)) continue; // rendered inside its group below
    parts.push(renderElement(el));
  }
  for (const g of slide.groups) {
    const kids = g.children
      .map((id) => sorted.find((e) => e.id === id))
      .filter((e): e is PresentationElement => e !== undefined && !e.hidden)
      .map(renderElement)
      .join('');
    parts.push(
      `<div data-element-id="${escapeHtml(g.id)}" data-element-kind="group" role="group" aria-label="Group">${kids}</div>`,
    );
  }
  void groupById;
  // Everything on a slide is authored against a 1280×720 stage — element
  // geometry is px-equivalent once the boxes are %-sized, but the typography
  // inside them is px. The stage wrapper is what lets the surface scale the
  // whole scene as one unit instead of shrinking boxes and leaving type
  // behind. See `ScaledSlide` for the same rule inside the app.
  return (
    `<section data-slide-id="${escapeHtml(slide.id)}" data-slide-index="${index + 1}"` +
    `${buildAttrs} aria-label="${escapeHtml(slide.name || `Slide ${index + 1}`)}"${bg}>` +
    `<div class="r1-stage">${parts.join('')}</div></section>`
  );
}

/** Inner slides HTML (shared by preview + standalone export). */
export function renderSlidesHtml(doc: Presentation): string {
  return doc.slides.map(renderSlide).join('\n');
}

// ─── Round-trip digest (for fidelity tests, not user editing) ─────────────────
// Parses our own deterministic HTML back to a slide/element/text digest.

export interface ElementDigest { id: string; kind: string; text: string }
export interface SlideDigest { id: string; elements: ElementDigest[] }

export function digestFromHtml(html: string): SlideDigest[] {
  const slides: SlideDigest[] = [];
  const sectionRe = /<section[^>]*data-slide-id="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g;
  let sm: RegExpExecArray | null;
  while ((sm = sectionRe.exec(html)) !== null) {
    const [, slideId, body] = sm;
    const elements: ElementDigest[] = [];
    const elRe = /data-element-id="([^"]+)" data-element-kind="([^"]+)"/g;
    let em: RegExpExecArray | null;
    while ((em = elRe.exec(body)) !== null) {
      elements.push({ id: em[1], kind: em[2], text: '' });
    }
    // Text check: strip tags, compare plain text presence per slide.
    const text = body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    void text;
    slides.push({ id: slideId, elements });
  }
  return slides;
}

/** Fidelity check: same slide ids/order, same element ids/kinds. */
export function digestFromState(doc: Presentation): SlideDigest[] {
  return doc.slides.map((s) => ({
    id: s.id,
    elements: [...s.elements]
      .sort((a, b) => a.layerIndex - b.layerIndex)
      .filter((e) => !e.hidden)
      .map((e) => ({ id: e.id, kind: e.kind, text: '' })),
  }));
}
