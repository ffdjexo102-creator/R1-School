'use client';

import gsap from 'gsap';

/**
 * The shared entrance choreography for the four editorial sections
 * (Platform, Study Assistant, Lessons, Progress).
 *
 * Every section declares its parts with `data-reveal`:
 *   label → title (words rise through their masks) → lede → points
 * while the product window settles in alongside them — the preview
 * arrives early because it is the proof, not the punchline.
 *
 * Initial states are applied with `gsap.set` inside a layout effect, so
 * nothing flashes before the timeline starts. Reduced-motion users never
 * reach this function (see `useSectionReveal`).
 */
export function editorialReveal(el: HTMLElement): void {
  gsap.set('[data-reveal="label"]', { autoAlpha: 0, y: 14 });
  gsap.set('[data-reveal="lede"]', { autoAlpha: 0, y: 20 });
  gsap.set('[data-reveal="points"] > *', { autoAlpha: 0, y: 18 });
  gsap.set('[data-reveal="preview"]', { autoAlpha: 0, y: 72 });

  const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

  tl.to('[data-reveal="label"]', { autoAlpha: 1, y: 0, duration: 0.55 }, 0)
    .to(
      el.querySelectorAll('[data-reveal="title"] .mask-word'),
      {
        y: 0,
        yPercent: 0,
        rotate: 0,
        duration: 1,
        ease: 'power4.inOut',
        stagger: 0.06,
      },
      0.15
    )
    .to('[data-reveal="preview"]', { autoAlpha: 1, y: 0, duration: 1.1, ease: 'power4.out' }, 0.3)
    .to('[data-reveal="lede"]', { autoAlpha: 1, y: 0, duration: 0.75 }, 0.55)
    .to(
      '[data-reveal="points"] > *',
      { autoAlpha: 1, y: 0, duration: 0.6, stagger: 0.09 },
      0.72
    );
}
