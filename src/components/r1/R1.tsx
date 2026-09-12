'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * R1 University — shared editorial primitives.
 * Dashboard and Curriculum are composed from these so both screens belong
 * to one restrained system: typography + hairlines carry hierarchy, never
 * decoration. All components are presentational; data fetching stays in pages.
 */

/** Page masthead: kicker → serif title → lede → double register rule. */
export function R1Masthead({
  kicker,
  title,
  lede,
  meta,
  action,
}: {
  kicker: string;
  title: React.ReactNode;
  lede?: React.ReactNode;
  meta?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <header>
      <p className="r1-kicker text-slate-400 dark:text-slate-500">{kicker}</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h1 className="r1-display text-[30px] leading-[1.15] font-normal text-slate-900 dark:text-white">
          {title}
        </h1>
        {action && <div className="shrink-0 pb-0.5">{action}</div>}
      </div>
      {lede && (
        <p className="mt-3 max-w-2xl text-[13.5px] leading-relaxed text-slate-500 dark:text-slate-400">
          {lede}
        </p>
      )}
      {meta && (
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{meta}</p>
      )}
      <div className="mt-4 space-y-[3px]" aria-hidden="true">
        <div className="r1-rule" />
        <div className="r1-rule-sub" />
      </div>
    </header>
  );
}

/** Section heading row: small caps label + optional right-side action. */
export function R1Section({
  label,
  hint,
  action,
  children,
  className,
}: {
  label: string;
  hint?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={className} aria-label={label}>
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="r1-section-label text-slate-500 dark:text-slate-400">
          {label}
          {hint && (
            <span className="ml-2 font-medium normal-case tracking-normal text-slate-400 dark:text-slate-500">
              {hint}
            </span>
          )}
        </h2>
        {action}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Thin horizontal progress meter with label row. */
export function R1Meter({
  value,
  label,
  detail,
  accentColor,
}: {
  value: number;
  label: string;
  detail?: string;
  accentColor?: string;
}) {
  const pct = Math.min(100, Math.max(0, Math.round(value)));
  return (
    <div>
      <div className="flex items-baseline justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
        <span>{label}</span>
        {detail && <span className="tabular-nums">{detail}</span>}
      </div>
      <div
        className="r1-meter mt-1.5"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <span style={{ width: `${pct}%`, ...(accentColor ? { backgroundColor: accentColor } : null) }} />
      </div>
    </div>
  );
}

/** Ordered index marker for numbered lists (01, 02, …). */
export function R1Index({ n }: { n: number }) {
  return (
    <span
      className="w-7 shrink-0 font-display text-[13px] tabular-nums text-slate-300 dark:text-slate-600"
      aria-hidden="true"
    >
      {String(n).padStart(2, '0')}
    </span>
  );
}

/** Quiet text link with arrow, used for row / section navigation. */
export function R1Link({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-900 underline-offset-4 hover:underline dark:text-slate-100"
    >
      {children}
      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
    </Link>
  );
}

/** Subordinate note text for secondary content. */
export function R1Note({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={cn('text-[11px] leading-relaxed text-slate-400 dark:text-slate-500', className)}>
      {children}
    </p>
  );
}
