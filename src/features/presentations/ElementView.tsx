// ─── R1 Presentation Studio: canvas element renderer (M1) ────────────────────
'use client';

import React, { memo } from 'react';
import Image from 'next/image';
import type { PresentationElement, Slide, TableData, TextContent } from '@/lib/presentations/schema';
import { tableCellKey, tableCellStyle, textToPlain } from '@/lib/presentations/schema';
import { clampPolygonSides, polygonPoints } from '@/lib/presentations/geometry';
import { renderChartSvg } from '@/lib/presentations/html-mapping';
import { customCodeScope, slideSourceScope } from '@/lib/presentations/custom-code';
import { htmlFragmentSteps } from '@/lib/presentations/build';
import { layoutFlowchart, layoutTimeline } from '@/lib/presentations/compose';
import { inferIconForText, renderR1IconSvg, renderSubjectIllustrationSvg } from '@/lib/presentations/icons';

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
        unoptimized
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
  const LINE = 'var(--r1-diagram-line, #E2E8F0)';
  if (!horizontal) {
    return (
      <div style={{ position: 'relative', width: '100%', height: '100%', opacity: el.appearance?.opacity, color: TEXT, display: 'flex', flexDirection: 'column', gap: 8, overflow: 'hidden' }}>
        {t.title ? <div style={{ fontWeight: 700, fontSize: Math.max(16, el.w * 0.024), marginBottom: 4, color: TEXT }}>{t.title}</div> : null}
        <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
          <div style={{
            position: 'absolute',
            left: 44,
            top: sy(Math.min(laid.axis.y1, laid.axis.y2)),
            height: `${(Math.abs(laid.axis.y2 - laid.axis.y1) / Math.max(1, el.h)) * 100}%`,
            width: 3,
            transform: 'translateX(-50%)',
            background: MUTED,
            opacity: 0.45,
            borderRadius: 2,
          }} />
          {laid.nodes.map((n) => (
            <div key={n.id} style={{ position: 'absolute', left: 44, top: sy(n.y), transform: 'translateY(-50%)', display: 'flex', alignItems: 'center', gap: 16 }}>
              <div style={{ width: 16, height: 16, borderRadius: '50%', background: ACCENT, border: `3px solid ${SURFACE}`, boxShadow: `0 0 0 2px ${ACCENT}`, transform: 'translateX(-50%)', flexShrink: 0 }} />
              <div style={{ background: SURFACE, border: `1px solid ${LINE}`, borderRadius: 12, padding: '10px 14px', minWidth: 140 }}>
                {n.date ? <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: ACCENT, marginBottom: 3 }}>{n.date}</div> : null}
                <div style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.25, color: TEXT }}>{n.label}</div>
                {n.description ? <div style={{ fontSize: 13, lineHeight: 1.35, color: MUTED, marginTop: 4 }}>{n.description}</div> : null}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }
  const cols = Math.max(1, laid.nodes.length);
  return (
    <div style={{ width: '100%', height: '100%', opacity: el.appearance?.opacity, color: TEXT, display: 'flex', flexDirection: 'column', gap: 8, overflow: 'hidden' }}>
      {t.title ? <div style={{ fontWeight: 700, fontSize: Math.max(16, el.w * 0.024), color: TEXT, flexShrink: 0 }}>{t.title}</div> : null}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'grid',
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          gridTemplateRows: 'minmax(0, 1fr) 24px minmax(0, 1fr)',
          columnGap: 12,
          rowGap: 6,
          alignItems: 'center',
          position: 'relative',
        }}
      >
        {/* Horizontal axis rail strictly confined to middle row */}
        <div
          aria-hidden="true"
          style={{
            gridColumn: '1 / -1',
            gridRow: 2,
            height: 3,
            width: '100%',
            background: MUTED,
            opacity: 0.45,
            borderRadius: 2,
            alignSelf: 'center',
            zIndex: 0,
          }}
        />
        {laid.nodes.map((n, i) => {
          const above = i % 2 === 0;
          return (
            <React.Fragment key={n.id}>
              <div
                style={{
                  gridColumn: i + 1,
                  gridRow: above ? 1 : 3,
                  alignSelf: above ? 'end' : 'start',
                  minWidth: 0,
                  maxHeight: '100%',
                  overflow: 'hidden',
                  background: SURFACE,
                  border: `1px solid ${LINE}`,
                  borderRadius: 12,
                  padding: el.h >= 300 ? '10px 12px' : '7px 10px',
                  boxShadow: '0 8px 20px -8px rgba(15,23,42,0.14)',
                  textAlign: 'start',
                  overflowWrap: 'break-word',
                }}
              >
                {n.date ? <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: ACCENT, marginBottom: 3 }}>{n.date}</div> : null}
                <div style={{ fontWeight: 700, fontSize: el.h >= 300 ? 15 : 13.5, lineHeight: 1.25, color: TEXT }}>{n.label}</div>
                {n.description ? <div style={{ fontSize: 12.5, lineHeight: 1.35, color: MUTED, marginTop: 4 }}>{n.description}</div> : null}
              </div>
              <div
                aria-hidden="true"
                style={{
                  gridColumn: i + 1,
                  gridRow: 2,
                  justifySelf: 'center',
                  alignSelf: 'center',
                  width: 16,
                  height: 16,
                  borderRadius: '50%',
                  background: ACCENT,
                  border: `3px solid ${SURFACE}`,
                  boxShadow: `0 0 0 2px ${ACCENT}`,
                  zIndex: 1,
                }}
              />
            </React.Fragment>
          );
        })}
      </div>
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
  const MUTED = 'var(--r1-diagram-muted, #64748B)';
  const LINE = 'var(--r1-diagram-line, #E2E8F0)';
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', opacity: el.appearance?.opacity, color: TEXT }}>
      {d.title ? <div style={{ fontWeight: 700, fontSize: Math.max(16, el.w * 0.024), marginBottom: 6, color: TEXT }}>{d.title}</div> : null}
      <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
        <defs>
          <marker id={`fl-${el.id}`} markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
            <path d="M0,0 L6,3 L0,6" fill="none" strokeWidth={1.5} style={{ stroke: ACCENT }} />
          </marker>
        </defs>
        {laid.edges.map((e) => (
          <line key={e.id} x1={px(e.x1)} y1={py(e.y1)} x2={px(e.x2)} y2={py(e.y2)} strokeWidth={2.5} markerEnd={`url(#fl-${el.id})`} style={{ stroke: ACCENT, opacity: 0.8 }} />
        ))}
      </svg>
      {laid.edges.filter((e) => e.label).map((e) => (
        <div key={`${e.id}-lbl`} style={{
          position: 'absolute', left: px((e.x1 + e.x2) / 2), top: py((e.y1 + e.y2) / 2),
          transform: 'translate(-50%,-50%)', background: SURFACE, color: MUTED,
          fontSize: 12, fontWeight: 600, padding: '2px 8px', borderRadius: 999, border: `1px solid ${LINE}`,
        }}>
          {e.label}
        </div>
      ))}
      {laid.nodes.map((n, idx) => (
        <div key={n.id} style={{
          position: 'absolute', left: px(n.x), top: py(n.y),
          width: `${(n.w / Math.max(1, el.w)) * 100}%`, height: `${(n.h / Math.max(1, el.h)) * 100}%`,
          background: SURFACE, border: `2px solid ${ACCENT}`, borderRadius: 12,
          boxShadow: '0 8px 20px -8px rgba(15,23,42,0.14)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          fontSize: 15, fontWeight: 700, padding: '8px 12px', textAlign: 'center', color: TEXT,
        }}>
          <span style={{
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            width: 22, height: 22, borderRadius: 6, background: ACCENT, color: '#ffffff',
            fontSize: 12, fontWeight: 700, flexShrink: 0,
          }}>
            {idx + 1}
          </span>
          <span>{n.label}</span>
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
export function SlideSourceView({
  slide,
  revealedFragmentStep,
  reduced,
}: {
  slide: Slide;
  revealedFragmentStep?: number;
  reduced?: boolean;
}) {
  const src = slide.source;
  if (!src) return null;
  const scope = slideSourceScope(slide.id);
  let fragmentCss = '';
  if (revealedFragmentStep !== undefined && !reduced && slide.buildMode === 'manual') {
    const steps = htmlFragmentSteps(slide);
    if (steps.length > 0) {
      const threshold =
        revealedFragmentStep <= 0 ? 0 : (steps[revealedFragmentStep - 1] ?? steps[steps.length - 1] ?? 0);
      const hidden = steps.filter((n) => n > threshold);
      const baseTransition = `.${scope} [data-fragment] { transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1), transform 260ms cubic-bezier(0.22, 1, 0.36, 1); }`;
      if (hidden.length > 0) {
        const selectors = hidden.map((n) => `.${scope} [data-fragment="${n}"]`).join(', ');
        fragmentCss = `${baseTransition}\n${selectors} { opacity: 0; transform: translateY(14px); pointer-events: none; }`;
      } else {
        fragmentCss = baseTransition;
      }
    }
  }
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }} data-r1-slide-source={slide.id}>
      <style>{fragmentCss ? `${src.css}\n${fragmentCss}` : src.css}</style>
      <div
        className={scope}
        data-r1-slide-root
        style={{ width: '100%', height: '100%' }}
        dangerouslySetInnerHTML={{ __html: src.html }}
      />
    </div>
  );
}

