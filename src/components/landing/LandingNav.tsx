'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import Link from 'next/link';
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
  const headerRef = useRef<HTMLElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  // Escape closes the phone menu.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  // Deep links on phones: `#fragment` resolves to the CSS-hidden desktop
  // copy (the stage comes first in the DOM), so jump to the flow copy.
  // Desktop's stage handles its own hash when it initializes.
  //
  // Deferred one tick: the app-router's own scroll handler runs after this
  // effect and would cancel the jump mid-flight; the html-level
  // `scroll-behavior: auto` makes the landing instant.
  useEffect(() => {
    if (window.matchMedia('(min-width: 768px)').matches) return;
    const id = window.location.hash.replace(/^#/, '');
    if (!id) return;
    const timer = window.setTimeout(() => {
      const target = document.querySelector<HTMLElement>(`.landing-flow-panel [id="${id}"]`);
      if (!target) return;
      const nav = headerRef.current?.querySelector('nav');
      const offset = (nav?.offsetHeight ?? 0) + 8;
      const html = document.documentElement;
      const prev = html.style.scrollBehavior;
      html.style.scrollBehavior = 'auto';
      window.scrollTo({
        top: target.getBoundingClientRect().top + window.scrollY - offset,
        behavior: 'auto',
      });
      html.style.scrollBehavior = prev;
    }, 80);
    return () => window.clearTimeout(timer);
  }, []);

  // Phone menu links. Both variants of every section stay mounted and the
  // hidden desktop stage comes first in the DOM, so a bare `#fragment`
  // resolves to a display:none node and goes nowhere — scroll the flow
  // copy ourselves, offset by the fixed masthead. On desktop the stage's
  // capture handler owns this (it plays the eased virtual scroll).
  const onMenuLinkClick = (event: MouseEvent<HTMLAnchorElement>, id: string) => {
    setMenuOpen(false);
    if (window.matchMedia('(min-width: 768px)').matches) return;
    const target = document.querySelector<HTMLElement>(`.landing-flow-panel [id="${id}"]`);
    if (!target) return;
    event.preventDefault();
    // The header's own height includes the open panel, so measure the nav
    // strip only — its height is the chrome that will remain on screen
    // once the menu closes.
    const nav = headerRef.current?.querySelector('nav');
    const offset = (nav?.offsetHeight ?? 0) + 8;
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth';
    window.scrollTo({
      top: target.getBoundingClientRect().top + window.scrollY - offset,
      behavior,
    });
    window.history.replaceState(null, '', `#${id}`);
  };

  return (
    <header ref={headerRef} className="border-b border-[var(--color-border)] bg-[var(--color-background-body)]">
      <nav
        aria-label="Primary"
        className="mx-auto flex w-full max-w-[1400px] items-center justify-between gap-3 px-5 py-3 md:px-16"
      >
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <img src="/logo.png" alt="R1 University" className="h-7 w-7 object-contain" />
          <span className="hidden text-[13.5px] font-semibold tracking-tight text-[var(--color-text-primary)] min-[420px]:inline">
            R1 University
          </span>
        </Link>

        <div className="hidden items-center gap-7 md:flex">
          {LINKS.map((l, i) => (
            <a
              key={l.id}
              href={`#${l.id}`}
              data-active={active === i + 1}
              className={`ink-underline text-[13px] font-medium transition-colors duration-200 ${
                active === i + 1 ? 'text-[var(--color-text-primary)]' : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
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
          <button
            type="button"
            className="-mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--color-text-secondary)] transition-colors duration-200 hover:bg-[var(--color-overlay-hover)] hover:text-[var(--color-text-primary)] md:hidden"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="landing-mobile-menu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <svg
              viewBox="0 0 16 16"
              aria-hidden="true"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.4}
              strokeLinecap="round"
            >
              {menuOpen ? (
                <path d="M3.75 3.75l8.5 8.5M12.25 3.75l-8.5 8.5" />
              ) : (
                <path d="M2.5 4.25h11M2.5 8h11M2.5 11.75h11" />
              )}
            </svg>
          </button>
        </div>
      </nav>

      {menuOpen && (
        <div id="landing-mobile-menu" className="border-t border-[var(--color-border)] bg-[var(--color-background-body)] md:hidden">
          <ul className="mx-auto flex w-full max-w-[1400px] flex-col px-5 py-3">
            {LINKS.map((l, i) => (
              <li key={l.id}>
                <a
                  href={`#${l.id}`}
                  onClick={(e) => onMenuLinkClick(e, l.id)}
                  className={`flex items-center gap-3 py-3.5 text-[14px] font-medium transition-colors duration-200 ${
                    active === i + 1 ? 'text-[var(--color-text-primary)]' : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-px w-4 ${active === i + 1 ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-border-emphasized)]'}`}
                  />
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </header>
  );
}
