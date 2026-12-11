// ─── R1 Presentation Studio: the scaled slide stage ─────────────────────────
// One renderer, many surfaces. Every slide in R1 is authored against a fixed
// 1280×720 stage:
//
//   · native elements carry px geometry (x/y/w/h) and px typography
//     (`fontSize` straight from the element, chart/viewBox geometry, SVG
//     strokes);
//   · authored `slide.source` is written for a 1280×720 canvas.
//
// Positioning those in percentages WITHOUT scaling the stage — which is what
// the standalone export, Present Mode and the Coding Mode preview all did —
// shrinks every box while leaving the type at full size. At any width other
// than 1280 the design drifts, and below it the text overlaps and clips.
//
// The canvas already gets this right: it renders a real 1280×720 surface and
// scales it. This module makes that the shared, unmissable rule. The scale is
// driven by container-query units rather than measured state, so it needs no
// ResizeObserver, no re-render on layout change, and it is exactly right on
// first paint — the same trick `SlideNavigator` uses for filmstrip thumbnails.

'use client';

import React from 'react';
import { SLIDE_HEIGHT, SLIDE_WIDTH } from '@/lib/presentations/schema';
import { STAGE_BASELINE_CLASS, STAGE_BASELINE_CSS } from '@/lib/presentations/stage-baseline';
import { cn } from '@/lib/utils';

/** Scale a 1280px-wide stage to the width of its container. */
export const SLIDE_STAGE_TRANSFORM = `scale(calc(100cqw / ${SLIDE_WIDTH}px))`;

export interface ScaledSlideProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Slide background fill, if the slide defines one. */
  background?: string;
  /**
   * CSS custom properties applied to the 1280×720 stage (and inherited by
   * every descendant) — used to hand the theme's diagram colours to native
   * timeline/flowchart renderers, which have no per-element colour.
   */
  cssVars?: Record<string, string>;
  /** When true, marks the stage container so reduced-motion HyperFrames rules apply. */
  reducedMotion?: boolean;
  /** Marks active playback mode on `[data-slide-stage]` for deterministic choreography state. */
  presentMode?: boolean;
  /** Anything authored in slide pixels: source layer, native elements. */
  children?: React.ReactNode;
}

/**
 * A 16:9 box that renders its children on a true 1280×720 stage scaled to
 * fit, so a slide looks the same in the filmstrip, the preview panel, Present
 * Mode and the export at every viewport width.
 */
export function ScaledSlide({
  background,
  cssVars,
  reducedMotion,
  presentMode,
  className,
  style,
  children,
  ...rest
}: ScaledSlideProps) {
  return (
    <div
      {...rest}
      className={cn('relative aspect-video w-full overflow-hidden', className)}
      style={{ background: background ?? '#fff', ...style }}
    >
      <style>{STAGE_BASELINE_CSS}</style>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          overflow: 'hidden',
          containerType: 'inline-size',
        }}
      >
        <div
          data-slide-stage
          data-r1-reduced={reducedMotion ? 'true' : undefined}
          data-hf-present={presentMode ? 'true' : undefined}
          className={STAGE_BASELINE_CLASS}
          style={{
            ...(cssVars as React.CSSProperties | undefined),
            position: 'relative',
            width: SLIDE_WIDTH,
            height: SLIDE_HEIGHT,
            transformOrigin: 'top left',
            transform: SLIDE_STAGE_TRANSFORM,
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
