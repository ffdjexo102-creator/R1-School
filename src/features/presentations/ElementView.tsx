// ─── R1 Presentation Studio: canvas element renderer (M1) ────────────────────
'use client';

import React, { memo } from 'react';
import Image from 'next/image';
import type { PresentationElement, Slide, TableData, TextContent } from '@/lib/presentations/schema';
import { tableCellKey, tableCellStyle, textToPlain } from '@/lib/presentations/schema';
import { clampPolygonSides, polygonPoints } from '@/lib/presentations/geometry';
import { renderChartSvg } from '@/lib/presentations/html-mapping';
import { customCodeScope, slideSourceScope } from '@/lib/presentations/custom-code';
import { layoutFlowchart, layoutTimeline } from '@/lib/presentations/compose';

function cssAppearance(el: PresentationElement): React.CSSProperties {
  const a = el.appearance ?? {};
  const out: React.CSSProperties = {};
  if (a.fill) out.background = String(a.fill);
  if (a.stroke && (a.strokeWidth ?? 0) > 0) out.border = `${a.strokeWidth}px solid ${String(a.stroke)}`;
  if (a.radius) out.borderRadius = a.radius;
  if (a.opacity !== undefined) out.opacity = a.opacity;
  if (a.shadow?.enabled) {
    out.boxShadow = `${a.shadow.offsetX ?? 0}px ${a.shadow.offsetY ?? 2}px ${a.shadow.blur ?? 8}px ${String(a.shadow.color ?? 'rgba(0,0,0,0.18)')}`;
  }
  return out;
}

export function TextView({ content, kind }: { content: TextContent; kind: string }) {
  // `start`/`end` stay logical — each block sets dir="auto", so Arabic text
  // aligns to the right while Latin text keeps aligning to the left.
  const style: React.CSSProperties = {
    textAlign: content.alignment,
    lineHeight: content.lineHeight,
    letterSpacing: content.letterSpacing,
    width: '100%',
    height: '100%',
    overflow: content.overflow === 'hidden' ? 'hidden' : 'visible',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
  };
  const paras = content.paragraphs.map((p, i) => (
    <span key={i} style={{ display: 'block', marginBottom: p.spaceAfter ?? 0 }}>
      {p.runs.map((r, j) => (
        <span
          key={j}
          style={{
            fontFamily: r.fontFamily,
            fontSize: r.fontSize,
            fontWeight: r.weight === 'bold' ? 700 : 400,
            fontStyle: r.italic ? 'italic' : 'normal',
            textDecoration: r.underline ? 'underline' : 'none',
            color: r.color,
          }}
        >
          {r.text}
        </span>
      ))}
      {p.runs.every((r) => r.text === '') ? '\u00a0' : null}
    </span>
  ));
  if (kind === 'heading') return <h1 dir="auto" style={style}>{paras}</h1>;
  if (kind === 'subheading') return <h2 dir="auto" style={style}>{paras}</h2>;
  if (kind === 'quote') return <blockquote dir="auto" style={style}>{paras}</blockquote>;
  if (kind === 'list') {
    return (
      <ul dir="auto" style={{ ...style, paddingInlineStart: 24, margin: 0 }}>
        {content.paragraphs.map((p, i) => (
          <li key={i}>
            {p.runs.map((r, j) => (
              <span key={j} style={{ fontSize: r.fontSize, fontWeight: r.weight === 'bold' ? 700 : 400, color: r.color }}>{r.text}</span>
            ))}
          </li>
        ))}
      </ul>
    );
  }
  if (kind === 'numbered-list') {
    return (
      <ol dir="auto" style={{ ...style, paddingInlineStart: 24, margin: 0 }}>
        {content.paragraphs.map((p, i) => (
          <li key={i}>
            {p.runs.map((r, j) => (
              <span key={j} style={{ fontSize: r.fontSize, fontWeight: r.weight === 'bold' ? 700 : 400, color: r.color }}>{r.text}</span>
            ))}
          </li>
        ))}
      </ol>
    );
  }
  return <div dir="auto" style={style}>{paras}</div>;
}

