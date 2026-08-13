'use client';

import { useEffect, useRef } from 'react';
import { ArrowRight } from 'lucide-react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import InteractiveGlass from './InteractiveGlass';
import MaskText from './mask-text';
import { btnGhost, btnPrimary, glassTextPanel } from './glass';
import { isMotionReduced } from './pointer-motion';

if (typeof window !== 'undefined') gsap.registerPlugin(ScrollTrigger);

/**
 * Final CTA choreography: the eyebrow fades, the headline words rise
 * through their masks, copy drifts up, and the two CTAs spring in with
 * a satisfying settle. The panel itself breathes up to full size.
 */
export default function FinalSection() {
  const sec = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sec.current;
    const p = panel.current;
    if (!el || !p || isMotionReduced()) return;

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        scrollTrigger: { trigger: p, start: 'top 78%', once: true },
      });
      tl.fromTo(
        '[data-reveal="eyebrow"]',
        { autoAlpha: 0, y: 16 },
        { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power3.out' },
        0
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
          0.15
        )
        .fromTo(
          '[data-reveal="copy"]',
          { autoAlpha: 0, y: 26 },
          { autoAlpha: 1, y: 0, duration: 0.9, ease: 'power3.out' },
          1.05
        )
        .fromTo(
          '[data-reveal="ctas"] > *',
          {
            autoAlpha: 0,
            y: 26,
            scale: 0.92,
          },
          {
            autoAlpha: 1,
            y: 0,
            scale: 1,
            duration: 0.9,
            ease: 'back.out(1.7)',
            stagger: 0.12,
          },
          1.3
        );
    }, el);

    return () => ctx.revert();
  }, []);

  return (
    <section id="final" ref={sec} className="relative flex min-h-[92vh] flex-col justify-center px-6 py-28 md:px-16">
      <InteractiveGlass
        ref={panel}
        method="glow"
        className={`${glassTextPanel} mx-auto w-full max-w-3xl space-y-8 text-center`}
      >
        <span data-reveal="eyebrow" className="text-[0.7rem] font-medium uppercase tracking-[0.3em] text-white/50">
          The cinematic journey ends here
        </span>
        <h2 className="text-4xl font-bold leading-tight tracking-tight md:text-6xl">
          <MaskText>
            Ready to start{' '}
            <span className="text-shimmer">learning differently?</span>
          </MaskText>
        </h2>
        <p data-reveal="copy" className="mx-auto max-w-xl text-lg leading-relaxed text-white/60">
          Join R1 School today — structured curricula, an AI tutor that knows your course, and
          a leaderboard that turns effort into a game.
        </p>
        <div data-reveal="ctas" className="flex flex-wrap items-center justify-center gap-4 pt-2">
          <a href="/auth/signup" className={btnPrimary}>
            Create Free Account <ArrowRight className="h-4 w-4" />
          </a>
          <a href="/dashboard" className={btnGhost}>
            Explore Platform
          </a>
        </div>
      </InteractiveGlass>

      <footer className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 px-6 pb-8 text-xs text-white/35 md:flex-row md:justify-between md:px-16">
        <div className="flex items-center gap-2.5">
          <img src="/logo.png" alt="R1 School" className="h-8 w-8 rounded-lg object-contain" />
          <span className="font-semibold text-white/60">R1 School</span>
        </div>
        <p>© 2026 R1 School Educational Platform. Powered by Supabase & Firebase.</p>
      </footer>
    </section>
  );
}