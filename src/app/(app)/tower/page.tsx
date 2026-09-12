'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, AlertCircle, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  getMyTowerProgress,
  getTowers,
  type MyTowerProgress,
  type TowerInfo,
} from '@/lib/supabase/tower';
import { FacultyCrest } from '@/components/tower/FacultyCrest';
import { difficultyLabel, floorDifficulty, floorXpFor } from '@/lib/tower/display';
import { stageCompletionXp, towerStageLevel } from '@/lib/tower/xp';
import { R1Index, R1Masthead, R1Note, R1Section } from '@/components/r1/R1';

function errText(reason: unknown): string {
  if (reason instanceof Error) return reason.message;
  return 'Failed to load the towers.';
}

export default function TowerHomePage() {
  const [towers, setTowers] = useState<TowerInfo[]>([]);
  const [progress, setProgress] = useState<MyTowerProgress[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [t, p] = await Promise.all([getTowers(), getMyTowerProgress()]);
        if (cancelled) return;
        setTowers(t);
        setProgress(p);
      } catch (err) {
        if (!cancelled) setError(errText(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const progressByTower = new Map(progress.map((p) => [p.tower_id, p]));
  const myFacultyId = progress.find((p) => p.faculty_id)?.faculty_id ?? null;

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <R1Masthead
        kicker="R1 University · Faculty challenges · In development"
        title="The Curriculum"
        lede={
          <>
            Seven faculty towers, climbed in strict order — each floor is one exercise harder to
            reach than the last. Solve <span className="font-semibold text-slate-700 dark:text-slate-300">five challenges</span> on
            a floor to unlock the next; your score depends on time and hints.
          </>
        }
        meta="Floors 1–4 · Guided    5–9 · Easy    10–19 · Intermediate    20–999 · Expert    1000+ · Impossible"
      />

      {loading && (
        <div className="flex items-center gap-2 py-16 text-[13px] text-slate-400" aria-live="polite">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Preparing the faculty register…
        </div>
      )}

      {error && !loading && (
        <div className="flex items-center gap-2 border-t border-slate-200 py-6 text-[13px] text-red-700 dark:border-slate-800 dark:text-red-300" role="alert">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {error}
        </div>
      )}

      {!loading && !error && towers.length === 0 && (
        <div className="border-t border-slate-200 py-10 text-center dark:border-slate-800">
          <p className="text-[13px] font-medium text-slate-700 dark:text-slate-300">No faculty towers exist yet.</p>
          <p className="mt-1 text-xs text-slate-500">An administrator can seed them with migration 20260816000002.</p>
        </div>
      )}

      {!loading && !error && towers.length > 0 && (
        <R1Section label="Faculties" hint={`${towers.length} departments`}>
          <ol>
            {towers.map((t, i) => {
              const p = progressByTower.get(t.id);
              const sl = p ? towerStageLevel(p.tower_xp ?? 0) : null;
              const stageXp = stageCompletionXp(sl?.stage ?? 1);
              const prevStageXp = sl ? stageCompletionXp(sl.stage - 1) : 0;
              const stagePct = sl
                ? Math.min(100, Math.round((((p?.tower_xp ?? 0) - prevStageXp) / Math.max(1, stageXp - prevStageXp)) * 100))
                : 0;
              const currentFloor = p?.current_floor ?? 0;
              const diff = floorDifficulty(currentFloor || 1);
              const isMyFaculty = !!myFacultyId && myFacultyId === t.id;

              return (
                <li key={t.id} className="border-t border-slate-200 last:border-b dark:border-slate-800">
                  <Link
                    href={`/tower/${t.slug}`}
                    className="group grid grid-cols-[auto_1fr] items-start gap-x-4 gap-y-3 py-5 sm:grid-cols-[auto_auto_1fr_auto] sm:items-center sm:gap-x-5"
                    aria-label={`${t.name} — ${p ? `floor ${p.current_floor}` : 'not started'}`}
                  >
                    <R1Index n={i + 1} />
                    <span className="hidden sm:block">
                      <FacultyCrest name={t.icon} color={t.color} />
                    </span>
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="text-[15px] font-semibold tracking-tight text-slate-900 group-hover:underline group-hover:underline-offset-4 dark:text-white">
                          {t.name}
                        </span>
                        {isMyFaculty ? (
                          <span
                            className="inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                            style={{ color: t.color, borderColor: `${t.color}40`, backgroundColor: `${t.color}0d` }}
                          >
                            Your faculty
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            {p ? `Floor ${p.highest_floor}` : 'Not climbed yet'}
                          </span>
                        )}
                      </span>
                      <span className="mt-1 line-clamp-2 block max-w-xl text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
                        {t.description}
                      </span>
                      {p && sl ? (
                        <span className="mt-2.5 block max-w-xl">
                          <span className="flex items-baseline justify-between text-[11px] text-slate-400">
                            <span>Stage {sl.stage} progress</span>
                            <span className="tabular-nums">{stagePct}%</span>
                          </span>
                          <span className="r1-meter mt-1" aria-hidden="true">
                            <span style={{ width: `${stagePct}%`, backgroundColor: t.color }} />
                          </span>
                        </span>
                      ) : (
                        <span className="mt-2 block text-xs text-slate-400">Begins at Floor 1 · Guided</span>
                      )}
                    </span>
                    <span className="col-span-2 flex items-center gap-5 sm:col-span-1">
                      <span className="flex items-baseline gap-5">
                        <span>
                          <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Floor</span>
                          <span className="mt-0.5 block font-display text-[22px] tabular-nums leading-none text-slate-900 dark:text-white">
                            {p ? currentFloor : '—'}
                          </span>
                        </span>
                        <span>
                          <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Standing</span>
                          <span className="mt-0.5 block text-[13px] font-semibold tabular-nums" style={p && sl ? { color: t.color } : undefined}>
                            {p && sl ? `S${sl.stage}·L${sl.level}` : '—'}
                          </span>
                        </span>
                        <span className="hidden md:block">
                          <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Work</span>
                          <span className="mt-0.5 block text-[13px] tabular-nums text-slate-500">
                            {p ? `${(p.tower_xp ?? 0).toLocaleString()} XP` : `${floorXpFor(1)} XP / floor`}
                          </span>
                        </span>
                      </span>
                      <span className="ml-auto hidden text-[11px] font-medium text-slate-400 sm:block lg:hidden xl:block">
                        {p ? difficultyLabel(diff) : 'Guided'}
                      </span>
                      <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </R1Section>
      )}

      {!loading && !error && towers.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-5 dark:border-slate-800">
          <R1Note>
            Progression is server-authoritative: XP, records, locks and the archive are computed and
            enforced by the database. Your first climb joins that tower&apos;s faculty.
          </R1Note>
          <Link href="/dashboard">
            <Button variant="outline" size="sm" className="text-xs">Back to overview</Button>
          </Link>
        </div>
      )}
    </div>
  );
}
