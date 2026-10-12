// ─── R1 Presentation Studio: panel splitter ───────────────────────────────────
// One splitter for the IDE's resizable regions, replacing the hand-rolled grips
// that were scattered across the Studio, the Quick Note panel and Work Mode.
//
// The Quick Note implementation was the only one with keyboard support, so it
// supplies the ARIA contract here: a real focusable separator that reports its
// value and moves with the arrow keys. A pointer-only grip is unusable without
// a mouse, and an unlabelled one is invisible to a screen reader.

'use client';

import React, { useCallback, useRef } from 'react';
import { GripVertical, GripHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SplitterProps {
  orientation: 'vertical' | 'horizontal';
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
  /**
   * Which side of the splitter the panel sits on. A right- or bottom-docked
   * panel shrinks as the pointer moves right/down, so the drag is inverted.
   */
  side?: 'start' | 'end';
  className?: string;
}

const KEY_STEP = 16;

export function Splitter({
  orientation,
  value,
  min,
  max,
  onChange,
  label,
  side = 'end',
  className,
}: SplitterProps) {
  const stateRef = useRef<{ start: number; base: number } | null>(null);

  const clamp = useCallback((next: number) => Math.max(min, Math.min(max, next)), [min, max]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      stateRef.current = {
        start: orientation === 'vertical' ? e.clientX : e.clientY,
        base: value,
      };
      document.body.style.cursor = orientation === 'vertical' ? 'col-resize' : 'row-resize';
      document.body.style.userSelect = 'none';
    },
    [orientation, value],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const s = stateRef.current;
      if (!s) return;
      const now = orientation === 'vertical' ? e.clientX : e.clientY;
      const delta = now - s.start;
      onChange(clamp(side === 'end' ? s.base - delta : s.base + delta));
    },
    [clamp, onChange, orientation, side],
  );

  const endDrag = useCallback(() => {
    stateRef.current = null;
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  }, []);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const decrease = orientation === 'vertical' ? 'ArrowLeft' : 'ArrowUp';
      const increase = orientation === 'vertical' ? 'ArrowRight' : 'ArrowDown';
      let next: number | null = null;
      if (e.key === decrease) next = clamp(value - KEY_STEP);
      else if (e.key === increase) next = clamp(value + KEY_STEP);
      else if (e.key === 'Home') next = clamp(min);
      else if (e.key === 'End') next = clamp(max);
      if (next === null) return;
      e.preventDefault();
      onChange(next);
    },
    [clamp, max, min, onChange, orientation, value],
  );

  const vertical = orientation === 'vertical';
  const Icon = vertical ? GripVertical : GripHorizontal;

  return (
    <div
      role="separator"
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={onKeyDown}
      data-testid={`splitter-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
      style={{ touchAction: 'none' }}
      className={cn(
        'group relative z-10 flex shrink-0 items-center justify-center outline-none',
        vertical ? 'w-1.5 cursor-col-resize' : 'h-1.5 cursor-row-resize',
        'focus-visible:bg-blue-500/40',
        className,
      )}
    >
      <span
        className={cn(
          'absolute bg-slate-200 transition-colors dark:bg-slate-800',
          'group-hover:bg-blue-400 dark:group-hover:bg-blue-500',
          vertical
            ? 'inset-y-0 -start-0.5 w-px group-focus-visible:w-0.5'
            : 'inset-x-0 -top-0.5 h-px group-focus-visible:h-0.5',
        )}
      />
      <Icon
        aria-hidden
        className={cn(
          'relative opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100',
          vertical ? 'h-4 w-2' : 'h-2 w-4',
        )}
        strokeWidth={1.5}
      />
    </div>
  );
}
