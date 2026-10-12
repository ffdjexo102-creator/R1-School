'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n/provider';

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

/**
 * Standard document page shell — the Tier 1 rhythm.
 * `max-w-6xl mx-auto px-0 space-y-10 pb-10`. Route-group layouts already
 * supply outer padding; this keeps every document page on one register.
 */
export function R1Page({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('mx-auto max-w-6xl space-y-10 pb-10', className)}>{children}</div>;
}

/** Quiet empty state — hairline entry, no dashed cards or theatrics. */
export function R1Empty({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="border-t border-slate-200 py-6 dark:border-slate-800">
      <p className="text-[13px] font-medium text-slate-700 dark:text-slate-300">{title}</p>
      {body && <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500">{body}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/** Quiet loading state — hairline skeleton bars, matching Dashboard/Lessons. */
export function R1Loading({ label, rows = 3 }: { label?: string; rows?: number }) {
  const { t } = useI18n();
  return (
    <ol className="mt-1" aria-live="polite" aria-label={label ?? t('r1.loading')}>
      {Array.from({ length: rows }).map((_, i) => (
        <li
          key={i}
          className="flex items-center gap-4 border-t border-slate-200 py-4 last:border-b dark:border-slate-800"
        >
          <span className="h-3 w-7 bg-slate-100 dark:bg-slate-800" aria-hidden="true" />
          <span className="flex-1 space-y-2" aria-hidden="true">
            <span className="block h-3.5 w-2/3 bg-slate-100 dark:bg-slate-800" />
            <span className="block h-2.5 w-1/3 bg-slate-100 dark:bg-slate-800" />
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Quiet inline error — hairline rule, matching Dashboard. */
export function R1Error({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  const { t } = useI18n();
  return (
    <div
      className="flex items-center gap-2 border-b border-red-200 pb-3 text-xs font-medium text-red-700 dark:border-red-900/40 dark:text-red-300"
      role="alert"
    >
      <span className="flex-1">{message}</span>
      {onRetry && (
        <button
          onClick={onRetry}
          className="font-semibold underline underline-offset-2 hover:no-underline"
        >
          {t('r1.retry')}
        </button>
      )}
    </div>
  );
}

/**
 * Ledger table — the Dashboard "Recent activity" language.
 * Thin 2px header rule, 10px uppercase headings, hairline rows.
 */
export function R1LedgerTable({
  columns,
  children,
  minWidth = 560,
}: {
  columns: string[];
  children: React.ReactNode;
  minWidth?: number;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left" style={{ minWidth }}>
        <thead>
          <tr className="border-t-2 border-slate-900 dark:border-slate-100">
            {columns.map((c, i) => (
              <th
                key={c}
                scope="col"
                className={cn(
                  'py-2.5 pr-4 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400',
                  i === 0 && 'w-24',
                  i === columns.length - 1 && 'text-right',
                )}
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** Ledger stat row — Dashboard "Standing" subordinate ledger. */
export function R1StatLedger({ stats }: { stats: { v: string; l: string }[] }) {
  return (
    <dl className="grid grid-cols-3 gap-4 border-t border-slate-200 pt-4 text-center dark:border-slate-800 sm:text-left">
      {stats.map((s) => (
        <div key={s.l}>
          <dt className="mt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
            {s.l}
          </dt>
          <dd className="font-display text-[20px] tabular-nums text-slate-900 dark:text-white">
            {s.v}
          </dd>
        </div>
      ))}
    </dl>
  );
}