/**
 * Non-destructive image renderer: the source URL is never rewritten.
 * fit/fill + focal point + fractional crop window + zoom reproduce the edit.
 */
export function CroppedImage({ el, src, alt }: { el: PresentationElement; src: string; alt: string }) {
  const fit = el.fit ?? el.imageSlot?.fit ?? 'fill';
  const focalX = el.focalX ?? el.imageSlot?.focalX ?? 0.5;
  const focalY = el.focalY ?? el.imageSlot?.focalY ?? 0.5;
  const slotCrop = el.imageSlot?.crop;
  const crop = el.crop ?? (slotCrop ? { ...slotCrop, zoom: 1 } : undefined);
  const radius = el.appearance?.radius;
  if (!crop) {
    return (
      <Image
        src={src} alt={alt} draggable={false}
        width={1600} height={900}
        style={{
          width: '100%', height: '100%',
          objectFit: fit === 'fit' ? 'contain' : 'cover',
          objectPosition: `${focalX * 100}% ${focalY * 100}%`,
          borderRadius: radius,
        }}
      />
    );
  }
  // Fractional crop window + centered zoom, reproduced exactly with
  // background sizing (browser-safe, no source rewrite).
  const zoom = crop.zoom ?? 1;
  const ew = Math.min(1, crop.w / zoom);
  const eh = Math.min(1, crop.h / zoom);
  const ecx = crop.x + (crop.w - ew) / 2;
  const ecy = crop.y + (crop.h - eh) / 2;
  const px = ew >= 1 ? 50 : (ecx / (1 - ew)) * 100;
  const py = eh >= 1 ? 50 : (ecy / (1 - eh)) * 100;
  return (
    <span
      role="img" aria-label={alt}
      style={{
        display: 'block', width: '100%', height: '100%', borderRadius: radius,
        backgroundImage: `url("${src.replace(/"/g, '%22')}")`,
        backgroundSize: `${100 / ew}% ${100 / eh}%`,
        backgroundPosition: `${px}% ${py}%`,
        backgroundRepeat: 'no-repeat',
        backgroundColor: '#f3f4f6',
      }}
    />
  );
}

/** Deterministic timeline rendering from structured events. */
export function TimelineView({ el }: { el: PresentationElement }) {
  const t = el.timelineData ?? { title: '', events: [] };
  const horizontal = el.w >= el.h;
  const laid = layoutTimeline(t, { x: 0, y: 0, w: el.w, h: el.h }, horizontal ? 'horizontal' : 'vertical');
  const sx = (x: number) => `${(x / Math.max(1, el.w)) * 100}%`;
  const sy = (y: number) => `${(y / Math.max(1, el.h)) * 100}%`;
  // Theme-aware: these have no per-element colour, so without an explicit ink
  // they inherit the app chrome and vanish on a light slide in dark mode.
  const ACCENT = 'var(--r1-diagram-accent, #047857)';
  const MUTED = 'var(--r1-diagram-muted, #78716C)';
  const TEXT = 'var(--r1-diagram-text, #111827)';
  const SURFACE = 'var(--r1-diagram-surface, #FFFFFF)';
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', opacity: el.appearance?.opacity, color: TEXT }}>
      {t.title ? <div style={{ fontWeight: 700, fontSize: Math.max(14, el.w * 0.028), marginBottom: 4, color: TEXT }}>{t.title}</div> : null}
      {/* axis */}
      <div style={{
        position: 'absolute',
        left: sx(Math.min(laid.axis.x1, laid.axis.x2)), top: sy(Math.min(laid.axis.y1, laid.axis.y2)),
        ...(horizontal
          ? { width: `${(Math.abs(laid.axis.x2 - laid.axis.x1) / Math.max(1, el.w)) * 100}%`, height: 3 }
          : { height: `${(Math.abs(laid.axis.y2 - laid.axis.y1) / Math.max(1, el.h)) * 100}%`, width: 3 }),
        background: ACCENT, borderRadius: 2,
      }} />
      {laid.nodes.map((n) => (
        <div key={n.id} style={{ position: 'absolute', left: sx(n.x), top: sy(n.y), transform: 'translate(-50%,-50%)', textAlign: 'center', maxWidth: horizontal ? `${90 / Math.max(1, laid.nodes.length)}%` : '70%' }}>
          <div style={{ width: 14, height: 14, borderRadius: '50%', background: ACCENT, border: `3px solid ${SURFACE}`, boxShadow: `0 0 0 2px ${ACCENT}`, margin: '0 auto 4px' }} />
          <div style={{ fontWeight: 700, fontSize: 13, lineHeight: 1.2, color: TEXT }}>{n.label}</div>
          {n.date ? <div style={{ fontSize: 11, color: MUTED }}>{n.date}</div> : null}
        </div>
      ))}
    </div>
  );
}