function renderStatusPill(text: string): React.ReactNode {
  const key = text.trim().toLowerCase();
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
  if (!s) return text;
  return (
    <span style={{
      display: 'inline-block', padding: '3px 10px', borderRadius: 999,
      fontSize: 13, fontWeight: 700, background: s.bg, color: s.fg, border: `1px solid ${s.border}`, lineHeight: 1.25,
    }}>
      {text.trim()}
    </span>
  );
}

function StatCardView({ el }: { el: PresentationElement }) {
  const txt = el.text;
  const lines = (txt?.paragraphs ?? [])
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
  const a = cssAppearance(el);
  const fill = a.background ?? 'var(--r1-diagram-surface, #ffffff)';
  const border = a.border ?? '1px solid var(--r1-diagram-line, #e2e8f0)';
  const radius = a.borderRadius ?? 16;
  const iconSvg = renderR1IconSvg(inferIconForText(lines.map((l) => l.text).join(' ')), { size: 17 });
  if (lines.length >= 2 && (lines[0].fontSize ?? 24) <= 36) {
    const valSize = Math.max(lines[0].fontSize ?? 48, 48);
    const valColor = lines[0].color ?? 'var(--r1-diagram-text, #0f172a)';
    const lblSize = Math.max(lines[1].fontSize ?? 18, 16);
    const lblColor = lines[1].color ?? 'var(--r1-diagram-muted, #475569)';
    return (
      <div style={{
        ...a, position: 'relative', width: '100%', height: '100%', padding: '24px 26px',
        background: fill, border, borderRadius: radius,
        boxShadow: a.boxShadow ?? '0 12px 28px -12px rgba(15,23,42,0.14)',
        display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 8,
      }}>
        <div style={{ position: 'absolute', top: 0, left: 22, right: 22, height: 4, borderRadius: '0 0 4px 4px', background: 'var(--r1-diagram-accent, #047857)' }} />
        <div
          style={{
            position: 'absolute', top: 20, right: 20, width: 32, height: 32, borderRadius: 10,
            background: 'rgba(16,185,129,0.1)', color: 'var(--r1-diagram-accent, #047857)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
          dangerouslySetInnerHTML={{ __html: iconSvg }}
        />
        <div style={{
          fontFamily: 'var(--r1-font-display, Charter, Georgia, serif)', fontSize: valSize,
          fontWeight: 700, lineHeight: 1.05, letterSpacing: '-0.02em', color: valColor, paddingRight: 38,
        }}>
          {lines[0].text}
        </div>
        <div>
          <div style={{ fontSize: lblSize, fontWeight: 600, lineHeight: 1.3, color: lblColor }}>{lines[1].text}</div>
          {lines.slice(2).map((d, idx) => (
            <div key={idx} style={{ fontSize: 13, fontWeight: 700, color: 'var(--r1-diagram-accent, #047857)', marginTop: 2 }}>{d.text}</div>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div style={{ ...a, position: 'relative', width: '100%', height: '100%', padding: '24px 26px', background: fill, border, borderRadius: radius, boxShadow: a.boxShadow ?? '0 12px 28px -12px rgba(15,23,42,0.14)' }}>
      <div style={{ position: 'absolute', top: 0, left: 22, right: 22, height: 4, borderRadius: '0 0 4px 4px', background: 'var(--r1-diagram-accent, #047857)' }} />
      {txt ? <TextView content={txt} kind={el.kind} /> : null}
    </div>
  );
}

function ElementViewInner({ el }: { el: PresentationElement }) {
  if (el.hidden) return null;
  switch (el.kind) {
    case 'html':
      return <CustomCodeView el={el} />;
    case 'heading': case 'subheading': case 'paragraph': case 'caption':
    case 'label': case 'list': case 'numbered-list':
    case 'slide-title': case 'header': case 'footer': case 'page-number':
    case 'citation': case 'metric':
      return el.text ? <TextView content={el.text} kind={el.kind} /> : null;
    case 'quote':
      return el.text ? (
        <div style={{ width: '100%', height: '100%', borderLeft: '4px solid var(--r1-diagram-accent, #047857)', paddingLeft: 24, display: 'flex', alignItems: 'center' }}>
          <TextView content={el.text} kind="quote" />
        </div>
      ) : null;
    case 'stat-card':
      return <StatCardView el={el} />;
    case 'callout':
      return (
        <div style={{
          ...cssAppearance(el),
          width: '100%', height: '100%', padding: '16px 20px',
          borderLeft: '4px solid var(--r1-diagram-accent, #047857)',
          borderRadius: el.appearance?.radius ?? 12,
        }}>
          {el.text ? <TextView content={el.text} kind={el.kind} /> : null}
        </div>
      );
    case 'rect': case 'rounded-rect': case 'media-frame': {
      // Video/audio media (Phase 7 + Studio 4.0 offline packages): signed-URL,
      // blob:, or data: media rides on `media-frame`; config lives in metadata.media.
      if (el.kind === 'media-frame' && el.imageUrl) {
        const pb = (((el.metadata as Record<string, unknown> | undefined)?.media ?? {}) as Record<string, unknown>);
        const src = el.imageUrl;
        const metaKind = typeof pb.kind === 'string' ? pb.kind.toLowerCase() : '';
        const metaMime = typeof pb.mimeType === 'string' ? pb.mimeType.toLowerCase() : '';
        const isVideo =
          /\.(mp4|webm)([?#]|$)/i.test(src) ||
          /^data:video\//i.test(src) ||
          metaKind === 'video' ||
          metaMime.startsWith('video/');
        const isAudio =
          !isVideo &&
          (/\.(mp3|wav|ogg|m4a)([?#]|$)/i.test(src) ||
            /^data:audio\//i.test(src) ||
            metaKind === 'audio' ||
            metaMime.startsWith('audio/'));
        if (isVideo || isAudio) {
          const common = {
            src,
            autoPlay: Boolean(pb.autoplay),
            loop: Boolean(pb.loop),
            muted: Boolean(pb.muted),
            controls: true,
            style: { width: '100%', height: '100%', objectFit: 'contain' as const },
          };
          return isVideo ? <video {...common} /> : <audio {...common} />;
        }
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
        <div
          style={{ width: '100%', height: '100%' }}
          role="img"
          aria-label={subject}
          dangerouslySetInnerHTML={{ __html: renderSubjectIllustrationSvg(subject) }}
        />
      );
    }
    case 'table': {
      const t: TableData = el.tableData ?? { headers: [], rows: [], style: {}, cells: {} };
      const style = t.style ?? {};
      const hasExplicitBorder = style.borderColor !== undefined || style.borderWidth !== undefined;
      const borderColor = style.borderColor ?? '#d1d5db';
      const borderWidth = style.borderWidth ?? 1;
      const border = borderWidth > 0 ? `${borderWidth}px solid ${borderColor}` : 'none';
      const fontSize = style.fontSize ?? 15;
      const cell = (header: boolean, row: number, col: number, text: string, key: string) => {
        const cs = tableCellStyle(t, header, row, col);
        const hasOverride = Boolean((t.cells ?? {})[`${header ? 0 : row + 1}:${col}`]);
        const bgVal = header
          ? (cs.background === '#f9fafb' && !style.headerBackground && !hasOverride ? 'var(--r1-diagram-surface, #f8fafc)' : cs.background)
          : (cs.background ?? (row % 2 === 1 ? 'rgba(148, 163, 184, 0.06)' : undefined));
        const borderStyle: React.CSSProperties = hasExplicitBorder
          ? { border }
          : header
            ? { border: 'none', borderBottom: '2px solid var(--r1-diagram-accent, #047857)' }
            : { border: 'none', borderBottom: '1px solid var(--r1-diagram-line, #e2e8f0)' };
        const rendered = !header && !hasOverride && !cs.color ? renderStatusPill(text) : text;
        return header ? (
          <th
            key={key} dir="auto" data-cell={tableCellKey(0, col)}
            style={{ ...borderStyle, padding: '12px 16px', textAlign: 'start', background: bgVal, color: cs.color, fontSize: Math.max(13, fontSize - 2), fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase' }}
          >
            {rendered}
          </th>
        ) : (
          <td
            key={key} dir="auto" data-cell={tableCellKey(row + 1, col)}
            style={{ ...borderStyle, padding: '12px 16px', textAlign: 'start', background: bgVal, color: cs.color, fontSize }}
          >
            {rendered}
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
