'use client';

import { useCallback, useRef, type ReactNode } from 'react';
import { useScrollDrive } from './use-scroll-drive';
import { useSectionReveal } from './useSectionReveal';

/**
 * The section shell used by every panel of the landing stage.
 *
 * It owns the two hooks a section needs and merges them onto one element:
 *   • `useScrollDrive` publishes the section's `--sp` / `--spd` each frame
 *     so CSS can parallax and fade the copy as it travels;
 *   • `useSectionReveal` plays the entrance choreography once, the moment
 *     the section starts entering the viewport.
 *
 * Pass `reveal` to animate; omit it for a section that should simply be
 * present (reduced-motion users get that state everywhere anyway).
 */
export default function Section({
  id,
  reveal,
  className = '',
  children,
}: {
  id: string;
  reveal?: (el: HTMLElement) => void;
  className?: string;
  children: ReactNode;
}) {
  const buildRef = useRef(reveal);
  buildRef.current = reveal;

  // If a build throws, the words it was about to rise must be released —
  // they were pre-hidden for the desktop stage, and nothing else will
  // touch them. `useSectionReveal` already logs the failure.
  const safeReveal = useCallback((el: HTMLElement) => {
    try {
      buildRef.current?.(el);
    } catch (err) {
      el.querySelectorAll<HTMLElement>('.mask-word').forEach((w) => {
        w.style.transform = 'none';
      });
      throw err;
    }
  }, []);

  const revealRef = useSectionReveal(safeReveal);
  const driveRef = useScrollDrive<HTMLElement>();

  const setRef = useCallback((el: HTMLElement | null) => {
    revealRef.current = el;
    driveRef.current = el;
  }, [revealRef, driveRef]);

  return (
    <section
      id={id}
      ref={setRef}
      className={`ink-section relative min-h-[100svh] md:h-full ${className}`}
    >
      {children}
    </section>
  );
}
