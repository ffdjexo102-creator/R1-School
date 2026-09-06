'use client';

import React from 'react';
import { Check, Lock, Minus, Sparkles } from 'lucide-react';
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
  const solved = progress?.solved_on_current_floor ?? 0;
  const perFloor = progress?.exercises_per_floor ?? 5;

  // Window: two above the current floor down to three below (min 1).
  const top = Math.max(current + 2, 5);
  const bottom = Math.max(1, current - 3);
  const floors: number[] = [];
  for (let f = top; f >= bottom; f--) floors.push(f);

  const remaining = Math.max(0, perFloor - solved);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden xl:sticky xl:top-6">
      {/* Header — sticky context */}
      <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/20">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400 flex items-center gap-2">
            <span className="h-px w-5 bg-slate-300 dark:bg-slate-600 hidden sm:block" aria-hidden />
            The Climb
          </p>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            Highest <span className="font-bold text-slate-700 dark:text-slate-300">{highest}</span>
            <span className="mx-1.5 text-slate-300">·</span>
            Current <span className="font-bold" style={{ color }}>
              {current}
            </span>
          </span>
        </div>
        {/* Mini current-position bar */}
        <div className="mt-3 flex items-center gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">You are here</span>
          <span className="flex-1 h-px bg-slate-200 dark:bg-slate-700" aria-hidden />
          <span className="text-[11px] font-semibold tabular-nums" style={{ color }}>
            Floor {current}
          </span>
          <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-bold', difficultyClasses(floorDifficulty(current)))}>
            {difficultyLabel(floorDifficulty(current))}
          </span>
        </div>
      </div>

      {/* Current floor — the "home" card, visually dominant */}
      <div
        className="relative mx-3 mt-3 rounded-xl border-2 p-4 sm:p-5"
        style={{ borderColor: `${color}30`, backgroundColor: `${color}08` }}
        role="region"
        aria-label={`Current floor ${current}, ${remaining} exercises to advance`}
      >
        <div className="absolute -top-2.5 left-4 flex items-center gap-1.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1 shadow-sm">
          <span className="h-1.5 w-1.5 rounded-full motion-safe:animate-pulse" style={{ backgroundColor: color }} aria-hidden />
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">You are here</span>
        </div>
        <div className="flex items-start justify-between gap-3 mt-1">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">Current floor</p>
            <p className="text-[32px] font-black leading-none tracking-[-0.03em] tabular-nums mt-1" style={{ color }}>
              {current}
              <span className="ml-2 text-[12px] font-semibold text-slate-400 align-super">/ 1000</span>
            </p>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-1">
              {remaining > 0 ? (
                <>
                  <span className="font-bold text-slate-700 dark:text-slate-300">{remaining} more</span> to unlock Floor {current + 1}
                </>
              ) : (
                <span className="font-bold text-emerald-600 dark:text-emerald-400">Floor complete — next unlocked</span>
              )}
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Progress</p>
            <p className="text-sm font-bold tabular-nums mt-1">
              <span className="text-slate-900 dark:text-white">{solved}</span>
              <span className="text-slate-300 dark:text-slate-600"> / {perFloor}</span>
            </p>
            <div className="mt-2 flex gap-1" aria-label={`${solved} of ${perFloor} solved`}>
              {Array.from({ length: perFloor }).map((_, i) => (
                <span
                  key={i}
                  className={cn('h-1.5 w-5 rounded-full transition-colors', i < solved ? '' : 'bg-slate-200 dark:bg-slate-700')}
                  style={i < solved ? { backgroundColor: color } : undefined}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-2 text-[11px]">
          <span className={cn('inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold', difficultyClasses(floorDifficulty(current)))}>
            <Sparkles className="h-3 w-3 opacity-70" aria-hidden />
            {difficultyLabel(floorDifficulty(current))} · {floorXpFor(current)} XP
          </span>
          <span className="ml-auto text-xs font-semibold" style={{ color }}>
            Solve 5 to advance →
          </span>
        </div>
      </div>

      {/* Timeline */}
      <div className="relative mt-4 px-3 pb-3">
        {/* Vertical rule */}
        <div className="absolute left-[22px] top-2 bottom-6 w-px bg-slate-100 dark:bg-slate-800" aria-hidden />
        <ol className="space-y-1" aria-label="Nearby floors">
          {/* Summit — distant, restrained */}
          <li className="relative flex items-center gap-3 pl-8 pr-3 py-2 rounded-lg bg-slate-50/70 dark:bg-slate-800/20 border border-slate-100 dark:border-slate-800">
            <span
              className="absolute left-1.5 flex h-5 w-5 items-center justify-center rounded-full border bg-white dark:bg-slate-900 text-[11px] font-black"
              style={{ borderColor: '#f43f5e55', color: '#e11d48' }}
              aria-hidden
            >
              ∞
            </span>
            <span className="text-[13px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">Floor 1000</span>
            <span className="text-[10px] uppercase tracking-wider font-medium text-slate-400">Summit · Impossible</span>
            <span className="ml-auto text-[11px] tabular-nums text-slate-400">{floorXpFor(1000)} XP</span>
          </li>

          {top < 999 && (
            <li className="flex items-center justify-center py-1 pl-8" aria-hidden>
              <span className="flex items-center gap-1 text-[10px] tracking-widest text-slate-300 dark:text-slate-600">
                <Minus className="h-3 w-3" /> · · ·
              </span>
            </li>
          )}

          {floors.map((f) => {
            const isCurrent = f === current;
            const isDone = f < current || (f === current && false) || f <= highest;
            // Current floor already shown as home card — render it as active timeline entry too, but muted to avoid duplication
            // Actually we skip rendering current in the list to keep home dominant; show it as a connector.
            if (isCurrent) {
              return (
                <li key={f} className="relative flex items-center gap-3 pl-8 pr-3 py-2.5">
                  <span
                    className="absolute left-0 flex h-7 w-7 items-center justify-center rounded-full border-2 bg-white dark:bg-slate-900 shadow-sm"
                    style={{ borderColor: color, color: 'white', backgroundColor: color }}
                    aria-label="Current floor"
                  >
                    <span className="text-[10px] font-black">▶</span>
                  </span>
                  <span className="text-[13px] font-black tracking-tight tabular-nums" style={{ color }}>
                    Floor {f}
                  </span>
                  <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-bold', difficultyClasses(floorDifficulty(f)))}>
                    {difficultyLabel(floorDifficulty(f))}
                  </span>
                  <span className="ml-auto text-[11px] font-semibold" style={{ color }}>
                    Current
                  </span>
                </li>
              );
            }
            const isCompleted = f <= highest;
            const isLocked = !isCompleted;
            const diff = floorDifficulty(f);
            return (
              <li
                key={f}
                className={cn(
                  'relative flex items-center gap-3 pl-8 pr-3 py-2.5 rounded-lg transition-colors',
                  isCompleted && 'hover:bg-slate-50 dark:hover:bg-slate-800/40',
                  isLocked && 'opacity-90',
                )}
              >
                {/* Timeline dot */}
                <span
                  className={cn(
                    'absolute left-1 flex h-5 w-5 items-center justify-center rounded-full border bg-white dark:bg-slate-900 text-[11px]',
                    isCompleted && 'border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400',
                    isLocked && 'border-slate-200 dark:border-slate-700 text-slate-300 dark:text-slate-600',
                  )}
                  aria-hidden
                >
                  {isCompleted ? <Check className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                </span>

                <span
                  className={cn(
                    'text-[13px] tabular-nums',
                    isCompleted ? 'font-medium text-slate-600 dark:text-slate-300' : 'font-medium text-slate-400 dark:text-slate-500',
                  )}
                >
                  Floor {f}
                </span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500 hidden sm:inline">{difficultyLabel(diff)}</span>
                <span className={cn('sm:hidden rounded-full border px-1.5 py-0.5 text-[10px] font-medium', difficultyClasses(diff))}>
                  {difficultyLabel(diff).slice(0, 3)}
                </span>

                <span className="ml-auto flex items-center gap-2 text-[11px] tabular-nums">
                  {isCompleted ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 text-[10px] font-bold">
                      <Check className="h-3 w-3" /> Cleared
                    </span>
                  ) : f === current + 1 ? (
                    <span className="hidden sm:inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                      Next — unlock at Floor {current}
                    </span>
                  ) : (
                    <span className="text-slate-400 dark:text-slate-600">Locked</span>
                  )}
                  <span className="hidden sm:inline text-slate-400 w-14 text-right">{floorXpFor(f)} XP</span>
                </span>
              </li>
            );
          })}
        </ol>
        <p className="mt-3 text-center text-[10px] leading-relaxed text-slate-400 dark:text-slate-500 px-2">
          Floors unlock in order. You are on <span className="font-semibold text-slate-600 dark:text-slate-300">Floor {current}</span> — complete it to reach {current + 1}.
        </p>
      </div>
    </div>
  );
}