/** Deterministic flowchart rendering from structured nodes/edges. */
export function FlowchartView({ el }: { el: PresentationElement }) {
  const d = el.diagramData ?? { title: '', nodes: [], edges: [] };
  const laid = layoutFlowchart(d, { x: 0, y: 0, w: el.w, h: el.h });
  const px = (x: number) => `${(x / Math.max(1, el.w)) * 100}%`;
  const py = (y: number) => `${(y / Math.max(1, el.h)) * 100}%`;
  const ACCENT = 'var(--r1-diagram-accent, #047857)';
  const TEXT = 'var(--r1-diagram-text, #111827)';
  const SURFACE = 'var(--r1-diagram-surface, #FFFFFF)';
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', opacity: el.appearance?.opacity, color: TEXT }}>
      {d.title ? <div style={{ fontWeight: 700, fontSize: Math.max(14, el.w * 0.028), marginBottom: 4, color: TEXT }}>{d.title}</div> : null}
      <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
        <defs>
          <marker id={`fl-${el.id}`} markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
            <path d="M0,0 L6,3 L0,6" fill="none" strokeWidth={1.5} style={{ stroke: ACCENT }} />
          </marker>
        </defs>
        {laid.edges.map((e) => (
          <line key={e.id} x1={px(e.x1)} y1={py(e.y1)} x2={px(e.x2)} y2={py(e.y2)} strokeWidth={2} markerEnd={`url(#fl-${el.id})`} style={{ stroke: ACCENT }} />
        ))}
      </svg>
      {laid.nodes.map((n) => (
        <div key={n.id} style={{
          position: 'absolute', left: px(n.x), top: py(n.y),
          width: `${(n.w / Math.max(1, el.w)) * 100}%`, height: `${(n.h / Math.max(1, el.h)) * 100}%`,
          background: SURFACE, border: `2px solid ${ACCENT}`, borderRadius: 10,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 13, fontWeight: 600, padding: 4, textAlign: 'center', color: TEXT,
        }}>
          {n.label}
        </div>
      ))}
    </div>
  );
}

/**
 * A custom HTML/CSS/JS block (M10), rendered where the author put it: the
 * markup and scoped styles live directly in the slide DOM, so the slide stays
 * inspectable, selectable and editable — no frame, no flattened image. The
 * block's script is deliberately NOT executed here; authored behaviour runs in
 * a sandboxed runtime (Present mode, the exported file, or the block's Run
 * preview), never in the editor origin.
 */
function CustomCodeView({ el }: { el: PresentationElement }) {
  const scope = customCodeScope(el.id);
  const code = el.code ?? { html: '', css: '', js: '' };
  return (
    <div style={{ width: '100%', height: '100%', overflow: 'hidden' }} data-r1cc-editor={el.id}>
      <style>{code.css}</style>
      <div
        className={scope}
        data-r1cc
        style={{ width: '100%', height: '100%' }}
        dangerouslySetInnerHTML={{ __html: code.html }}
      />
    </div>
  );
}

