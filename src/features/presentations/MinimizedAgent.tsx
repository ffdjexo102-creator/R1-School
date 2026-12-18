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

/** Default anchor: bottom-right viewport edge, clear of the top AppShell bar and bottom zoom strip. */
export function defaultPillPos(viewport: Viewport): PillPos {
  return {
    x: Math.max(MARGIN, viewport.w - FALLBACK_W - 16),
    y: Math.max(MARGIN, viewport.h - FALLBACK_H - 44),
  };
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
  // The browser fires `click` after `pointerup`. `endDrag` therefore cannot
  // decide the drag was a tap: it records "this gesture moved" here, and the
  // click that follows consumes the flag instead of restoring the panel.
  const suppressClick = useRef(false);
  const [pos, setPos] = useState<PillPos | null>(null);
  const [dragging, setDragging] = useState(false);
  const [entered, setEntered] = useState(false);

  // First paint: restore a dragged position if the user left one behind.
  //
  // There is deliberately NO JS default here. Computing the anchor in JS and
  // writing it into `pos` would (a) persist the anchor as though the user had
  // dragged the pill, and (b) pin `left`/`top` inline — and an inline style
  // outranks the stylesheet, so no media query could ever move the pill again.
  // Leaving `pos` null keeps the anchor in studio-mobile.css, the only place
  // that can answer "top-right on desktop, bottom-end on a phone".
  //
  // The entrance transition still needs its own next-frame flip.
  useEffect(() => {
    const stored = readStoredPos();
    if (stored) {
      // Measure before clamping. The pill's width is content-driven (the
      // "AI Agent" label, zoom, locale), so using the fallback width here
      // shifted a restored phone position on every reopen.
      const el = pillRef.current;
      const size = el
        ? { w: el.offsetWidth || FALLBACK_W, h: el.offsetHeight || FALLBACK_H }
        : undefined;
      setPos(clampPillPos(stored, { w: window.innerWidth, h: window.innerHeight }, size));
    }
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

  // The pill's current position, resolving the CSS anchor when the user has not
  // dragged it yet.
  //
  // `pos` is null until the first drag, precisely so the anchor stays in the
  // stylesheet. Anything that needs real coordinates — a drag origin, a
  // keyboard nudge — has to ask the DOM for them, or those interactions would
  // silently no-op on a fresh pill (which is every pill that has not been
  // dragged, i.e. all of them by default).
  const resolvePos = useCallback((): PillPos => {
    if (pos) return pos;
    const rect = pillRef.current?.getBoundingClientRect();
    if (rect && rect.width > 0) return { x: rect.left, y: rect.top };
    return { x: MARGIN, y: MARGIN };
  }, [pos]);

  const clampNow = useCallback(
    (next: PillPos): PillPos => {
      const el = pillRef.current;
      const size = el
        ? { w: el.offsetWidth || FALLBACK_W, h: el.offsetHeight || FALLBACK_H }
        : undefined;
      return clampPillPos(next, { w: window.innerWidth, h: window.innerHeight }, size);
    },
    [],
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      // Only the primary button starts a drag; everything else is a click.
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      suppressClick.current = false;
      const from = resolvePos();
      dragRef.current = { startX: e.clientX, startY: e.clientY, origX: from.x, origY: from.y, moved: false };
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    },
    [resolvePos],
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
    setPos(
      clampNow({ x: drag.origX + dx, y: drag.origY + dy }),
    );
  }, [clampNow]);

  const endDrag = useCallback(() => {
    // The click that follows this pointerup is the gesture's final event; it
    // must not be mistaken for a tap. Record the outcome for it, then clear
    // the live drag. (A pointerup outside the button may not produce a click;
    // the next pointerdown clears the flag either way.)
    suppressClick.current = dragRef.current?.moved ?? false;
    dragRef.current = null;
    setDragging(false);
  }, []);

  const onActivate = useCallback(() => {
    // A drag that moved is a reposition, never a restore.
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    onRestore();
  }, [onRestore]);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      // A keyboard activation is never the tail of a pointer drag.
      suppressClick.current = false;
      if (e.key === 'Escape') {
        e.preventDefault();
        onRestore();
        return;
      }
      // Arrow keys nudge the pill without a pointer; always clamped.
      // The origin comes from `resolvePos`, so a pill still sitting on its CSS
      // anchor can still be nudged — reading `pos` alone would make every
      // keyboard nudge a silent no-op until the user had dragged it once.
      const step = e.shiftKey ? 16 : 4;
      const from = resolvePos();
      const next: Partial<PillPos> =
        e.key === 'ArrowLeft' ? { x: from.x - step }
        : e.key === 'ArrowRight' ? { x: from.x + step }
        : e.key === 'ArrowUp' ? { y: from.y - step }
        : e.key === 'ArrowDown' ? { y: from.y + step }
        : {};
      if (next.x === undefined && next.y === undefined) return;
      e.preventDefault();
      setPos(clampNow({ x: next.x ?? from.x, y: next.y ?? from.y }));
    },
    [clampNow, onRestore, resolvePos],
  );

  // Before the first measurement the pill sits at the anchor via CSS alone, so
  // there is no flash of an off-screen element — and the anchor itself lives in
  // studio-mobile.css, because an inline style cannot carry a media query.
  //
  // On a phone the dock is a bottom sheet, so its minimised pill belongs with
  // the other reopeners at the bottom-end corner: the top-right anchor would sit
  // directly on top of the shared app header (brand, theme toggle, avatar) and
  // swallow taps meant for all three. Once the user drags the pill, their
  // chosen position wins — `pos` is set, and `right`/`bottom` are explicitly
  // cleared so the CSS anchor cannot stretch the pill back.
  const style: React.CSSProperties = pos
    ? { left: pos.x, top: pos.y, right: 'auto', bottom: 'auto' }
    : {};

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
          'flex max-w-[min(78vw,20rem)] cursor-grab items-center gap-2 rounded-[var(--radius-container,10px)] border border-[var(--color-border)] bg-[var(--color-background-card)] py-2 pe-3 ps-2.5 shadow-[var(--shadow-high)] outline-none',
          'hover:border-[var(--color-border-emphasized)] hover:bg-[var(--color-background-hover)]',
          'focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2',
          'active:cursor-grabbing',
        )}
      >
        <span
          aria-hidden="true"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-element,6px)] bg-[var(--color-accent)] text-[var(--color-on-accent)]"
        >
          <Sparkles size={13} strokeWidth={2} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1 truncate text-start text-[12px] font-semibold text-[var(--color-text-primary)]">
          {t('studio.dock.agent')}
        </span>
        <span aria-hidden="true" className="relative flex h-1.5 w-1.5 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-pulse rounded-full bg-[var(--color-success)] motion-reduce:animate-none" />
        </span>
        <span className="hidden shrink-0 text-[11px] font-medium text-[var(--color-text-disabled)] sm:inline">
          {t('studio.agent.restoreShort')}
        </span>
      </button>
    </div>
  );
}
