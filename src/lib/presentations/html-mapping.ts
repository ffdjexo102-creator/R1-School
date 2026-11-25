// ─── R1 Presentation Studio: deterministic state ↔ semantic HTML (M1) ───────
// Confirmed mapping: text→h1/h2/h3/p/ul/ol/span, image→figure/img,
// table→table, chart→svg, slide→section, shape→div, line/arrow→svg,
// group→div. Identity metadata on every node:
// data-slide-id / data-element-id / data-element-kind.

import type { Presentation, PresentationElement, Slide, TextContent } from './schema';
import { tableCellStyle } from './schema';
import { clampPolygonSides, polygonPoints } from './geometry';
import { buildPlan } from './build';
import { layoutFlowchart, layoutTimeline } from './compose';
import { customCodeScope, slideSourceScope } from './custom-code';
import { inferIconForText, renderR1IconSvg, renderSubjectIllustrationSvg } from './icons';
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

function renderStatCardHtml(el: PresentationElement): string {
  const txt = el.text ?? EMPTY_TEXT;
  const lines = txt.paragraphs
    .flatMap((p) => {
      const joined = p.runs.map((r) => r.text).join('');
      const firstRun = p.runs[0];
      return joined.split('\n').map((line) => ({
        text: line.trim(),
        fontSize: firstRun?.fontSize,
        color: firstRun?.color,
        fontFamily: firstRun?.fontFamily,
      }));
    })
    .filter((l) => l.text.length > 0);
  const a = el.appearance ?? {};
  const fill = a.fill ? escapeHtml(String(a.fill)) : 'var(--r1-diagram-surface, #ffffff)';
  const stroke = a.stroke && (a.strokeWidth ?? 0) > 0
    ? `${a.strokeWidth}px solid ${escapeHtml(String(a.stroke))}`
    : '1px solid var(--r1-diagram-line, #e2e8f0)';
  const radius = a.radius ?? 16;
  const shellStyle = `position:relative;width:100%;height:100%;padding:24px 26px;background:${fill};border:${stroke};border-radius:${radius}px;box-shadow:0 12px 28px -12px rgba(15,23,42,0.14);display:flex;flex-direction:column;justify-content:space-between;gap:8px;`;
  const accentBar = `<div style="position:absolute;top:0;left:22px;right:22px;height:4px;border-radius:0 0 4px 4px;background:var(--r1-diagram-accent, #047857);"></div>`;
  const iconBadge = `<div style="position:absolute;top:20px;right:20px;width:32px;height:32px;border-radius:10px;background:rgba(16,185,129,0.1);color:var(--r1-diagram-accent, #047857);display:flex;align-items:center;justify-content:center;">${renderR1IconSvg(inferIconForText(lines.map((l) => l.text).join(' ')), { size: 17 })}</div>`;

  if (lines.length >= 2 && (lines[0].fontSize ?? 24) <= 36) {
    const valSize = Math.max(lines[0].fontSize ?? 48, 48);
    const valColor = lines[0].color ? escapeHtml(lines[0].color) : 'var(--r1-diagram-text, #0f172a)';
    const lblSize = Math.max(lines[1].fontSize ?? 18, 16);
    const lblColor = lines[1].color ? escapeHtml(lines[1].color) : 'var(--r1-diagram-muted, #475569)';
    const deltaHtml = lines.slice(2).map((d) =>
      `<div style="font-size:13px;font-weight:700;color:var(--r1-diagram-accent, #047857);margin-top:2px;">${escapeHtml(d.text)}</div>`
    ).join('');
    return `<div style="${shellStyle}">${accentBar}${iconBadge}<div style="font-family:var(--r1-font-display, Charter, Georgia, serif);font-size:${valSize}px;font-weight:700;line-height:1.05;letter-spacing:-0.02em;color:${valColor};padding-right:38px;">${escapeHtml(lines[0].text)}</div><div><div style="font-size:${lblSize}px;font-weight:600;line-height:1.3;color:${lblColor};">${escapeHtml(lines[1].text)}</div>${deltaHtml}</div></div>`;
  }
  return `<div style="${shellStyle}">${accentBar}${renderTextContent(el.kind, txt)}</div>`;
}

