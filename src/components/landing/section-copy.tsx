'use client';

import type { ReactNode } from 'react';

/**
 * Shared editorial furniture for the landing sections: the mono
 * section label with its margin index, the serif headline block, and the
 * hairline point list. Same register system as the product pages — an
 * 11px uppercase label, a heavy rule, index numerals in the margin.
 */

export function SectionLabel({ index, children }: { index?: string; children: ReactNode }) {
  return (
    <p className="ink-kicker flex items-center gap-3">
      {index ? <span className="text-[var(--color-text-accent)]">{index}</span> : null}
      <span aria-hidden="true" className="h-px w-8 bg-[var(--color-border-emphasized)]" />
      <span>{children}</span>
    </p>
  );
}

export function SectionHead({
  index,
  label,
  title,
  lede,
  className = '',
}: {
  index?: string;
  label: string;
  title: ReactNode;
  lede?: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <SectionLabel index={index}>{label}</SectionLabel>
      <h2 className="ink-display mt-5 text-[clamp(2rem,3.6vw,3.4rem)] text-[var(--color-text-primary)]">{title}</h2>
      {lede ? <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[var(--color-text-secondary)]">{lede}</p> : null}
    </div>
  );
}

/** Hairline list of three supporting points, index numerals in the margin. */
export function SectionPoints({ items }: { items: { title: string; body: string }[] }) {
  return (
    <ul className="mt-8 max-w-md">
      {items.map((p, i) => (
        <li key={p.title} className="border-t border-[var(--color-border)] py-3.5 last:border-b">
          <div className="flex items-baseline gap-3">
            <span className="ink-mono text-[11px] text-[var(--color-text-disabled)]">{String(i + 1).padStart(2, '0')}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-semibold tracking-tight text-[var(--color-text-primary)]">
                {p.title}
              </span>
              <span className="mt-0.5 block text-[13px] leading-relaxed text-[var(--color-text-secondary)]">{p.body}</span>
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Two-column editorial layout: copy on one side, live preview on the other. */
export function Split({
  copy,
  preview,
  reversed = false,
}: {
  copy: ReactNode;
  preview: ReactNode;
  reversed?: boolean;
}) {
  return (
    <div className="mx-auto grid w-full max-w-[1400px] items-center gap-8 px-6 md:px-16 lg:grid-cols-12 lg:gap-14">
      <div className={`lg:col-span-4 ${reversed ? 'lg:order-2' : ''}`}>{copy}</div>
      <div className={`lg:col-span-8 ${reversed ? 'lg:order-1' : ''}`}>{preview}</div>
    </div>
  );
}