/**
 * The slide-level canonical scene (Phase 2). Renders beneath native elements:
 * slide background → source base → native elements (layerIndex) → overlays.
 * Markup and slide-scoped styles live in the slide DOM so the scene stays
 * inspectable; the slide's script is NEVER executed here — only in the
 * sandboxed Run preview, present-mode sandbox, or the exported file.
 */
export function SlideSourceView({ slide }: { slide: Slide }) {
  const src = slide.source;
  if (!src) return null;
  const scope = slideSourceScope(slide.id);
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }} data-r1-slide-source={slide.id}>
      <style>{src.css}</style>
      <div
        className={scope}
        data-r1-slide-root
        style={{ width: '100%', height: '100%' }}
        dangerouslySetInnerHTML={{ __html: src.html }}
      />
    </div>
  );
}

function ElementViewInner({ el }: { el: PresentationElement }) {
  if (el.hidden) return null;
  switch (el.kind) {
    case 'html':
      return <CustomCodeView el={el} />;
    case 'heading': case 'subheading': case 'paragraph': case 'caption':
    case 'quote': case 'label': case 'list': case 'numbered-list':
    case 'slide-title': case 'header': case 'footer': case 'page-number':
    case 'citation': case 'metric':
      return el.text ? <TextView content={el.text} kind={el.kind} /> : null;
    case 'callout': case 'stat-card':
      return (
        <div style={{ ...cssAppearance(el), width: '100%', height: '100%', padding: 16 }}>
          {el.text ? <TextView content={el.text} kind={el.kind} /> : null}
        </div>
      );
    case 'rect': case 'rounded-rect': case 'media-frame': {
      // Video/audio media (Phase 7): a signed-URL `imageUrl` with video/audio
      // mime rides on media-frame; playback config lives in metadata.media.
      if (el.kind === 'media-frame' && el.imageUrl && /\.(mp4|webm|mp3|wav)([?#]|$)/i.test(el.imageUrl)) {
        const pb = (((el.metadata as Record<string, unknown> | undefined)?.media ?? {}) as Record<string, unknown>);
        const src = el.imageUrl;
        const common = {
          src,
          autoPlay: Boolean(pb.autoplay),
          loop: Boolean(pb.loop),
          muted: Boolean(pb.muted),
          controls: true,
          style: { width: '100%', height: '100%', objectFit: 'contain' as const },
        };
        return /\.(mp4|webm)([?#]|$)/i.test(src) ? <video {...common} /> : <audio {...common} />;
      }
      return <div style={{ ...cssAppearance(el), width: '100%', height: '100%' }} />;
    }
    case 'circle': case 'ellipse':
      // A circle/ellipse is always a true 50% round — a pixel radius cannot
      // express an ellipse on a non-square box (it degrades to a pill).
      return <div style={{ ...cssAppearance(el), borderRadius: '50%', width: '100%', height: '100%' }} />;
    case 'polygon': {
      const a = el.appearance ?? {};
      const sides = clampPolygonSides(a.sides ?? 6);
      const fill = String(a.fill ?? '#3b82f6');
      const sw = a.strokeWidth ?? 2;
      const stroke = String(a.stroke ?? '#1e40af');
      const shadow = a.shadow?.enabled
        ? { boxShadow: `${a.shadow.offsetX ?? 0}px ${a.shadow.offsetY ?? 2}px ${a.shadow.blur ?? 8}px ${String(a.shadow.color ?? 'rgba(0,0,0,0.18)')}` }
        : {};
      return (
        <div style={{ width: '100%', height: '100%', opacity: a.opacity, ...shadow }}>
          <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ overflow: 'visible', display: 'block' }}>
            <polygon
              points={polygonPoints(sides)}
              fill={fill}
              stroke={sw > 0 ? stroke : 'none'}
              strokeWidth={sw}
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );
    }
    case 'line': case 'arrow': case 'divider': case 'diagram-connector': {
      const stroke = String(el.appearance?.stroke ?? '#374151');
      const sw = el.appearance?.strokeWidth ?? 2;
      const withMarker = el.kind === 'arrow' || el.kind === 'diagram-connector';
      const marker = withMarker ? (
        <defs>
          <marker id={`ah-${el.id}`} markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
            <path d="M0,0 L6,3 L0,6" fill="none" stroke={stroke} strokeWidth={1.5} />
          </marker>
        </defs>
      ) : null;
      return (
        <svg width="100%" height="100%" style={{ overflow: 'visible' }}>
          {marker}
          <line x1={0} y1="50%" x2="100%" y2="50%" stroke={stroke} strokeWidth={sw} markerEnd={withMarker ? `url(#ah-${el.id})` : undefined} />
        </svg>
      );
    }
    case 'image': {
      const body = el.imageUrl ? (
        <CroppedImage el={el} src={el.imageUrl} alt="" />
      ) : (
        <div style={{ width: '100%', height: '100%', background: '#f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', fontSize: 14 }}>No image</div>
      );
      // Opacity lives on the element, not the pixels: wrap only when set so
      // the default DOM is untouched.
      return el.appearance?.opacity === undefined ? body : (
        <span style={{ display: 'block', width: '100%', height: '100%', opacity: el.appearance.opacity }}>{body}</span>
      );
    }
    case 'image-slot': {
      const subject = el.imageSlot?.subject ?? 'Image needed';
      return el.imageSlot?.status === 'filled' && el.imageSlot?.imageUrl ? (
        <CroppedImage el={el} src={el.imageSlot.imageUrl} alt={subject} />
      ) : (
        <div style={{ width: '100%', height: '100%', border: '2px dashed #9ca3af', background: '#f9fafb', color: '#4b5563', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 12, fontSize: 15 }}>
          Image needed: {subject}
        </div>
      );
    }
    case 'table': {
      const t: TableData = el.tableData ?? { headers: [], rows: [], style: {}, cells: {} };
      const style = t.style ?? {};
      const borderColor = style.borderColor ?? '#d1d5db';
      const borderWidth = style.borderWidth ?? 1;
      const border = borderWidth > 0 ? `${borderWidth}px solid ${borderColor}` : 'none';
      const fontSize = style.fontSize ?? 15;
      const cell = (header: boolean, row: number, col: number, text: string, key: string) => {
        const cs = tableCellStyle(t, header, row, col);
        return header ? (
          <th
            key={key} dir="auto" data-cell={tableCellKey(0, col)}
            style={{ border, padding: '6px 10px', background: cs.background, color: cs.color, fontSize }}
          >
            {text}
          </th>
        ) : (
          <td
            key={key} dir="auto" data-cell={tableCellKey(row + 1, col)}
            style={{ border, padding: '6px 10px', background: cs.background, color: cs.color, fontSize }}
          >
            {text}
          </td>
        );
      };
      return (
        <table style={{ borderCollapse: 'collapse', width: '100%', opacity: el.appearance?.opacity }}>
          <thead>
            <tr>{t.headers.map((h, i) => cell(true, 0, i, h, `h${i}`))}</tr>
          </thead>
          <tbody>
            {t.rows.map((r, i) => (
              <tr key={i}>{r.map((c, j) => cell(false, i, j, c, `${i}-${j}`))}</tr>
            ))}
          </tbody>
        </table>
      );
    }
    case 'bar-chart': case 'line-chart': case 'pie-chart': case 'donut-chart': case 'area-chart':
      return <div style={{ width: '100%', height: '100%', opacity: el.appearance?.opacity }} dangerouslySetInnerHTML={{ __html: renderChartSvg(el) }} />;
    case 'timeline': {
      return <TimelineView el={el} />;
    }
    case 'flowchart': {
      return <FlowchartView el={el} />;
    }
    case 'diagram-node':
      return (
        <div style={{ ...cssAppearance(el), width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 8 }}>
          {el.text ? <TextView content={el.text} kind="paragraph" /> : null}
        </div>
      );
    default:
      return null;
  }
}

/** Memoized: canvas re-renders only the elements whose object identity changed. */
export const ElementView = memo(ElementViewInner);
