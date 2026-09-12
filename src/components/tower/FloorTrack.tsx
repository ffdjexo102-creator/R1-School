'use client';

import React from 'react';
import { Check, Lock, Minus } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { MyTowerProgress } from '@/lib/supabase/tower';
import { difficultyLabel, floorDifficulty, floorXpFor } from '@/lib/tower/display';

/**
 * The Climb — a ledger of the tower around the learner's position.
 * Flat register rows on hairlines; the current floor is marked by type
 * and a faculty-colour rule, never by glow or elevation.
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
    <section
      aria-label={`Your position — floor ${current}`}
      className="xl:sticky xl:top-6"
    >
      <h2 className="r1-section-label text-slate-500 dark:text-slate-400">
        The climb
        <span className="ml-2 font-medium normal-case tracking-normal text-slate-400">
          Highest {highest} · Current {current}
        </span>
      </h2>

      {/* Current floor — marked entry */}
      <div
        className="mt-3 border-t-2 pt-4"
        style={{ borderColor: color }}
        role="region"
        aria-label={`Current floor ${current}, ${remaining} exercises to advance`}
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
          You are here
        </p>
        <p className="mt-1 font-display text-[34px] tabular-nums leading-none text-slate-900 dark:text-white">
          <span style={{ color }}>Floor {current}</span>
          <span className="ml-2 align-middle font-sans text-[12px] font-medium text-slate-400">/ 1000</span>
        </p>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {remaining > 0 ? (
            <>
              <span className="font-semibold text-slate-800 dark:text-slate-200">{remaining} more</span> to unlock Floor {current + 1}
              {' · '}
              {difficultyLabel(floorDifficulty(current))} · {floorXpFor(current)} XP
            </>
          ) : (
            <span className="font-semibold text-emerald-700 dark:text-emerald-300">Floor complete — next unlocked</span>
          )}
        </p>
        <div className="mt-3 flex items-center gap-2">
          <span className="text-[11px] tabular-nums text-slate-500">{solved} / {perFloor}</span>
          <span className="r1-meter flex-1" role="img" aria-label={`${solved} of ${perFloor} solved`}>
            <span style={{ width: `${Math.round((solved / perFloor) * 100)}%`, backgroundColor: color }} />
          </span>
        </div>
      </div>

      {/* Nearby floors ledger */}
      <ol className="mt-6" aria-label="Nearby floors">
        <li className="flex items-baseline gap-3 border-t border-slate-200 py-2.5 dark:border-slate-800">
          <span className="w-5 shrink-0 text-center font-display text-[13px] text-slate-400 dark:text-slate-500" aria-hidden="true">∞</span>
          <span className="text-[13px] font-medium tabular-nums text-slate-600 dark:text-slate-300">Floor 1000</span>
          <span className="text-[11px] uppercase tracking-wider text-slate-400">Summit · Impossible</span>
          <span className="ml-auto text-[11px] tabular-nums text-slate-400">{floorXpFor(1000)} XP</span>
        </li>

        {top < 999 && (
          <li className="flex items-center gap-1 border-t border-slate-200 py-1.5 text-slate-300 dark:border-slate-800 dark:text-slate-600" aria-hidden="true">
            <Minus className="h-3 w-3" /> · · ·
          </li>
        )}

        {floors.map((f) => {
          if (f === current) {
            return (
              <li key={f} className="flex items-baseline gap-3 border-t-2 py-2.5" style={{ borderColor: color }}>
                <span className="w-5 shrink-0 text-center text-[10px] font-bold text-slate-400 dark:text-slate-500" aria-hidden="true">—</span>
                <span className="text-[13px] font-semibold tabular-nums" style={{ color }}>Floor {f}</span>
                <span className="text-[11px] text-slate-500">{difficultyLabel(floorDifficulty(f))}</span>
                <span className="ml-auto text-[11px] font-semibold" style={{ color }}>Current</span>
              </li>
            );
          }
          const isCompleted = f <= highest;
          const diff = floorDifficulty(f);
          return (
            <li
              key={f}
              className={cn('flex items-baseline gap-3 border-t border-slate-200 py-2.5 dark:border-slate-800')}
            >
              <span className="flex w-5 shrink-0 justify-center" aria-hidden="true">
                {isCompleted ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Lock className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600" />
                )}
              </span>
              <span
                className={cn(
                  'text-[13px] tabular-nums',
                  isCompleted ? 'text-slate-700 dark:text-slate-300' : 'text-slate-400 dark:text-slate-500',
                )}
              >
                Floor {f}
              </span>
              <span className="hidden text-[11px] text-slate-400 sm:inline">{difficultyLabel(diff)}</span>
              <span className="ml-auto text-[11px] tabular-nums text-slate-400">
                {isCompleted ? 'Cleared' : f === current + 1 ? 'Next' : 'Locked'}
                <span className="ml-2 hidden sm:inline">{floorXpFor(f)} XP</span>
              </span>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 border-t border-slate-200 pt-3 text-[11px] leading-relaxed text-slate-400 dark:border-slate-800 dark:text-slate-500">
        Floors unlock in order — complete Floor {current} to reach {current + 1}.
      </p>
    </section>
  );
}
