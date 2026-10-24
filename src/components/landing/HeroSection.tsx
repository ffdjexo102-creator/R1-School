'use client';

import gsap from 'gsap';
import { ArrowRight, Play } from 'lucide-react';
import MaskText from './mask-text';
import Section from './Section';
import DashboardPreview from './previews/DashboardPreview';
import { btnInkGhost, btnInkPrimary } from './ink';
import { useMagnetic } from './use-scroll-drive';
import { useStageVariant } from './stage-variant';

/**
 * Hero — the opening spread of the editorial system.
 *
 * Type does the work: a mono label, a hairline that draws itself across,
 * the serif headline rising word by word, then the product itself sliding
 * in from the bottom edge. The dashboard is not a screenshot — it peeks
 * over the fold as a live window, already clickable, so the first screen
 * proves there is a real product behind the words.
 */
export default function HeroSection() {
  // Both viewport copies of the landing stay mounted behind one shell (see
  // LandingStage). Only the mobile-flow copy claims the document's <h1>;
  // the desktop copy renders the same headline as a styled <div> carrying
  // role="heading" (aria-level 1) — identical visuals and AT heading
  // navigation, but exactly one top-level heading for crawlers.
  const isDesktopCopy = useStageVariant() === 'desktop';
  const HeroHeading = isDesktopCopy ? 'div' : 'h1';
  // The magnetic pull lives on the inner span so it never fights the
  // entrance tween, which transforms the anchor itself.
  const primary = useMagnetic<HTMLSpanElement>(16);
  const secondary = useMagnetic<HTMLSpanElement>(12);

  const reveal = (el: HTMLElement) => {
    gsap.set('[data-hero="badge"]', { autoAlpha: 0, y: 16 });
    gsap.set('[data-hero="divider"]', { scaleX: 0 });
    gsap.set('[data-hero="copy"]', { autoAlpha: 0, y: 22 });
    gsap.set('[data-hero="ctas"] > *', { autoAlpha: 0, y: 20, scale: 0.94 });
    gsap.set('[data-hero="window"]', { autoAlpha: 0, y: 90 });
    gsap.set('[data-hero="indicator"]', { autoAlpha: 0 });

    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

    tl.to('[data-hero="badge"]', { autoAlpha: 1, y: 0, duration: 0.6 }, 0.1)
      .to('[data-hero="divider"]', { scaleX: 1, duration: 0.9, ease: 'power2.inOut' }, 0.25)
      .to(
        el.querySelectorAll('.mask-word'),
        {
          y: 0,
          yPercent: 0,
          rotate: 0,
          duration: 1.15,
          ease: 'power4.inOut',
          stagger: 0.08,
        },
        0.35
      )
      .to('[data-hero="copy"]', { autoAlpha: 1, y: 0, duration: 0.8 }, 1.1)
      .to(
        '[data-hero="ctas"] > *',
        { autoAlpha: 1, y: 0, scale: 1, duration: 0.75, ease: 'back.out(1.6)', stagger: 0.1 },
        1.3
      )
      .to('[data-hero="window"]', { autoAlpha: 1, y: 0, duration: 1.1, ease: 'power4.out' }, 1.15)
      .to('[data-hero="indicator"]', { autoAlpha: 1, duration: 0.7 }, 2.1);
  };

  return (
    <Section id="hero" reveal={reveal} className="relative h-full overflow-hidden">
      {/* Measurement grid — shifts with the section's scroll progress. */}
      <div aria-hidden="true" className="ink-grid pointer-events-none absolute inset-0 opacity-70" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(58% 46% at 78% 18%, rgba(242,100,48,0.10), transparent 68%), radial-gradient(50% 40% at 8% 88%, rgba(237,233,225,0.05), transparent 70%)',
        }}
      />

      <div className="relative z-10 flex h-full flex-col justify-center px-6 pb-24 pt-24 md:px-16 md:pb-44">
        <div className="max-w-3xl">
          <p
            data-hero="badge"
            className="ink-kicker inline-flex w-fit items-center gap-2.5 border border-bone-4 px-3.5 py-1.5 text-bone-2"
          >
            <span aria-hidden="true" className="h-1.5 w-1.5 bg-ember" />
            Next-Generation Educational Platform
          </p>

          <div
            aria-hidden="true"
            data-hero="divider"
            className="mt-5 h-px w-full origin-left bg-bone-4"
          />

          <HeroHeading
            {...(isDesktopCopy ? { role: 'heading', 'aria-level': 1 } : {})}
            className="ink-display mt-6 text-[clamp(2.5rem,6vw,5rem)] text-bone"
          >
            <MaskText>
              Master any subject with{' '}
              <em className="not-italic text-ember">AI-powered</em> learning.
            </MaskText>
          </HeroHeading>

          <p data-hero="copy" className="mt-6 max-w-xl text-[16px] leading-relaxed text-bone-2">
            R1 University brings together structured academic curricula across Stage 1 to 4,
            gamified XP achievements, and a 24/7 AI tutor powered by Gemini.
          </p>

          <div data-hero="ctas" className="mt-8 flex flex-wrap items-center gap-3.5">
            <a href="/dashboard" className={btnInkPrimary}>
              <span ref={primary} className="ink-magnetic inline-flex items-center gap-2">
                <Play className="h-4 w-4" aria-hidden="true" /> Explore Platform
              </span>
            </a>
            <a href="/auth/signup" className={btnInkGhost}>
              <span ref={secondary} className="ink-magnetic inline-flex items-center gap-2">
                Create Free Account <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </a>
          </div>
        </div>
      </div>

      {/* The product, sliding over the fold. Full width on phones. */}
      <div
        data-hero="window"
        className="relative z-10 mx-auto mt-6 w-full max-w-4xl px-6 md:absolute md:-bottom-44 md:right-16 md:mt-0 md:w-[min(700px,52vw)] md:max-w-none md:px-0"
      >
        <DashboardPreview />
      </div>

      <div
        data-hero="indicator"
        className="pointer-events-none absolute bottom-8 left-6 z-10 hidden flex-col items-start gap-2 text-bone-3 md:flex md:left-16"
      >
        <span className="ink-kicker">Scroll to explore</span>
        <span className="h-12 w-px bg-gradient-to-b from-bone-3 to-transparent" />
      </div>
    </Section>
  );
}
