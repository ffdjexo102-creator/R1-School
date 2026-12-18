'use client';

/**
 * R1 University — Quick Note panel.
 *
 * A compact workspace attached to the right side of the viewport (a portion
 * of the screen, never a full-page sidebar). No overlay: the underlying page
 * stays visible and interactive. Resizable via the left-edge pen-style grip
 * (pointer drag + arrow keys), clamped by `clampWidth`. Focus moves into the
 * panel on open and returns to the trigger on close; Escape closes.
 */

import { useCallback, useEffect, useRef } from 'react';
import { GripVertical, NotebookPen, X } from 'lucide-react';
import { useQuickNote } from '@/context/QuickNoteContext';
import { clampWidth } from '@/components/quick-note/persistence';
import { QuickNoteToolbar } from '@/components/quick-note/QuickNoteToolbar';
import { QuickNoteTextEditor } from '@/components/quick-note/QuickNoteTextEditor';
import { QuickNoteCanvas } from '@/components/quick-note/QuickNoteCanvas';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n/provider';

export function QuickNotePanel() {
  const { open, setOpen, width, setWidth, mode } = useQuickNote();
  const { isRtl } = useI18n();
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerFocusRef = useRef<Element | null>(null);
  const resizeRef = useRef<{ startX: number; startW: number } | null>(null);

  // Focus into the panel on open; return focus to the trigger on close.
  useEffect(() => {
    if (open) {
      triggerFocusRef.current = document.activeElement;
      const t = window.setTimeout(() => {
        const el = panelRef.current?.querySelector<HTMLElement>(
          '[data-testid="quick-note-textarea"], [data-testid="quick-note-canvas"]',
        );
        el?.focus({ preventScroll: true });
      }, 120);
      return () => window.clearTimeout(t);
    }
    if (triggerFocusRef.current instanceof HTMLElement) {
      triggerFocusRef.current.focus({ preventScroll: true });
      triggerFocusRef.current = null;
    }
    return undefined;
  }, [open ]);

  // Escape closes. Scroll position is untouched (fixed positioning).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  // Keep the panel out of the tab order while closed (still mounted to
  // preserve canvas/text state and allow the slide animation).
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    if ('inert' in el) {
      (el as HTMLElement & { inert: boolean }).inert = !open;
    }
  }, [open ]);

  const onResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    resizeRef.current = { startX: e.clientX, startW: width };
  };

  const onResizePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = resizeRef.current;
    if (!s) return;
    // Dragging the left edge leftwards widens the panel.
    setWidth(s.startW + (s.startX - e.clientX));
  };

  const endResize = useCallback(() => {
    if (!resizeRef.current) return;
    resizeRef.current = null;
    setWidth(width, true);
  }, [setWidth, width]);

  const onResizeKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = clampWidth(width + 16);
      setWidth(next, true);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = clampWidth(width - 16);
      setWidth(next, true);
    }
  };

  return (
    <div
      id="r1-quick-note-panel"
      ref={panelRef}
      role="dialog"
      aria-label="Quick Note"
      aria-hidden={!open}
      data-testid="quick-note-panel"
      data-open={open}
      style={{
        width: `min(${width}px, calc(100vw - 1rem))`,
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
      className={cn(
        'quick-note-animated fixed z-40 flex flex-col overflow-hidden',
        // Inline-end placement plus a mirrored slide: a physical right/translate-x
        // pair would send the panel off the wrong edge once the document flips
        // to Arabic.
        'end-2 top-14 bottom-[4.5rem] max-h-[70dvh]',
        'md:end-3 md:top-14 md:bottom-3 md:max-h-none',
        'rounded-[var(--radius-container,12px)] border border-[var(--color-border-emphasized)] bg-[var(--color-background-popover)] shadow-[var(--shadow-high)]',
        open
          ? 'translate-x-0 opacity-100'
          : cn(
              'pointer-events-none opacity-0',
              // Slides in from the inline-end edge in both directions.
              isRtl ? '-translate-x-[110%]' : 'translate-x-[110%]',
            ),
      )}
    >
      {/* Resize grip — left edge, pen-style control */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize Quick Note panel"
        aria-valuenow={Math.round(width)}
        aria-valuemin={240}
        aria-valuemax={560}
        tabIndex={open ? 0 : -1}
        onPointerDown={onResizePointerDown}
        onPointerMove={onResizePointerMove}
        onPointerUp={endResize}
        onPointerCancel={endResize}
        onKeyDown={onResizeKeyDown}
        data-testid="quick-note-resize"
        style={{ touchAction: 'none' }}
        className={cn(
          'absolute bottom-0 left-0 top-0 z-10 flex w-4 cursor-ew-resize items-center justify-center',
          'text-[var(--color-icon-disabled)] hover:text-[var(--color-icon-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-accent)]',
        )}
      >
        <GripVertical className="h-4 w-4" aria-hidden="true" />
      </div>

      {/* Header */}
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-[var(--color-border)] bg-[var(--color-background-surface)] pl-6 pr-2.5">
        <span className="flex h-6 w-6 items-center justify-center rounded-[var(--radius-inner,4px)] bg-[var(--color-accent)] text-[var(--color-on-accent)]">
          <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold leading-none text-[var(--color-text-primary)]">
            Quick Note
          </p>
          <p className="mt-0.5 text-[11px] leading-none text-[var(--color-text-secondary)]">R1 University</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close Quick Note"
          data-testid="quick-note-close"
          className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-inner,4px)] text-[var(--color-icon-secondary)] transition-colors hover:bg-[var(--color-overlay-hover)] hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Workspace — single scroll region, no nested duplicate scrollbars */}
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain bg-[var(--color-background-body)] p-3 pl-6">
        <QuickNoteToolbar />
        {(mode === 'text' || mode === 'math') && <QuickNoteTextEditor />}
        {mode === 'draw' && <QuickNoteCanvas />}
        {mode === 'math' && (
          <p className="text-[11px] leading-relaxed text-[var(--color-text-secondary)]">
            Tip: switch to Draw for freehand sketches — math symbols preview above.
          </p>
        )}
        <p className="mt-auto pt-1 text-center text-[11px] text-[var(--color-text-secondary)]">
          Saved on this device · R1 University
        </p>
      </div>
    </div>
  );
}
