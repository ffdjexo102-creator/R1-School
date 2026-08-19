'use client';

import { cn } from '@/lib/utils';

interface StepIndicatorProps {
  /** Step labels in order (e.g. ['Open OpenRouter', 'Verify account', …]). */
  steps: readonly string[];
  /** Current step index (0-based). */
  current: number;
}

/**
 * Screen-reader friendly 4-step progress indicator. Renders labeled segments
 * with aria-current on the active one and an aria-live summary for SRs.
 */
export function StepIndicator({ steps, current }: StepIndicatorProps) {
  return (
    <nav
      aria-label="Connection progress"
      className="w-full"
      aria-live="polite"
    >
      <ol className="flex items-center gap-1.5">
        {steps.map((label, i) => {
          const state = i < current ? 'done' : i === current ? 'current' : 'todo';
          return (
            <li key={label} className="flex-1 min-w-0">
              <div
                className={cn(
                  'h-1.5 rounded-full transition-colors',
                  state === 'done' && 'bg-emerald-500',
                  state === 'current' && 'bg-blue-600',
                  state === 'todo' && 'bg-slate-200 dark:bg-slate-700',
                )}
              />
              <p
                className={cn(
                  'mt-1.5 text-[11px] font-medium truncate',
                  state === 'current'
                    ? 'text-blue-700 dark:text-blue-400'
                    : state === 'done'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400 dark:text-slate-500',
                )}
                aria-current={state === 'current' ? 'step' : undefined}
              >
                {i + 1}. {label}
              </p>
            </li>
          );
        })}
      </ol>
      <p className="sr-only">
        Step {current + 1} of {steps.length}: {steps[current]}
      </p>
    </nav>
  );
}