'use client';

import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatPercentDelta } from './format';

export interface MetricCardProps {
  label: string;
  value: string;
  /** `null` means "no comparable baseline" — rendered as a dash, not 0 %. */
  delta?: number | null;
  /** Explains what could not be measured, when something could not be. */
  unavailableHint?: string;
  className?: string;
}

/**
 * One number on the dashboard or analytics screen.
 *
 * The delta is deliberately three-state: up, down, or "no baseline". A channel
 * with no history in the comparison window gets a dash and the hint, never a
 * fabricated +0 %.
 */
export function MetricCard({ label, value, delta, unavailableHint, className }: MetricCardProps) {
  const text = formatPercentDelta(delta ?? null);
  const direction = (delta ?? 0) > 0 ? 'up' : (delta ?? 0) < 0 ? 'down' : 'flat';

  return (
    <div
      className={cn(
        'rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-4 shadow-[var(--shadow-low)]',
        className
      )}
    >
      <p className="truncate text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
        {label}
      </p>
      <p className="mt-1.5 text-[22px] font-semibold tabular-nums tracking-[-0.02em] text-[var(--color-text-primary)]">
        {value}
      </p>
      {text !== null ? (
        <p
          className={cn(
            'mt-1 inline-flex items-center gap-1 text-[12px] font-medium tabular-nums',
            direction === 'up' && 'text-[var(--color-success)]',
            direction === 'down' && 'text-[var(--color-error)]',
            direction === 'flat' && 'text-[var(--color-text-secondary)]'
          )}
        >
          {direction === 'up' && <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />}
          {direction === 'down' && <ArrowDownRight className="h-3.5 w-3.5" aria-hidden />}
          {direction === 'flat' && <Minus className="h-3.5 w-3.5" aria-hidden />}
          {text}
        </p>
      ) : (
        <p className="mt-1 text-[12px] text-[var(--color-text-disabled)]" title={unavailableHint}>
          —{unavailableHint ? <span className="sr-only"> {unavailableHint}</span> : null}
        </p>
      )}
    </div>
  );
}
