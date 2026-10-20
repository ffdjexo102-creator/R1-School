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

import React, { memo } from 'react';
import { ScaledSlide } from '../ScaledSlide';
import { ElementView, SlideSourceView } from '../ElementView';
import type { Slide } from '@/lib/presentations/schema';
import { cn } from '@/lib/utils';

function SlidePreviewInner({ slide, className }: { slide: Slide; className?: string }) {
  const ordered = React.useMemo(
    () => [...slide.elements].sort((a, b) => a.layerIndex - b.layerIndex).filter((e) => !e.hidden),
    [slide.elements],
  );

  return (
    <ScaledSlide
      background={slide.background?.fill ?? '#ffffff'}
      className={cn('rounded-[4px] ring-1 ring-black/10 dark:ring-white/10', className)}
      aria-hidden="true"
    >
      <SlideSourceView slide={slide} />
      {ordered.map((el) => (
        <div
          key={el.id}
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