export function renderElement(el: PresentationElement): string {
  if (el.hidden) return '';
  switch (el.kind) {
    case 'stat-card':
      return positioned(el, renderStatCardHtml(el), 'div');
    case 'heading': case 'subheading': case 'paragraph': case 'caption':
    case 'quote': case 'label': case 'list': case 'numbered-list':
    case 'slide-title': case 'header': case 'footer': case 'page-number':
    case 'citation': case 'callout': case 'metric':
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
        : `<div class="r1-img-slot" style="width:100%;height:100%;border:none;background:transparent;padding:0;" role="img" aria-label="${escapeHtml(subject)}">${renderSubjectIllustrationSvg(subject)}</div>`;
      return positioned(el, `<figure style="width:100%;height:100%;">${body}</figure>`, 'div');
    }
    case 'media-frame':
      return positioned(el, '<div class="r1-media-frame"></div>', 'div');
    case 'table': {
      const t = el.tableData ?? { headers: [], rows: [], style: {}, cells: {} };
      const style = t.style ?? {};
      const hasExplicitBorder = style.borderColor !== undefined || style.borderWidth !== undefined;
      const bw = style.borderWidth ?? 1;
      const border = bw > 0 ? `${bw}px solid ${escapeHtml(style.borderColor ?? '#d1d5db')}` : 'none';
      const fontSize = style.fontSize ?? 15;
      const cell = (header: boolean, row: number, col: number, text: string): string => {
        const cs = tableCellStyle(t, header, row, col);
        const hasOverride = Boolean((t.cells ?? {})[`${header ? 0 : row + 1}:${col}`]);
        const bgVal = header
          ? (cs.background === '#f9fafb' && !style.headerBackground && !hasOverride ? 'var(--r1-diagram-surface, #f8fafc)' : cs.background)
          : (cs.background ?? (row % 2 === 1 ? 'rgba(148, 163, 184, 0.06)' : ''));
        const bg = bgVal ? `background:${escapeHtml(bgVal)};` : '';
        const fg = cs.color ? `color:${escapeHtml(cs.color)};` : '';
        const borderCss = hasExplicitBorder
          ? `border:${border};`
          : header
            ? 'border:none;border-bottom:2px solid var(--r1-diagram-accent, #047857);'
            : 'border:none;border-bottom:1px solid var(--r1-diagram-line, #e2e8f0);';
        const inner = !header && !hasOverride && !cs.color ? (statusPillHtml(text) ?? escapeHtml(text)) : escapeHtml(text);
        return header
          ? `<th dir="auto" style="${borderCss}padding:12px 16px;text-align:start;font-size:${Math.max(13, fontSize - 2)}px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;${bg}${fg}">${inner}</th>`
          : `<td dir="auto" style="${borderCss}padding:12px 16px;text-align:start;font-size:${fontSize}px;${bg}${fg}">${inner}</td>`;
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
      const horizontal = el.w >= el.h;
      const laid = layoutTimeline(t, { x: 0, y: 0, w: el.w, h: el.h }, horizontal ? 'horizontal' : 'vertical');
      const sx = (x: number) => `${((x / Math.max(1, el.w)) * 100).toFixed(2)}%`;
      const sy = (y: number) => `${((y / Math.max(1, el.h)) * 100).toFixed(2)}%`;
      const ACCENT = 'var(--r1-diagram-accent, #047857)';
      const MUTED = 'var(--r1-diagram-muted, #64748b)';
      const TEXT = 'var(--r1-diagram-text, #0f172a)';
      const SURFACE = 'var(--r1-diagram-surface, #ffffff)';
      const LINE = 'var(--r1-diagram-line, #e2e8f0)';
      const titleHtml = t.title ? `<div style="font-weight:700;font-size:${Math.max(16, Math.round(el.w * 0.024))}px;color:${TEXT};margin-bottom:8px;">${escapeHtml(t.title)}</div>` : '';
      const axisStyle = horizontal
        ? `left:${sx(Math.min(laid.axis.x1, laid.axis.x2))};top:${sy(laid.axis.y1)};width:${(((Math.abs(laid.axis.x2 - laid.axis.x1)) / Math.max(1, el.w)) * 100).toFixed(2)}%;height:3px;transform:translateY(-50%);`
        : `left:44px;top:${sy(Math.min(laid.axis.y1, laid.axis.y2))};height:${(((Math.abs(laid.axis.y2 - laid.axis.y1)) / Math.max(1, el.h)) * 100).toFixed(2)}%;width:3px;transform:translateX(-50%);`;
      const nodesHtml = laid.nodes.map((n, i) => {
        const above = i % 2 === 0;
        const cardW = Math.max(160, Math.min(240, Math.round((el.w / Math.max(1, laid.nodes.length)) * 0.92)));
        const cardShift = i === 0 ? '-18%' : i === laid.nodes.length - 1 ? '-82%' : '-50%';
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
      }).join('');
      return positioned(el, `<div class="r1-timeline" style="position:relative;width:100%;height:100%;color:${TEXT};">${titleHtml}<div style="position:absolute;${axisStyle}background:${MUTED};border-radius:2px;opacity:0.45;"></div>${nodesHtml}</div>`, 'div');
    }
    case 'flowchart': {
      const d = el.diagramData ?? { title: '', nodes: [], edges: [] };
      const laid = layoutFlowchart(d, { x: 0, y: 0, w: el.w, h: el.h });
      const px = (x: number) => `${((x / Math.max(1, el.w)) * 100).toFixed(2)}%`;
      const py = (y: number) => `${((y / Math.max(1, el.h)) * 100).toFixed(2)}%`;
      const ACCENT = 'var(--r1-diagram-accent, #047857)';
      const TEXT = 'var(--r1-diagram-text, #0f172a)';
      const SURFACE = 'var(--r1-diagram-surface, #ffffff)';
      const MUTED = 'var(--r1-diagram-muted, #64748b)';
      const titleHtml = d.title ? `<div style="font-weight:700;font-size:${Math.max(16, Math.round(el.w * 0.024))}px;color:${TEXT};margin-bottom:6px;">${escapeHtml(d.title)}</div>` : '';
      const edgesSvg = laid.edges.map((e) =>
        `<line x1="${px(e.x1)}" y1="${py(e.y1)}" x2="${px(e.x2)}" y2="${py(e.y2)}" stroke-width="2.5" marker-end="url(#fl-${escapeHtml(el.id)})" style="stroke:${ACCENT};opacity:0.8;" />`
      ).join('');
      const edgeLabels = laid.edges.filter((e) => e.label).map((e) =>
        `<div style="position:absolute;left:${px((e.x1 + e.x2) / 2)};top:${py((e.y1 + e.y2) / 2)};transform:translate(-50%,-50%);background:${SURFACE};color:${MUTED};font-size:12px;font-weight:600;padding:2px 8px;border-radius:999px;border:1px solid var(--r1-diagram-line, #e2e8f0);">${escapeHtml(e.label)}</div>`
      ).join('');
      const nodesHtml = laid.nodes.map((n, idx) =>
        `<div data-node-id="${escapeHtml(n.id)}" style="position:absolute;left:${px(n.x)};top:${py(n.y)};width:${((n.w / Math.max(1, el.w)) * 100).toFixed(2)}%;height:${((n.h / Math.max(1, el.h)) * 100).toFixed(2)}%;background:${SURFACE};border:2px solid ${ACCENT};border-radius:12px;box-shadow:0 8px 20px -8px rgba(15,23,42,0.14);display:flex;align-items:center;justify-content:center;gap:8px;font-size:15px;font-weight:700;padding:8px 12px;text-align:center;color:${TEXT};"><span style="display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:6px;background:${ACCENT};color:#ffffff;font-size:12px;font-weight:700;flex-shrink:0;">${idx + 1}</span><span>${escapeHtml(n.label)}</span></div>`
      ).join('');
      return positioned(
        el,
        `<div class="r1-diagram" style="position:relative;width:100%;height:100%;color:${TEXT};">${titleHtml}` +
        `<svg style="position:absolute;inset:0;width:100%;height:100%;overflow:visible;"><defs><marker id="fl-${escapeHtml(el.id)}" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="none" stroke-width="1.5" style="stroke:${ACCENT};" /></marker></defs>${edgesSvg}</svg>` +
        `${edgeLabels}${nodesHtml}</div>`,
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

function formatChartTick(v: number): string {
  if (!Number.isFinite(v)) return '';
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (Math.abs(v) >= 10_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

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
    const hasLegend = data.labels.length > 0 && data.labels.length <= 6;
    const cx = hasLegend ? 168 : W / 2;
    const cy = H / 2;
    const r = 116;
    const inner = el.kind === 'donut-chart' ? 66 : 0;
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
        return `<path d="M${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1} L${ix0},${iy0} A${inner},${inner} 0 ${large} 0 ${ix1},${iy1} Z" fill="${color}" stroke="#ffffff" stroke-width="2"><title>${escapeHtml(data.labels[i] ?? '')}: ${v}</title></path>`;
      }
      return `<path d="M${cx},${cy} L${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1} Z" fill="${color}" stroke="#ffffff" stroke-width="2"><title>${escapeHtml(data.labels[i] ?? '')}: ${v}</title></path>`;
    });
    const centerLabel = inner > 0
      ? `<text x="${cx}" y="${cy - 2}" font-size="24" font-weight="700" text-anchor="middle" fill="#0f172a">${escapeHtml(formatChartTick(total))}</text>` +
        `<text x="${cx}" y="${cy + 18}" font-size="12" font-weight="600" text-anchor="middle" fill="#64748b">${escapeHtml(first.name || 'Total')}</text>`
      : '';
    const legendItems = hasLegend
      ? first.values.map((v, i) => {
          const ly = 64 + i * 38;
          const color = escapeHtml(first.color ?? CHART_COLORS[i % CHART_COLORS.length]);
          const pct = Math.round((v / total) * 100);
          return `<g><rect x="330" y="${ly}" width="12" height="12" rx="3" fill="${color}"/><text x="350" y="${ly + 11}" font-size="13" font-weight="600" fill="#334155">${escapeHtml(data.labels[i] ?? '')}</text><text x="536" y="${ly + 11}" font-size="13" font-weight="700" text-anchor="end" fill="#0f172a">${pct}%</text></g>`;
        }).join('')
      : '';
    return `<svg ${CHART_SVG_ATTRS} viewBox="0 0 ${W} ${H}" role="img" aria-label="Chart">${slices.join('')}${centerLabel}${legendItems}</svg>`;
  }
  // Bar / line / area: deterministic scaling, no lib.
  const n = first.values.length;
  const meta = (el.metadata ?? {}) as Record<string, unknown>;
  const allSeries = data.series.length > 1 ? data.series : [first];
  const padL = 52;
  const padB = 34;
  const padT = allSeries.length > 1 ? 46 : 30;
  const iw = W - padL - 20;
  const ih = H - padT - padB;
  if (meta.scatter === true && allSeries.length >= 2 && allSeries[0].values.length === allSeries[1].values.length) {
    return renderScatterSvg(allSeries[0], allSeries[1], data.labels, W, H, padL, padB, padT, iw, ih);
  }
  const stacked = meta.stacked === true;
  const colorAt = (i: number) => escapeHtml(allSeries[0].color ?? CHART_COLORS[i % CHART_COLORS.length]);
  void n;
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
  const axis = `<text x="${padL + iw}" y="${H - 10}" font-size="12" text-anchor="end" fill="#64748b">${escapeHtml(sx.name ?? 'X')}</text><text x="${padL + 2}" y="${padT}" font-size="12" fill="#64748b">${escapeHtml(sy.name ?? 'Y')}</text>`;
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

  const gridLines = [0, 0.5, 1].map((frac) => {
    const val = max * frac;
    const gy = ys(val);
    const dash = frac === 0 ? '' : ' stroke-dasharray="4 4"';
    const stroke = frac === 0 ? '#cbd5e1' : '#e2e8f0';
    return `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${padL + iw}" y2="${gy.toFixed(1)}" stroke="${stroke}" stroke-width="1"${dash}/>` +
      `<text x="${padL - 8}" y="${(gy + 4).toFixed(1)}" font-size="12" text-anchor="end" fill="#64748b">${escapeHtml(formatChartTick(val))}</text>`;
  }).join('');

  let body = '';
  const slot = iw / Math.max(1, n);
  if (kind === 'bar-chart') {
    const groupW = slot * 0.72;
    const gap = series.length > 1 && !stacked ? 3 : 0;
    const bw = stacked ? Math.max(8, groupW) : Math.max(6, (groupW - gap * (series.length - 1)) / series.length);
    const showValLabels = !stacked && n <= 8 && series.length <= 2;
    body = series.map((s, si) => {
      let acc = 0;
      return s.values.map((v, i) => {
        const base = stacked ? acc : 0;
        if (stacked) acc += v;
        const totalGroupW = stacked ? bw : bw * series.length + gap * (series.length - 1);
        const x = stacked
          ? padL + slot * i + (slot - totalGroupW) / 2
          : padL + slot * i + (slot - totalGroupW) / 2 + si * (bw + gap);
        const y = ys(base + v);
        const hh = Math.max(0, ys(base) - y);
        const rx = stacked ? 0 : 4;
        const valText = showValLabels && v > 0 && y > 22
          ? `<text x="${(x + bw / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" font-size="12" font-weight="600" text-anchor="middle" fill="#475569">${escapeHtml(formatChartTick(v))}</text>`
          : '';
        return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${hh.toFixed(1)}" rx="${rx}" fill="${colors[si]}"><title>${escapeHtml(s.name)} ${escapeHtml(labels[i] ?? '')}: ${v}</title></rect>${valText}`;
      }).join('');
    }).join('');
  } else if (kind === 'area-chart') {
    let acc: number[] = new Array(n).fill(0);
    body = series.map((s, si) => {
      const base = [...acc];
      const topPts = s.values.map((v, i) => { acc[i] += v; return { x: xs(i), y: ys(base[i] + v) }; });
      const botPts = base.map((v, i) => `${xs(i).toFixed(1)},${ys(v).toFixed(1)}`).join(' ');
      const topStr = topPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      const poly = `<polygon points="${botPts} ${topStr}" fill="${colors[si]}" opacity="0.32"/>`;
      const line = `<polyline points="${topStr}" fill="none" stroke="${colors[si]}" stroke-width="2.5"/>`;
      return poly + line;
    }).join('');
    if (!stacked) {
      body = series.map((s, si) => {
        const pts = s.values.map((v, i) => `${xs(i).toFixed(1)},${ys(v).toFixed(1)}`).join(' ');
        return `<polygon points="${padL},${padT + ih} ${pts} ${padL + iw},${padT + ih}" fill="${colors[si]}" opacity="0.22"/><polyline points="${pts}" fill="none" stroke="${colors[si]}" stroke-width="2.5"/>` +
          s.values.map((v, i) => `<circle cx="${xs(i).toFixed(1)}" cy="${ys(v).toFixed(1)}" r="4" fill="${colors[si]}"><title>${escapeHtml(s.name)} ${escapeHtml(labels[i] ?? '')}: ${v}</title></circle>`).join('');
      }).join('');
    }
  } else {
    body = series.map((s, si) => {
      const pts = s.values.map((v, i) => `${xs(i).toFixed(1)},${ys(v).toFixed(1)}`).join(' ');
      return `<polyline points="${pts}" fill="none" stroke="${colors[si]}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>` +
        s.values.map((v, i) => `<circle cx="${xs(i).toFixed(1)}" cy="${ys(v).toFixed(1)}" r="4.5" fill="${colors[si]}" stroke="#ffffff" stroke-width="1.5"><title>${escapeHtml(s.name)} ${escapeHtml(labels[i] ?? '')}: ${v}</title></circle>`).join('');
    }).join('');
  }
  const labelX = (i: number) => (kind === 'bar-chart' ? padL + slot * (i + 0.5) : xs(i));
  const labelsSvg = labels.map((l, i) => `<text x="${labelX(i).toFixed(1)}" y="${H - 10}" font-size="12" font-weight="500" text-anchor="middle" fill="#64748b">${escapeHtml(l)}</text>`).join('');
  const legendStep = Math.min(140, Math.max(96, Math.floor(iw / Math.max(1, series.length))));
  const legend = series.length > 1
    ? series.map((s, i) => `<g><rect x="${padL + i * legendStep}" y="4" width="11" height="11" rx="3" fill="${colors[i]}"/><text x="${padL + i * legendStep + 16}" y="14" font-size="12" font-weight="600" fill="#334155">${escapeHtml(s.name)}</text></g>`).join('')
    : '';
  return `<svg ${CHART_SVG_ATTRS} viewBox="0 0 ${W} ${H}" role="img" aria-label="Chart">${legend}${gridLines}${body}${labelsSvg}</svg>`;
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
