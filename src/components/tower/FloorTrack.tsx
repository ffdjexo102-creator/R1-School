'use client';

import React from 'react';
import { Check, Lock, Minus } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { MyTowerProgress } from '@/lib/supabase/tower';
import { difficultyClasses, difficultyLabel, floorDifficulty, floorXpFor } from '@/lib/tower/display';

/**
 * The Climb — a vertical cross-section of the tower around the learner's
 * position. Reads straight off the server-derived progress snapshot:
 *
 *   ▲ …            floors above the next one are LOCKED (climb in order)
 *   ▶ Floor N      CURRENT — the only floor that can be attempted
 *   ✓ N-1 …        completed floors
 *   ∞ Floor 1000   the Impossible spire, always visible at the top
 *
 * Pure display: every state comes from the authoritative progress row.
 */
export function FloorTrack({ progress, color }: { progress: MyTowerProgress | null; color: string }) {
  const current = progress?.current_floor ?? 1;
  const highest = progress?.highest_floor ?? 0;

  // Window: two above the current floor down to three below (min 1).
  const top = Math.max(current + 2, 5);
  const bottom = Math.max(1, current - 3);
  const floors: number[] = [];
  for (let f = top; f >= bottom; f--) floors.push(f);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">
          The Climb
        </p>
        <p className="text-[11px] text-slate-400 dark:text-slate-500">
          Highest reached: <span className="font-semibold text-slate-600 dark:text-slate-300">{highest}</span>
        </p>
      </div>

      <ol className="divide-y divide-slate-100 dark:divide-slate-800">
        {/* The distant academic summit — restrained, never a game badge */}
        <li className="flex items-center gap-3 px-4 py-2.5 bg-slate-50/60 dark:bg-slate-800/30">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-rose-300/60 dark:border-rose-900 text-rose-500 text-[11px] font-black">
            ∞
          </span>
          <span className="text-sm font-medium text-slate-500 dark:text-slate-400 tabular-nums">Floor 1000</span>
          <span className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">The Summit · Impossible</span>
          <span className="ml-auto text-[11px] text-slate-400 tabular-nums">{floorXpFor(1000)} XP</span>
        </li>

        {/* Gap indicator between the summit and the visible window */}
        {top < 999 && (
          <li className="flex items-center justify-center py-1 text-slate-300 dark:text-slate-700" aria-hidden>
            <Minus className="h-3 w-3" />
          </li>
        )}

        {floors.map((f) => {
          const isCurrent = f === current;
          const isDone = f <= highest;
          const isLocked = !isCurrent && !isDone;
          const diff = floorDifficulty(f);
          return (
            <li
              key={f}
              className={cn(
                'flex items-center gap-3 px-4 py-2.5',
                isCurrent && 'bg-slate-50 dark:bg-slate-800/50',
              )}
              style={isCurrent ? { boxShadow: `inset 3px 0 0 ${color}` } : undefined}
            >
              <span
                className={cn(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[11px]',
                  isCurrent && 'text-white font-bold',
                  !isCurrent && isDone && 'text-emerald-600 dark:text-emerald-400',
                  isLocked && 'bg-transparent border border-slate-200 dark:border-slate-700 text-slate-300 dark:text-slate-600',
                )}
                style={isCurrent ? { backgroundColor: color } : undefined}
              >
                {isCurrent ? '▶' : isDone ? <Check className="h-3.5 w-3.5" /> : <Lock className="h-3 w-3" />}
              </span>
              <span
                className={cn(
                  'text-sm tabular-nums',
                  isCurrent ? 'font-bold text-slate-900 dark:text-white' : isDone ? 'font-medium text-slate-500 dark:text-slate-400' : 'text-slate-400 dark:text-slate-600',
                )}
              >
                Floor {f}
              </span>
              {isCurrent ? (
                <span className={cn('rounded border px-1.5 py-0.5 text-[10px] font-semibold', difficultyClasses(diff))}>
                  {difficultyLabel(diff)}
                </span>
              ) : (
                <span className="text-[11px] text-slate-400 dark:text-slate-600">{difficultyLabel(diff)}</span>
              )}
              <span className="ml-auto flex items-center gap-3 text-[11px] tabular-nums">
                {isDone && <span className="text-slate-400 dark:text-slate-500">Cleared</span>}
                {isLocked && <span className="text-slate-300 dark:text-slate-600">Locked</span>}
                {isCurrent && (
                  <span className="font-semibold" style={{ color }}>
                    Solve 5 to advance
                  </span>
                )}
                <span className="text-slate-400 w-14 text-right">{floorXpFor(f)} XP</span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
