'use client';

import type { CSSProperties, ReactNode } from 'react';
import { useReactiveSurface } from '../use-scroll-drive';

/**
 * A miniature of the real R1 interface, laid on the ink like a printed
 * document: warm paper body, hairline chrome, mono label strip. The frame
 * is an `ink-reactive` plate — it tilts toward the cursor and takes a
 * radial wash, all transform/opacity.
 *
 * `--sp` is inherited from the section root (see `useScrollDrive`), so a
 * window set in an `.ink-scroll-shift` wrapper parallaxes with its copy.
 *
 * Every preview is a real, functioning slice of the product rather than a
 * screenshot: the chrome carries the app's own micro-labels, the body
 * carries the app's own editorial rules and meters.
 */
export default function Window({
  kicker,
  meta,
  footer,
  children,
  className = '',
  bodyClassName = '',
  style,
  bodyStyle,
}: {
  kicker: string;
  meta?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  style?: CSSProperties;
  bodyStyle?: CSSProperties;
}) {
  const surface = useReactiveSurface<HTMLDivElement>();

  return (
    <div
      ref={surface}
      style={style}
      className={`ink-reactive relative overflow-hidden rounded-[var(--radius-container,12px)] border border-[var(--color-border-emphasized)] bg-[var(--color-background-card)] shadow-[var(--shadow-high)] ${className}`}
    >
      {/* Chrome: the app's own micro-label strip. */}
      <div className="paper-chrome flex h-9 items-center justify-between gap-3 px-3.5">
        <span className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--color-accent)]" />
          <span className="paper-kicker truncate">{kicker}</span>
        </span>
        <span className="ink-mono shrink-0 text-[9.5px] tracking-[0.14em] text-[var(--color-text-secondary)] uppercase">
          {meta}
        </span>
      </div>

      {/* Body: direction is per preview (`flex-row` for the app shell with
          a rail, `flex-col` for stacked chrome), never guessed here —
          Tailwind can't arbitrate a default against an override. */}
      <div
        className={`paper-window relative flex min-h-0 flex-1 ${bodyClassName}`}
        style={bodyStyle}
      >
        {children}
      </div>

      {footer ? (
        <div className="border-t border-[var(--color-border)] bg-[var(--color-background-surface)] px-3.5 py-2">{footer}</div>
      ) : null}
    </div>
  );
}
