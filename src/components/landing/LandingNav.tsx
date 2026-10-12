'use client';

import { useEffect, useState } from 'react';
import { registerRenderHook, getScrollState } from './scroll-controller';
import { SECTION_IDS } from './section-nav';
import { btnInkGhostSm, btnInkPrimarySm } from './ink';
import { useMagnetic } from './use-scroll-drive';

/**
 * The masthead — a printed register strip, not a floating glass pill.
 *
 * Solid ink, a hairline underneath, the mark at the start, section links
 * with a rule that draws in under the current one, and the two actions at
 * the end. The active link follows the virtual scroll position, written
 * straight from the scroll controller (no re-renders while scrolling).
 */

const LINKS: { id: (typeof SECTION_IDS)[number]; label: string }[] = [
  { id: 'product', label: 'Platform' },
  { id: 'tutor', label: 'Study Assistant' },
  { id: 'learn', label: 'Lessons' },
  { id: 'progress', label: 'Progress' },
  { id: 'creator', label: 'Creator' },
];

function useActiveSection(): number {
  const [active, setActive] = useState(0);

  useEffect(() => {
    const unreg = registerRenderHook(() => {
      const { rounded } = getScrollState();
      setActive((prev) => (prev === rounded ? prev : rounded));
    });
    return unreg;
  }, []);

  return active;
}

export default function LandingNav() {
  const active = useActiveSection();
  const cta = useMagnetic<HTMLSpanElement>(12);

  return (
    <header className="border-b border-bone-4 bg-ink-000">
      <nav
        aria-label="Primary"
        className="mx-auto flex w-full max-w-[1400px] items-center justify-between gap-3 px-5 py-3 md:px-16"
      >
        <a href="/" className="flex shrink-0 items-center gap-2.5">
          <img src="/logo.png" alt="R1 University" className="h-7 w-7 object-contain" />
          <span className="hidden text-[13.5px] font-semibold tracking-tight text-bone min-[420px]:inline">
            R1 University
          </span>
        </a>

        <div className="hidden items-center gap-7 md:flex">
          {LINKS.map((l, i) => (
            <a
              key={l.id}
              href={`#${l.id}`}
              data-active={active === i + 1}
              className={`ink-underline text-[13px] font-medium transition-colors duration-200 ${
                active === i + 1 ? 'text-bone' : 'text-bone-3 hover:text-bone'
              }`}
            >
              {l.label}
            </a>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <a href="/auth/login" className={btnInkGhostSm}>
            Sign In
          </a>
          <a href="/auth/signup" className={btnInkPrimarySm}>
            <span ref={cta} className="ink-magnetic inline-flex items-center gap-1.5">
              Get Started
            </span>
          </a>
        </div>
      </nav>
    </header>
  );
}
