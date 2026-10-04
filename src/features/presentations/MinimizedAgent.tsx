// ─── R1 Presentation Studio: minimized agent ─────────────────────────────────
// The minimized agent is a viewport-anchored pill, not a layout change.
//
// Contract:
//   • The conversation is NEVER unmounted while minimized — Studio keeps the
//     AgentPanel mounted hidden, so this pill is pure chrome around it.
//   • Default anchor is the top-right viewport edge (x = 100%, y = 0),
//     shifted by its own dimensions and a small margin so it stays visible.
//   • The pill is `position: fixed`, so minimizing never shifts the editor
//     grid, the canvas, the filmstrip or the toolbar.
//   • Dragging is pointer-based, clamped to the viewport on every move and on
//     resize, so the pill can never end up off-screen.
//   • Motion is `motion-safe` only; keyboard and screen-reader behaviour is a
//     plain button (Enter/Space restores, Escape restores, focus is visible).

'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useI18n } from '@/lib/i18n/provider';
import { cn } from '@/lib/utils';

const STORAGE_KEY = 'r1-agent-pill-pos-v1';
// Margin from the viewport edges, so "anchored" never means "clipped".
const MARGIN = 12;
// Pill size used for clamping before first measurement.
const FALLBACK_W = 220;
const FALLBACK_H = 44;

export interface PillPos {
  x: number;
  y: number;
}

interface Viewport {
  w: number;
  h: number;
}

/** Default anchor: top-right viewport edge, inset by the margin. */
export function defaultPillPos(viewport: Viewport): PillPos {
  return { x: Math.max(MARGIN, viewport.w - FALLBACK_W - MARGIN), y: MARGIN };
}

/**
 * Clamp a pill position so the whole pill stays inside the viewport.
 * Pill dimensions are measured live when available; the fallback keeps the
 * math safe before the first paint and in tests without layout.
 */
export function clampPillPos(
  pos: PillPos,
  viewport: Viewport,
  size: { w: number; h: number } = { w: FALLBACK_W, h: FALLBACK_H },
): PillPos {
  const maxX = Math.max(MARGIN, viewport.w - size.w - MARGIN);
  const maxY = Math.max(MARGIN, viewport.h - size.h - MARGIN);
  return {
    x: Math.min(Math.max(MARGIN, pos.x), maxX),
    y: Math.min(Math.max(MARGIN, pos.y), maxY),
  };
}

function readStoredPos(): PillPos | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PillPos>;
    if (typeof parsed.x !== 'number' || typeof parsed.y !== 'number') return null;
    if (!Number.isFinite(parsed.x) || !Number.isFinite(parsed.y)) return null;
    return { x: parsed.x, y: parsed.y };
  } catch {
    return null;
  }
}

