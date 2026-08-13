'use client';

import { useLayoutEffect, useRef } from 'react';
import { ArrowRight, Play, Sparkles } from 'lucide-react';
import gsap from 'gsap';
import InteractiveGlass from './InteractiveGlass';
import MaskText from './mask-text';
import { btnGhost, btnPrimary, glassTextPanel } from './glass';
import { isMotionReduced } from './pointer-motion';

/**
 * Cinematic hero entrance — a choreographed timeline, not a generic fade:
 *
 *  0.2s  badge rises in, then a hairline divider draws across
 *  0.5s  headline words rise through their masks one by one (power4)
 *  1.4s  paragraph drifts up softly
 *  1.7s  CTAs spring in (back.out) one after the other
 *  2.1s  a light sweep crosses the glass, scroll hint fades in
 *
 * Transform/opacity only — fully GPU-composited, no blur, no lag.
 * The initial states are applied in a layout effect so nothing flashes.
 */
export default function HeroSection() {
  const wrap = useRef<HTMLDivElement>(null);
  const indicatorRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = wrap.current;
    const indicator = indicatorRef.current;
    if (!el || !indicator || isMotionReduced()) return;

    const ctx = gsap.context(() => {
      // Pre-hide before first paint (no flash).
      gsap.set('[data-hero="badge"]', { autoAlpha: 0, y: 18, scale: 0.96 });
      gsap.set('[data-hero="copy"]', { autoAlpha: 0, y: 26 });
      gsap.set('[data-hero="ctas"] > *', { autoAlpha: 0, y: 24, scale: 0.92 });
      gsap.set('[data-hero="indicator"]', { autoAlpha: 0 });

      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

      tl.to('[data-hero="badge"]', { autoAlpha: 1, y: 0, scale: 1, duration: 0.7 }, 0.2)
        .fromTo(
          '[data-hero="divider"]',
          { scaleX: 0 },
          { scaleX: 1, duration: 0.8, ease: 'power2.inOut' },
          0.55
        )
        .to(
          el.querySelectorAll('.mask-word'),
          {
            yPercent: 0,
            rotate: 0,
            duration: 1.15,
            ease: 'power4.inOut',
            stagger: 0.09,
          },
          0.5
        )
        .to('[data-hero="copy"]', { autoAlpha: 1, y: 0, duration: 0.9 }, 1.45)
        .to(
          '[data-hero="ctas"] > *',
          {
            autoAlpha: 1,
            y: 0,
            scale: 1,
            duration: 0.85,
            ease: 'back.out(1.8)',
            stagger: 0.11,
          },
          1.75
        )
        .call(() => el.classList.add('glass-sheen'), undefined, 2.15)
        .to('[data-hero="indicator"]', { autoAlpha: 1, duration: 0.8 }, 2.3);
    }, el);

    return () => ctx.revert();
  }, []);

  return (
    <section id="hero" className="relative flex min-h-screen flex-col justify-center px-6 pb-28 pt-28 md:px-16">
      <InteractiveGlass
        ref={wrap}
        method="spotlight"
        sweep
        className={`${glassTextPanel} max-w-3xl space-y-7`}
      >
        <div data-hero="badge" className="inline-flex w-fit items-center gap-2.5 rounded-full border border-white/15 bg-white/[0.08] px-4 py-1.5 text-[0.68rem] font-medium uppercase tracking-[0.28em] text-white/65">
          <Sparkles className="h-3.5 w-3.5 text-blue-300" />
          Next-Generation Educational Platform
        </div>
        <div aria-hidden="true" data-hero="divider" className="h-px w-full origin-left bg-gradient-to-r from-blue-400/60 to-transparent" />

        <h1 className="text-5xl font-extrabold leading-[1.04] tracking-tight md:text-7xl">
          <MaskText>
            Master any subject with{' '}
            <span className="text-shimmer">AI-powered</span> learning.
          </MaskText>
        </h1>

        <p data-hero="copy" className="max-w-xl text-lg leading-relaxed text-white/60">
          R1 School brings together structured academic curricula across Stage 1 to 4, gamified XP
          achievements, and a 24/7 AI tutor powered by Nvidia NIM.
        </p>

        <div data-hero="ctas" className="flex flex-wrap items-center gap-4 pt-2">
          <a href="/dashboard" className={btnPrimary}>
            <Play className="h-4 w-4" /> Explore Platform
          </a>
          <a href="/auth/signup" className={btnGhost}>
            Create Free Account <ArrowRight className="h-4 w-4" />
          </a>
        </div>
      </InteractiveGlass>

      <div
        ref={indicatorRef}
        data-hero="indicator"
        className="pointer-events-none absolute bottom-8 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2 text-white/45"
      >
        <span className="text-[0.62rem] uppercase tracking-[0.32em]">Scroll to explore</span>
        <span className="h-10 w-px animate-pulse bg-gradient-to-b from-white/70 to-transparent" />
      </div>
    </section>
  );
}