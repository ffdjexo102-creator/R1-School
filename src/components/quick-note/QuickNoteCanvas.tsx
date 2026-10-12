'use client';

/**
 * R1 University — Quick Note drawing canvas.
 *
 * Vector strokes over Pointer Events (mouse / touch / stylus / Apple Pencil
 * via `touch-action: none`). In-progress pointer data stays in refs and is
 * painted directly — React state only changes when a stroke is committed,
 * erased, undone or redone, so drawing stays smooth on low-end devices.
 * The eraser removes whole strokes on contact (hit-test); shapes
 * (rectangle / ellipse / line / arrow) are drag-defined 2-point strokes.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuickNote } from '@/context/QuickNoteContext';
import { createStrokeId, resolveStrokeColor, type Stroke, type StrokePoint } from '@/components/quick-note/types';
import { arrowHeadPoints, normalizeRect, segmentAngle, strokeHitTest } from '@/components/quick-note/geometry';

const ERASER_RADIUS = 10;
const MIN_SHAPE_SIZE = 3;

function isDarkTheme(): boolean {
  return (
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('dark')
  );
}

function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  dark: boolean,
): void {
  const pts = stroke.points;
  if (pts.length === 0) return;
  ctx.strokeStyle = resolveStrokeColor(stroke.colorId, dark);
  ctx.fillStyle = resolveStrokeColor(stroke.colorId, dark);
  ctx.lineWidth = stroke.lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (stroke.tool === 'pen') {
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, stroke.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    return;
  }

  const a = pts[0];
  const b = pts[pts.length - 1];
  if (stroke.tool === 'rect') {
    const r = normalizeRect(a.x, a.y, b.x, b.y);
    ctx.strokeRect(r.x, r.y, Math.max(r.w, 0.5), Math.max(r.h, 0.5));
  } else if (stroke.tool === 'ellipse') {
    const r = normalizeRect(a.x, a.y, b.x, b.y);
    ctx.beginPath();
    ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, Math.max(r.w / 2, 0.5), Math.max(r.h / 2, 0.5), 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (stroke.tool === 'line' || stroke.tool === 'arrow') {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    if (stroke.tool === 'arrow') {
      const angle = segmentAngle(a, b);
      const head = arrowHeadPoints(b, angle, Math.max(8, stroke.lineWidth * 4));
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(head.left.x, head.left.y);
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(head.right.x, head.right.y);
      ctx.stroke();
    }
  }
}

export function QuickNoteCanvas() {
  const {
    strokes, addStroke, commitStrokes, tool, colorId, lineWidth, undo, redo,
  } = useQuickNote();

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dark, setDark] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 280 });

  const activeRef = useRef(false);
  const pointsRef = useRef<StrokePoint[]>([]);
  const previewRef = useRef<{ start: StrokePoint; end: StrokePoint } | null>(null);
  const rafRef = useRef(0);
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
  const toolRef = useRef(tool);
  toolRef.current = tool;

  useEffect(() => {
    setDark(isDarkTheme());
    const obs = new MutationObserver(() => setDark(isDarkTheme()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  // Track container width (panel resizes) with DPR-aware backing store.
  // Guarded: ResizeObserver is unavailable in SSR / jsdom test envs, where
  // the canvas simply stays at its fallback size.
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    if (typeof ResizeObserver === 'undefined' || typeof window === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = 280;
      setSize({ w, h });
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  const render = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    const currentDark = isDarkTheme();
    for (const s of strokesRef.current) drawStroke(ctx, s, currentDark);
    const preview = previewRef.current;
    if (preview) {
      const t = toolRef.current;
      if (t !== 'pen' && t !== 'eraser') {
        drawStroke(
          ctx,
          { id: 'preview', tool: t, colorId, lineWidth, points: [preview.start, preview.end] },
          currentDark,
        );
      } else if (t === 'pen' && pointsRef.current.length > 0) {
        drawStroke(
          ctx,
          { id: 'preview', tool: 'pen', colorId, lineWidth, points: pointsRef.current },
          currentDark,
        );
      }
    }
    void dark;
    void size;
  }, [colorId, lineWidth, dark, size]);

  useEffect(() => {
    render();
  }, [render, strokes]);

  const scheduleRender = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => render());
  }, [render]);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const getPos = (e: React.PointerEvent): StrokePoint => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return {
      x: e.clientX - (rect?.left ?? 0),
      y: e.clientY - (rect?.top ?? 0),
    };
  };

  const eraseAt = (p: StrokePoint): void => {
    const next = strokesRef.current.filter(
      (s) => !strokeHitTest(s.points, p, ERASER_RADIUS, s.tool !== 'pen'),
    );
    if (next.length !== strokesRef.current.length) {
      commitStrokes(next);
      scheduleRender();
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    canvasRef.current?.setPointerCapture?.(e.pointerId);
    const p = getPos(e);
    if (toolRef.current === 'eraser') {
      activeRef.current = true;
      eraseAt(p);
      return;
    }
    activeRef.current = true;
    pointsRef.current = [p];
    previewRef.current = { start: p, end: p };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeRef.current) return;
    e.preventDefault();
    const p = getPos(e);
    const t = toolRef.current;
    if (t === 'eraser') {
      eraseAt(p);
      return;
    }
    if (t === 'pen') {
      const pts = pointsRef.current;
      const last = pts[pts.length - 1];
      // Coalesce sub-pixel jitter without a state update.
      if (last && Math.hypot(p.x - last.x, p.y - last.y) < 1.2) return;
      pts.push(p);
      previewRef.current = { start: pts[0], end: p };
      scheduleRender();
      return;
    }
    // Shape tools: update the drag end, repaint preview.
    if (previewRef.current) {
      previewRef.current = { start: previewRef.current.start, end: p };
      scheduleRender();
    }
  };

  const endStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeRef.current) return;
    activeRef.current = false;
    try {
      canvasRef.current?.releasePointerCapture?.(e.pointerId);
    } catch {
      /* ignore */
    }
    const t = toolRef.current;
    if (t === 'eraser') {
      scheduleRender();
      return;
    }
    const preview = previewRef.current;
    previewRef.current = null;
    if (t === 'pen') {
      const pts = pointsRef.current;
      pointsRef.current = [];
      if (pts.length > 0) {
        addStroke({ id: createStrokeId(), tool: 'pen', colorId, lineWidth, points: pts });
      }
    } else if (preview) {
      const { start, end } = preview;
      const isShape =
        t === 'rect' || t === 'ellipse'
          ? Math.abs(end.x - start.x) >= MIN_SHAPE_SIZE ||
            Math.abs(end.y - start.y) >= MIN_SHAPE_SIZE
          : Math.hypot(end.x - start.x, end.y - start.y) >= MIN_SHAPE_SIZE;
      if (isShape) {
        addStroke({ id: createStrokeId(), tool: t, colorId, lineWidth, points: [start, end] });
      }
    }
    scheduleRender();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
    }
  };

  return (
    <div ref={containerRef} className="w-full">
      <canvas
        ref={canvasRef}
        aria-label="Quick Note drawing canvas. Draw with mouse, touch, or stylus."
        role="img"
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endStroke}
        onPointerCancel={endStroke}
        data-testid="quick-note-canvas"
        className="qn-canvas block h-[280px] w-full cursor-crosshair rounded-lg border border-slate-200 bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-slate-700 dark:bg-slate-950"
        style={{ width: '100%', height: 280, touchAction: 'none' }}
      />
      <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
        Draw with mouse, touch, or stylus. Ctrl/⌘+Z undo, Ctrl/⌘+Shift+Z redo.
      </p>
    </div>
  );
}
