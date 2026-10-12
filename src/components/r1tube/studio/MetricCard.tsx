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
        'rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900',
        className
      )}
    >
      <p className="truncate text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400">
        {label}
      </p>
      <p className="mt-1.5 text-[22px] font-semibold tabular-nums tracking-[-0.02em] text-slate-900 dark:text-white">
        {value}
      </p>
      {text !== null ? (
        <p
          className={cn(
            'mt-1 inline-flex items-center gap-1 text-[12px] font-medium tabular-nums',
            direction === 'up' && 'text-emerald-600 dark:text-emerald-400',
            direction === 'down' && 'text-red-600 dark:text-red-400',
            direction === 'flat' && 'text-slate-500 dark:text-slate-400'
          )}
        >
          {direction === 'up' && <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />}
          {direction === 'down' && <ArrowDownRight className="h-3.5 w-3.5" aria-hidden />}
          {direction === 'flat' && <Minus className="h-3.5 w-3.5" aria-hidden />}
          {text}
        </p>
      ) : (
        <p className="mt-1 text-[12px] text-slate-400 dark:text-slate-500" title={unavailableHint}>
          —{unavailableHint ? <span className="sr-only"> {unavailableHint}</span> : null}
        </p>
      )}
    </div>
  );
}