export function MinimizedAgent({ onRestore }: { onRestore: () => void }) {
  const { t } = useI18n();
  const pillRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);
  const [pos, setPos] = useState<PillPos | null>(null);
  const [dragging, setDragging] = useState(false);
  const [entered, setEntered] = useState(false);

  // First paint: stored position (clamped) or the top-right default. The
  // entrance transition runs on the next frame, motion-safe only.
  useEffect(() => {
    const viewport = { w: window.innerWidth, h: window.innerHeight };
    const next = clampPillPos(readStoredPos() ?? defaultPillPos(viewport), viewport);
    setPos(next);
    if (typeof requestAnimationFrame === 'function') {
      const frame = requestAnimationFrame(() => setEntered(true));
      return () => cancelAnimationFrame(frame);
    }
    const timer = setTimeout(() => setEntered(true), 0);
    return () => clearTimeout(timer);
  }, []);

  // A viewport resize must never strand the pill off-screen.
  useEffect(() => {
    const onResize = () => {
      setPos((prev) => {
        if (!prev) return prev;
        const el = pillRef.current;
        const size = el
          ? { w: el.offsetWidth || FALLBACK_W, h: el.offsetHeight || FALLBACK_H }
          : undefined;
        return clampPillPos(prev, { w: window.innerWidth, h: window.innerHeight }, size);
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Persist the resting position (best-effort; a missing storage never breaks).
  useEffect(() => {
    if (!pos || dragging) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pos));
    } catch {
      /* private browsing or blocked storage — the default anchor still holds */
    }
  }, [pos, dragging]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!pos) return;
      // Only the primary button starts a drag; everything else is a click.
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y, moved: false };
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    },
    [pos],
  );

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 4 && !drag.moved) {
      drag.moved = true;
      setDragging(true);
    }
    if (!drag.moved) return;
    const el = pillRef.current;
    const size = el
      ? { w: el.offsetWidth || FALLBACK_W, h: el.offsetHeight || FALLBACK_H }
      : undefined;
    setPos(
      clampPillPos(
        { x: drag.origX + dx, y: drag.origY + dy },
        { w: window.innerWidth, h: window.innerHeight },
        size,
      ),
    );
  }, []);

  const endDrag = useCallback(() => {
    dragRef.current = null;
    setDragging(false);
  }, []);

  const onActivate = useCallback(() => {
    // A drag that moved is a reposition, never a restore.
    if (dragRef.current?.moved) return;
    onRestore();
  }, [onRestore]);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onRestore();
        return;
      }
      // Arrow keys nudge the pill without a pointer; always clamped.
      const step = e.shiftKey ? 16 : 4;
      const delta: Partial<PillPos> =
        e.key === 'ArrowLeft' ? { x: (pos?.x ?? 0) - step }
        : e.key === 'ArrowRight' ? { x: (pos?.x ?? 0) + step }
        : e.key === 'ArrowUp' ? { y: (pos?.y ?? 0) - step }
        : e.key === 'ArrowDown' ? { y: (pos?.y ?? 0) + step }
        : {};
      if (delta.x === undefined && delta.y === undefined) return;
      e.preventDefault();
      setPos((prev) =>
        prev
          ? clampPillPos(
              { x: delta.x ?? prev.x, y: delta.y ?? prev.y },
              { w: window.innerWidth, h: window.innerHeight },
            )
          : prev,
      );
    },
    [onRestore, pos],
  );

  // Before the first measurement the pill sits at the anchor via CSS alone,
  // so there is no flash of an off-screen element.
  const style: React.CSSProperties = pos
    ? { left: pos.x, top: pos.y }
    : { right: MARGIN, top: MARGIN };

  return (
    <div
      ref={pillRef}
      data-testid="minimized-agent"
      role="presentation"
      style={style}
      className={cn(
        'fixed z-30',
        // Entrance + drag transitions. `motion-safe` keeps them out of
        // reduced-motion environments entirely.
        'motion-safe:transition-[opacity,transform] motion-safe:duration-200 motion-safe:ease-out',
        entered ? 'motion-safe:translate-y-0 motion-safe:opacity-100' : 'motion-safe:-translate-y-1 motion-safe:opacity-0',
        dragging && 'motion-safe:scale-[1.02]',
      )}
    >
      <button
        type="button"
        onClick={onActivate}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        aria-label={t('studio.agent.restoreAgent')}
        title={t('studio.agent.dragToMove')}
        data-testid="minimized-agent-restore"
        className={cn(
          'flex max-w-[min(78vw,20rem)] cursor-grab items-center gap-2 rounded-[10px] border border-slate-200 bg-white py-2 pe-3 ps-2.5 shadow-elevated outline-none',
          'hover:border-slate-300 hover:bg-slate-50',
          'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
          'active:cursor-grabbing',
          'dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-600 dark:hover:bg-slate-800',
        )}
      >
        <span
          aria-hidden="true"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
        >
          <Sparkles size={13} strokeWidth={2} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1 truncate text-start text-[12px] font-semibold text-slate-800 dark:text-slate-100">
          {t('studio.dock.agent')}
        </span>
        <span aria-hidden="true" className="relative flex h-1.5 w-1.5 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-pulse rounded-full bg-emerald-500 motion-reduce:animate-none" />
        </span>
        <span className="hidden shrink-0 text-[11px] font-medium text-slate-400 sm:inline">
          {t('studio.agent.restoreShort')}
        </span>
      </button>
    </div>
  );
}
