'use client';

import gsap from 'gsap';
import { ArrowRight } from 'lucide-react';
import MaskText from './mask-text';
import Section from './Section';
import { btnInkGhost, btnInkPrimary } from './ink';
import { useMagnetic } from './use-scroll-drive';

/**
 * Final — the closing register. Heavy rule, hairline, serif headline
 * rising through its masks, the two CTAs, then the footer line set on the
 * same rules the page opened with.
 */
export default function FinalSection() {
  const primary = useMagnetic<HTMLSpanElement>(16);
  const secondary = useMagnetic<HTMLSpanElement>(12);

  const reveal = (el: HTMLElement) => {
    gsap.set('[data-reveal="eyebrow"]', { autoAlpha: 0, y: 14 });
    gsap.set('[data-reveal="register-top"]', { scaleX: 0, transformOrigin: '50% 50%' });
    gsap.set('[data-reveal="copy"]', { autoAlpha: 0, y: 22 });
    gsap.set('[data-reveal="ctas"] > *', { autoAlpha: 0, y: 22, scale: 0.94 });
    gsap.set('[data-reveal="register-bottom"]', { scaleX: 0, transformOrigin: '50% 50%' });

    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

    tl.to('[data-reveal="eyebrow"]', { autoAlpha: 1, y: 0, duration: 0.55 }, 0)
      .to(
        '[data-reveal="register-top"]',
        { scaleX: 1, duration: 0.8, ease: 'power2.inOut' },
        0.2
      )
      .to(
        el.querySelectorAll('.mask-word'),
        { y: 0, yPercent: 0, rotate: 0, duration: 1.1, ease: 'power4.inOut', stagger: 0.07 },
        0.35
      )
      .to('[data-reveal="copy"]', { autoAlpha: 1, y: 0, duration: 0.8 }, 1.05)
      .to(
        '[data-reveal="ctas"] > *',
        { autoAlpha: 1, y: 0, scale: 1, duration: 0.8, ease: 'back.out(1.7)', stagger: 0.1 },
        1.3
      )
      .to(
        '[data-reveal="register-bottom"]',
        { scaleX: 1, duration: 0.8, ease: 'power2.inOut' },
        1.45
      );
  };

  return (
    <Section id="final" reveal={reveal} className="flex flex-col justify-center overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(52% 44% at 50% 42%, var(--color-accent-muted), transparent 70%)',
        }}
      />
      <div className="ink-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />

      <div className="relative z-10 mx-auto w-full max-w-3xl px-6 pb-32 pt-24 text-center md:px-16">
        <p
          data-reveal="eyebrow"
          className="ink-kicker flex items-center justify-center gap-3"
        >
          <span className="h-px w-8 bg-[var(--color-border-emphasized)]" />
          The journey ends here
          <span aria-hidden="true" className="h-px w-8 bg-[var(--color-border-emphasized)]" />
          <span className="text-[var(--color-text-accent)]">07 / 07</span>
        </p>

        <div className="mt-7" aria-hidden="true">
          <div data-reveal="register-top" className="ink-rule-strong" />
          <div className="ink-rule mt-[3px]" />
        </div>

        <h2 className="ink-display mt-8 text-[clamp(2.2rem,4.6vw,4rem)] text-[var(--color-text-primary)]">
          <MaskText>
            Ready to start <em className="not-italic text-[var(--color-text-accent)]">learning differently?</em>
          </MaskText>
        </h2>

        <p data-reveal="copy" className="mx-auto mt-5 max-w-xl text-[15.5px] leading-relaxed text-[var(--color-text-secondary)]">
          Join R1 University today — structured curricula, an AI tutor that knows your course, and
          a leaderboard that turns effort into a game.
        </p>

        <div data-reveal="ctas" className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
          <a href="/auth/signup" className={btnInkPrimary}>
            <span ref={primary} className="ink-magnetic inline-flex items-center gap-2">
              Create Free Account <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </a>
          <a href="/dashboard" className={btnInkGhost}>
            <span ref={secondary} className="ink-magnetic inline-flex items-center gap-2">
              Explore Platform
            </span>
          </a>
        </div>

        <div className="mt-10" aria-hidden="true">
          <div data-reveal="register-bottom" className="ink-rule-strong" />
          <div className="ink-rule mt-[3px]" />
        </div>
      </div>

      <footer className="absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-3 border-t border-[var(--color-border)] px-6 py-5 text-center md:flex-row md:justify-between md:px-16 md:text-left">
        <div className="flex items-center gap-2.5">
          <img src="/logo.png" alt="R1 University" className="h-7 w-7 object-contain" />
          <span className="text-[13px] font-semibold text-[var(--color-text-primary)]">R1 University</span>
        </div>
        <p className="ink-mono text-[11px] text-[var(--color-text-secondary)]">
          © 2026 R1 University (R1 Univercity) — AI-Powered Learning Platform.
        </p>
        <nav aria-label="Footer" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
          <a href="/about" className="ink-underline text-[12.5px] font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]">
            About
          </a>
          <a href="/features" className="ink-underline text-[12.5px] font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]">
            Features
          </a>
          <a href="/faq" className="ink-underline text-[12.5px] font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]">
            FAQ
          </a>
          <a href="/portfolio" className="ink-underline text-[12.5px] font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]">
            Creator
          </a>
          <a href="/play" className="ink-underline text-[12.5px] font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]">
            Player
          </a>
          <a href="/auth/login" className="ink-underline text-[12.5px] font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]">
            Sign in
          </a>
          <a href="/auth/signup" className="ink-underline text-[12.5px] font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]">
            Create account
          </a>
        </nav>
      </footer>
    </Section>
  );
}
