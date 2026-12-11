// R1 Presentation Studio: the shared slide stage ��������������������������
// ONE renderer for every surface.
//
// The stage is the part of Present Mode that actually draws a slide: the
// 1280x720 scaled surface, the authored slide source layer, the native
// elements in layer order, the entrance/exit animations and the slide
// transition. It is exported here so the Studio's Present Mode and the
// PUBLIC presentation viewer render through exactly the same code path -
// there is no second renderer and no "simplified" public variant.
//
// Nothing in this file knows about the editor, the store or the network: it
// takes a slide id and renders it.

'use client';

import React from 'react';
import { usePresentationStore } from './store';
import { ElementView, SlideSourceView } from './ElementView';
import { ScaledSlide } from './ScaledSlide';
import { MOTION_KEYFRAMES_CSS, slideTransitionCss } from '@/lib/presentations/motion';
import { buildOrder, exitMap, groupDelayOffsets, revealCss, visibleElementIds } from '@/lib/presentations/build';
import { stageCssVars } from '@/lib/presentations/stage-baseline';

export interface SlideStageProps {
  slideId: string;
  reduced: boolean;
  /** Build step of the slide; undefined renders every element. */
  step?: number;
  /** True while the slide is playing its exit animations. */
  leaving?: boolean;
  /** Dimmed (used for the "up next" preview). */
  muted?: boolean;
}

/** One slide, rendered exactly as the exported HTML renders it. */
export function SlideStage({ slideId, reduced, step, leaving, muted }: SlideStageProps) {
  const { doc } = usePresentationStore();
  const slide = doc.slides.find((s) => s.id === slideId);
  if (!slide) return null;
  const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
  const transition = reduced ? null : slideTransitionCss(slide, rtl);
  const revealed = step === undefined ? null : visibleElementIds(slide, step);
  const exits = leaving ? exitMap(slide, reduced) : null;
  return (
    <ScaledSlide
      background={slide.background?.fill ?? '#fff'}
      cssVars={stageCssVars(doc.theme)}
      reducedMotion={reduced}
      presentMode={step !== undefined}
      className="max-h-full w-full max-w-[1600px]"
      style={{
        ...(transition ? { animation: transition } : {}),
        ...(muted ? { opacity: 0.5 } : {}),
      }}
    >
      <style>{MOTION_KEYFRAMES_CSS}</style>
      <SlideSourceView
        key={slide.id}
        slide={slide}
        revealedFragmentStep={step}
        reduced={reduced}
      />
      {[...slide.elements]
        .sort((a, b) => a.layerIndex - b.layerIndex)
        .filter((e) => !e.hidden && (revealed === null || revealed.has(e.id)))
        .map((e) => (
          <PresentElement key={e.id} id={e.id} slideId={slide.id} reduced={reduced} leave={exits?.get(e.id)} />
        ))}
    </ScaledSlide>
  );
}

export interface PresentElementProps {
  id: string;
  slideId: string;
  reduced: boolean;
  leave?: string;
}

/**
 * One element on the stage, with its animation applied.
 *
 * The animation is the element's OWN configured motion (entrance, emphasis,
 * exit, delay, duration, easing, sequence) - never a static final state.
 */
export function PresentElement({ id, slideId, reduced, leave }: PresentElementProps) {
  const { doc } = usePresentationStore();
  const slide = doc.slides.find((s) => s.id === slideId);
  const el = slide?.elements.find((e) => e.id === id);
  if (!el || !slide) return null;
  const position = Math.max(buildOrder(slide).indexOf(id), 0);
  const extraDelay = groupDelayOffsets(slide).get(el.id) ?? 0;
  const animation = leave ?? revealCss(el.animation, position, reduced, extraDelay);
  // Slide pixels, not percentages: the stage is a real 1280x720 surface that
  // scales as one unit, so geometry and type stay locked together.
  return (
    <div
      style={{
        position: 'absolute',
        left: el.x,
        top: el.y,
        width: el.w,
        height: el.h,
        transform: `rotate(${el.rotation ?? 0}deg)`,
        ...(animation ? { animation } : {}),
      }}
    >
      <ElementView el={el} />
    </div>
  );
}
