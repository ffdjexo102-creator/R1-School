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
import { ElementView, SlideSourceView } from '../ElementView';
import { ScaledSlide } from '../ScaledSlide';
import { usePresentationStore } from '../store';
import { cn } from '@/lib/utils';
import { Play, Square } from 'lucide-react';
import type { Slide } from '@/lib/presentations/schema';

function orderOf(slide: Slide) {
  return [...slide.elements].sort((a, b) => a.layerIndex - b.layerIndex);
}

/**
 * The canonical slide, drawn at any size.
 *
 * The stage is a real 1280×720 surface scaled to the panel width rather than a
 * percentage-positioned box: `ElementView` typography and authored source are
 * both in slide pixels, so percentages alone would shrink the boxes and leave
 * the type behind — which is exactly how small panels used to overlap and
 * clip. Pixel-faithful to the canvas at every panel size.
 */
export function SlideScene({ slide, className }: { slide: Slide; className?: string }) {
  return (
    <ScaledSlide
      background={slide.background?.fill ?? '#fff'}
      className={className}
      data-testid="ide-preview-scene"
      data-slide-id={slide.id}
    >
      <SlideSourceView slide={slide} />
      {orderOf(slide)
        .filter((el) => !el.hidden)
        .map((el) => (
          <div
            key={el.id}
            data-preview-element={el.id}
            style={{
              position: 'absolute',
              left: el.x,
              top: el.y,
              width: el.w,
              height: el.h,
              transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
            }}
          >
            <ElementView el={el} />
          </div>
        ))}
    </ScaledSlide>
  );
}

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
  if (!slide) {
    return (
      <div className={cn('flex h-full items-center justify-center text-[12px] text-slate-500', className)}>
        No slide selected.
      </div>
    );
  }

  return (
    <div className={cn('flex h-full min-h-0 flex-col bg-slate-50 dark:bg-slate-950', className)}>
      <div
        className={cn(
          'flex shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-2.5 dark:border-slate-800 dark:bg-slate-950',
          dense ? 'h-7' : 'h-8',
        )}
      >
        <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
          Preview
        </span>
        <span className="truncate text-[11px] text-slate-600 dark:text-slate-400">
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
              ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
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
            className="aspect-video w-full rounded-[4px] border border-slate-300 bg-white dark:border-slate-700"
            style={{ display: 'block' }}
          />
        ) : (
          <div className="rounded-[4px] shadow-elevated ring-1 ring-black/5">
            <SlideScene slide={slide} />
          </div>
        )}
      </div>
    </div>
  );
}
