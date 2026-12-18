// ─── R1 Presentation Studio: Coding Mode preview ──────────────────────────────
// Two previews, deliberately kept apart because they answer different questions:
//
//   Live preview — the CANONICAL slide, rendered by the real pipeline
//     (`SlideSourceView` + `ElementView`, the same components the canvas,
//     present mode and the filmstrip use). It shows what the presentation
//     actually is right now: stored source, native elements, real background.
//     It updates on Apply, on undo, on an agent commit and on slide switch.
//
//   Run preview — the DRAFT, in the sandboxed frame, where authored JavaScript
//     finally executes. Same split the previous editor had, kept intact so
//     "live" can never quietly become "executing".
//
// The live preview deliberately does not execute slide scripts. Nothing in the
// editor origin may run authored behaviour.

'use client';

import React from 'react';
import { usePresentationStore } from '../store';
import { cn } from '@/lib/utils';
import { Play, Square } from 'lucide-react';
import type { Slide } from '@/lib/presentations/schema';
import { SlideScene } from './SlideScene';

export interface PreviewPanelProps {
  slide: Slide | null;
  slideIndex: number;
  totalSlides: number;
  /** Sandbox document for the draft, or null when nothing is running. */
  runDoc: string | null;
  running: boolean;
  onToggleRun: () => void;
  className?: string;
  /** Compact chrome for the bottom-panel tab. */
  dense?: boolean;
}

export function PreviewPanel({
  slide,
  slideIndex,
  totalSlides,
  runDoc,
  running,
  onToggleRun,
  className,
  dense,
}: PreviewPanelProps) {
  const { doc } = usePresentationStore();
  if (!slide) {
    return (
      <div className={cn('flex h-full items-center justify-center text-[12px] text-[var(--color-text-secondary)]', className)}>
        No slide selected.
      </div>
    );
  }

  return (
    <div className={cn('flex h-full min-h-0 flex-col bg-[var(--color-background-surface)]', className)}>
      <div
        className={cn(
          'flex shrink-0 items-center gap-2 border-b border-[var(--color-border)] bg-[var(--color-background-card)] px-2.5',
          dense ? 'h-7' : 'h-8',
        )}
      >
        <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-secondary)]">
          Preview
        </span>
        <span className="truncate text-[11px] text-[var(--color-text-secondary)]">
          {running && runDoc ? 'Draft · sandboxed run' : `Slide ${slideIndex + 1} of ${totalSlides} · canonical`}
        </span>
        <button
          type="button"
          onClick={onToggleRun}
          aria-pressed={running}
          aria-label={running ? 'Stop run preview' : 'Run draft in sandbox'}
          data-testid="ide-preview-run"
          className={cn(
            'ms-auto flex h-6 items-center gap-1 rounded-[5px] border px-1.5 text-[11px] font-medium transition-colors',
            running
              ? 'border-[var(--color-border-error)] bg-[var(--color-error-muted)] text-[var(--color-on-error-muted)]'
              : 'border-[var(--color-border)] bg-[var(--color-background-card)] text-[var(--color-text-primary)] hover:bg-[var(--color-background-hover)]',
          )}
        >
          {running ? <Square className="h-3 w-3" strokeWidth={2} aria-hidden /> : <Play className="h-3 w-3" strokeWidth={2} aria-hidden />}
          {running ? 'Stop' : 'Run'}
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-2.5">
        {running && runDoc ? (
          <iframe
            title={`Sandboxed run preview of slide ${slideIndex + 1}`}
            sandbox="allow-scripts"
            srcDoc={runDoc}
            data-testid="ide-preview-frame"
            className="aspect-video w-full rounded-[4px] border border-[var(--color-border)] bg-white"
            style={{ display: 'block' }}
          />
        ) : (
          <div className="rounded-[4px] shadow-[var(--shadow-high)] ring-1 ring-black/5">
            <SlideScene slide={slide} theme={doc.theme} />
          </div>
        )}
      </div>
    </div>
  );
}
