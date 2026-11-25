'use client';

// ─── R1 Presentation Generator (phone): the generated slide, read-only ───────
// The preview must show the REAL slide, at the REAL scale, using the SAME
// renderers the editor uses. Anything else — a second renderer, a summary
// card, a "your deck is ready" placeholder — would be a different picture from
// the one the reader is about to edit, which is exactly the kind of dishonesty
// this feature must not have.
//
// So this is a thin, read-only stage: `ScaledSlide` (one 1280×720 box scaled to
// its container, the rule the rest of R1 already follows), `SlideSourceView`
// for an authored scene, and `ElementView` per element in layer order. No
// selection, no handles, no editing — the editor stays in the Studio.
//
// Phase 7 adds one thing: after the stage paints, the REAL rendered slide is
// inspected (settled animation state, content, clipping, assets) and the
// evidence is handed to the caller. The stage is the same DOM the reader sees,
// so the evidence describes that picture and not a copy of it.

import React, { memo, useEffect, useId } from 'react';
import { ScaledSlide } from '../ScaledSlide';
import { ElementView, SlideSourceView } from '../ElementView';
import { inspectRenderedSlideSettled, type RenderedSlideEvidence } from '@/lib/presentations/render-inspection';
import type { Presentation, Slide } from '@/lib/presentations/schema';
import { stageCssVars } from '@/lib/presentations/stage-baseline';
import { cn } from '@/lib/utils';

function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    } else {
      setTimeout(resolve, 0);
    }
  });
}

export interface DeckSlidePreviewProps {
  slide: Slide;
  theme?: Presentation['theme'];
  className?: string;
  /**
   * Called with real rendered evidence once this slide has painted and its
   * animations settled. Never called with an unmeasurable stage.
   */
  onInspect?: (evidence: RenderedSlideEvidence) => void;
}

function SlidePreviewInner({ slide, theme, className, onInspect }: DeckSlidePreviewProps) {
  const instanceId = useId();
  const ordered = React.useMemo(
    () => [...slide.elements].sort((a, b) => a.layerIndex - b.layerIndex).filter((e) => !e.hidden),
    [slide.elements],
  );

  useEffect(() => {
    if (!onInspect) return;
    const selector = `[data-testid="pgen-preview-scene"][data-preview-instance="${instanceId}"]`;
    let cancelled = false;
    const run = async () => {
      await nextPaint();
      if (cancelled) return;
      const stage = typeof document === 'undefined' ? null : document.querySelector<HTMLElement>(selector);
      if (!stage) return;
      const evidence = await inspectRenderedSlideSettled(stage, { slideId: slide.id });
      // An unmeasurable stage (jsdom, hidden panel) reports nothing: the caller
      // must not be told "fine" when nothing was actually laid out.
      if (!cancelled && evidence.available) onInspect(evidence);
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [instanceId, onInspect, slide.id]);

  return (
    <ScaledSlide
      data-testid="pgen-preview-scene"
      data-slide-id={slide.id}
      data-preview-instance={instanceId}
      background={slide.background?.fill ?? '#ffffff'}
      cssVars={stageCssVars(theme)}
      className={cn('rounded-[4px] ring-1 ring-black/10 dark:ring-white/10', className)}
      aria-hidden="true"
    >
      <SlideSourceView slide={slide} />
      {ordered.map((el) => (
        <div
          key={el.id}
          data-preview-element={el.id}
          style={{
            position: 'absolute',
            left: el.x,
            top: el.y,
            width: el.w,
            height: el.h,
            // Same transform the canvas uses, so a rotated element reads
            // identically here and in the editor.
            transform: `rotate(${el.rotation ?? 0}deg)`,
          }}
        >
          <ElementView el={el} />
        </div>
      ))}
    </ScaledSlide>
  );
}

/** One generated slide, rendered read-only at container scale. */
export const DeckSlidePreview = memo(SlidePreviewInner);