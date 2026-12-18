'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { Banner } from '@astryxdesign/core/Banner';
import { Skeleton } from '@astryxdesign/core/Skeleton';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n/provider';

/**
 * R1 University — shared Astryx editorial primitives.
 * Consumes Astryx core components and semantic CSS tokens so typography,
 * hierarchy, borders, progress bars, skeletons, banners, and empty states stay
 * unified across every workspace and theme.
 */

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
    <header className="space-y-3 border-b border-[var(--color-border)] pb-5">
      <Text type="supporting" color="secondary" className="uppercase tracking-[0.14em] text-[11px] font-semibold">
        {kicker}
      </Text>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <Heading level={1} type="display-3">
          {title}
        </Heading>
        {action && <div className="shrink-0 pb-0.5">{action}</div>}
      </div>
      {lede && (
        <Text type="body" color="secondary" className="max-w-2xl leading-relaxed">
          {lede}
        </Text>
      )}
      {meta && (
        <Text type="supporting" color="secondary">
          {meta}
        </Text>
      )}
    </header>
  );
}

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
      <div className="flex items-baseline justify-between gap-4 border-b border-[var(--color-border)] pb-2">
        <div className="flex items-baseline gap-2">
          <Heading level={2} className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-secondary)]">
            {label}
          </Heading>
          {hint && (
            <Text type="supporting" color="secondary">
              {hint}
            </Text>
          )}
        </div>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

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
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between text-[var(--text-supporting-size,0.75rem)] font-medium text-[var(--color-text-secondary)]">
        <span>{label}</span>
        {detail && <span className="tabular-nums">{detail}</span>}
      </div>
      {accentColor ? (
        <div
          className="h-1.5 w-full overflow-hidden rounded-[var(--radius-full)] bg-[var(--color-track)]"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={label}
        >
          <div
            className="h-full rounded-[var(--radius-full)] transition-all duration-[var(--duration-medium,280ms)]"
            style={{ width: `${pct}%`, backgroundColor: accentColor }}
          />
        </div>
      ) : (
        <ProgressBar label={label} value={pct} max={100} isLabelHidden />
      )}
    </div>
  );
}

export function R1Index({ n }: { n: number }) {
  return (
    <span
      className="w-7 shrink-0 text-[var(--text-supporting-size,0.75rem)] font-semibold tabular-nums text-[var(--color-text-disabled)]"
      aria-hidden="true"
    >
      {String(n).padStart(2, '0')}
    </span>
  );
}

export function R1Link({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-text-accent)] underline-offset-4 hover:underline"
    >
      {children}
      <ArrowRight className="h-3.5 w-3.5 rtl:scale-x-[-1]" aria-hidden="true" />
    </Link>
  );
}

export function R1Note({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={cn('text-[var(--text-supporting-size,0.75rem)] leading-relaxed text-[var(--color-text-secondary)]', className)}>
      {children}
    </p>
  );
}

export function R1Page({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('mx-auto max-w-6xl space-y-8 pb-10', className)}>{children}</div>;
}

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
    <div className="rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-6">
      <EmptyState
        title={title}
        description={body}
        actions={action}
        isCompact
      />
    </div>
  );
}

export function R1Loading({ label, rows = 3 }: { label?: string; rows?: number }) {
  const { t } = useI18n();
  return (
    <ol className="divide-y divide-[var(--color-border)] rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)]" aria-live="polite" aria-label={label ?? t('r1.loading')}>
      {Array.from({ length: rows }).map((_, i) => (
        <li key={i} className="flex items-center gap-4 px-4 py-4">
          <Skeleton width={28} height={14} radius={2} index={i} />
          <div className="flex-1 space-y-2">
            <Skeleton width="66%" height={14} radius={2} index={i} />
            <Skeleton width="35%" height={10} radius={2} index={i} />
          </div>
        </li>
      ))}
    </ol>
  );
}

export function R1Error({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  const { t } = useI18n();
  return (
    <Banner
      status="error"
      title={message}
      endContent={
        onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="text-xs font-semibold text-[var(--color-on-error-muted)] underline underline-offset-2 hover:no-underline"
          >
            {t('r1.retry')}
          </button>
        ) : undefined
      }
    />
  );
}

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
    <div className="overflow-x-auto rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)]">
      <table className="w-full border-collapse text-start" style={{ minWidth }}>
        <thead>
          <tr className="border-b border-[var(--color-border-emphasized)] bg-[var(--color-background-muted)]">
            {columns.map((c, i) => (
              <th
                key={c}
                scope="col"
                className={cn(
                  'px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]',
                  i === 0 && 'w-28',
                  i === columns.length - 1 && 'text-end',
                )}
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--color-border)]">{children}</tbody>
      </table>
    </div>
  );
}

export function R1StatLedger({ stats }: { stats: { v: string; l: string }[] }) {
  return (
    <dl className="grid grid-cols-3 gap-4 border-t border-[var(--color-border)] pt-4 text-center sm:text-start">
      {stats.map((s) => (
        <div key={s.l}>
          <dt className="mt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-secondary)]">
            {s.l}
          </dt>
          <dd className="text-[var(--text-heading-2-size,1.25rem)] font-semibold tabular-nums text-[var(--color-text-primary)]">
            {s.v}
          </dd>
        </div>
      ))}
    </dl>
  );
}
