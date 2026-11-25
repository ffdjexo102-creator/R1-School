// ─── R1 Presentation Studio: the canonical slide, drawn at any size ──────────
//
// The stage is a real 1280×720 surface scaled to the panel width rather than a
// percentage-positioned box: `ElementView` typography and authored source are
// both in slide pixels, so percentages alone would shrink the boxes and leave
// the type behind — which is exactly how small panels used to overlap and
// clip. Pixel-faithful to the canvas at every panel size.
//
// Kept in its own module (Phase 7) so the exact desktop preview DOM — same
// `ScaledSlide` + `SlideSourceView` + `ElementView`, same
// `data-testid="ide-preview-scene"` hook — can be mounted on its own by the
// rendered-verification regression harness without pulling in the Studio store.

'use client';

import React from 'react';
import { ElementView, SlideSourceView } from '../ElementView';
import { ScaledSlide } from '../ScaledSlide';
import type { Presentation, Slide } from '@/lib/presentations/schema';
import { stageCssVars } from '@/lib/presentations/stage-baseline';

function orderOf(slide: Slide) {
  return [...slide.elements].sort((a, b) => a.layerIndex - b.layerIndex);
}

export function SlideScene({
  slide,
  theme,
  className,
}: {
  slide: Slide;
  theme?: Presentation['theme'];
  className?: string;
}) {
  return (
    <ScaledSlide
      background={slide.background?.fill ?? '#fff'}
      cssVars={stageCssVars(theme)}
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