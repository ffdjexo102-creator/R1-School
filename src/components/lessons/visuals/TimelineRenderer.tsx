'use client';

import React from 'react';
import { Milestone } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { TimelineData } from '@/lib/lessons/visual-objects/types';

/**
 * R1 Timeline template. Owns ALL presentation: axis, event cards, dates,
 * labels, periods, milestones, responsive layout. The AI only provides content.
 */
export function TimelineRenderer({
  data,
  selectedId,
  onSelect,
}: {
  data: TimelineData;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
}) {
  const sorted = [...data.events].sort((a, b) =>
    (a.sortKey || a.date || a.label).localeCompare(b.sortKey || b.date || b.label, undefined, { numeric: true }),
  );
  return (
    <div className="space-y-4">
      {data.eras && data.eras.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="Periods">
          {data.eras.map((era) => (
            <span
              key={era.id}
              title={era.description || undefined}
              className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300"
            >
              {era.label}
            </span>
          ))}
        </div>
      )}
      <ol className="relative space-y-3 border-s-2 border-slate-200 ps-5 dark:border-slate-700 sm:ps-6">
        {sorted.map((event, i) => {
          const selected = selectedId === event.id;
          return (
            <li key={event.id} className="relative">
              <span
                aria-hidden
                className={cn(
                  'absolute -start-[29px] sm:-start-[33px] top-4 flex h-4 w-4 items-center justify-center rounded-full border-2 bg-white dark:bg-slate-900',
                  event.milestone
                    ? 'border-emerald-500'
                    : selected
                      ? 'border-slate-900 dark:border-slate-100'
                      : 'border-slate-300 dark:border-slate-600',
                )}
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    event.milestone ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600',
                  )}
                />
              </span>
              <button
                type="button"
                onClick={() => onSelect?.(selected ? null : event.id)}
                className={cn(
                  'w-full rounded-lg border p-3 text-left transition-colors sm:p-4',
                  selected
                    ? 'border-slate-900 bg-slate-50 dark:border-slate-100 dark:bg-slate-800/70'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700',
                )}
                aria-expanded={selected}
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 tabular-nums">
                    {i + 1}
                  </span>
                  {event.date && (
                    <span className="rounded-md bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white dark:bg-slate-100 dark:text-slate-900">
                      {event.date}
                    </span>
                  )}
                  {event.milestone && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                      <Milestone className="h-3 w-3" /> Milestone
                    </span>
                  )}
                  {event.category && (
                    <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                      {event.category}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {event.label}
                </p>
                {selected && event.description && (
                  <p className="mt-1 text-[13px] leading-relaxed text-slate-600 dark:text-slate-400">
                    {event.description}
                  </p>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
