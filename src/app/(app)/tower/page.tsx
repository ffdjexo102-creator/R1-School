'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, AlertCircle, ArrowRight } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  getMyTowerProgress,
  getTowers,
  type MyTowerProgress,
  type TowerInfo,
} from '@/lib/supabase/tower';
import { FacultyCrest } from '@/components/tower/FacultyCrest';
import { difficultyClasses, difficultyLabel, floorDifficulty, floorXpFor } from '@/lib/tower/display';
import { stageCompletionXp, towerStageLevel } from '@/lib/tower/xp';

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
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* ── Masthead ─────────────────────────────────────────────────────── */}
      <header className="pb-6">
        <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-slate-400 dark:text-slate-500">
          R1 University · Faculty Challenges
        </p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          The Infinite Tower
        </h1>
        {/* Double rule — thick then hairline, the register's closing line */}
        <div className="mt-3 space-y-[3px]">
          <div className="h-[2px] bg-slate-900 dark:bg-slate-100" />
          <div className="h-px bg-slate-300 dark:bg-slate-700" />
        </div>
        <p className="mt-4 text-sm leading-relaxed text-slate-500 dark:text-slate-400 max-w-2xl">
          Seven Faculty Towers. Infinite floors. Climb in strict order — each floor is one
          exercise harder to reach than the last. Solve{' '}
          <span className="font-semibold text-slate-700 dark:text-slate-300">five challenges</span>{' '}
          on a floor to unlock the next; your score depends on time and hints. Hold the highest
          floors for your Faculty, or take records from rivals in the Faculty War.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
          <span>Floors 1–4 · Guided</span>
          <span>5–9 · Easy</span>
          <span>10–19 · Intermediate</span>
          <span>20–999 · Expert</span>
          <span className="text-rose-500">1000+ · Impossible</span>
        </div>
      </header>

      {loading && (
        <div className="flex items-center justify-center py-24 text-slate-400">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      )}

      {error && !loading && (
        <Card>
          <CardContent className="py-8 flex items-center justify-center gap-2 text-rose-500">
            <AlertCircle className="h-5 w-5" />
            {error}
          </CardContent>
        </Card>
      )}

      {!loading && !error && towers.length === 0 && (
        <Card>
          <CardContent className="py-12 text-center text-sm text-slate-400">
            No Faculty Towers exist yet. An administrator can seed them with migration
            20260816000002.
          </CardContent>
        </Card>
      )}

      {!loading && !error && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {towers.map((t) => {
            const p = progressByTower.get(t.id);
            const sl = p ? towerStageLevel(p.tower_xp ?? 0) : null;
            const stageXp = stageCompletionXp(sl?.stage ?? 1);
            const prevStageXp = sl ? stageCompletionXp(sl.stage - 1) : 0;
            const stagePct = sl
              ? Math.min(100, Math.round((((p?.tower_xp ?? 0) - prevStageXp) / Math.max(1, stageXp - prevStageXp)) * 100))
              : 0;
            const diff = floorDifficulty(p?.current_floor ?? 1);
            const isMyFaculty = !!myFacultyId && myFacultyId === t.id;

            return (
              <Link key={t.id} href={`/tower/${t.slug}`} className="group focus-visible:outline-none">
                <Card
                  className={cn(
                    'h-full transition-all overflow-hidden rounded-lg',
                    'border-slate-200 hover:border-slate-400 dark:border-slate-800 dark:hover:border-slate-600',
                    'hover:-translate-y-px focus-within:ring-2 focus-within:ring-primary/40',
                  )}
                >
                  {/* Faculty colour as a structural accent, not decoration */}
                  <div className="h-[3px]" style={{ backgroundColor: t.color }} />
                  <CardContent className="p-5 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <FacultyCrest name={t.icon} color={t.color} />
                      {isMyFaculty ? (
                        <Badge variant="secondary" className="text-[10px] uppercase tracking-wider">
                          Your Faculty
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="text-[10px]">
                          Floor {p?.highest_floor ?? 0}
                        </Badge>
                      )}
                    </div>

                    <div>
                      <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white group-hover:text-primary transition-colors">
                        {t.name}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed line-clamp-2">
                        {t.description}
                      </p>
                    </div>

                    {p && sl ? (
                      <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                        <div className="flex items-end justify-between pt-2">
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Current floor
                            </p>
                            <p className="text-2xl font-black leading-none text-slate-900 dark:text-white mt-1">
                              {p.current_floor}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Stage {sl.stage} · Level {sl.level}
                            </p>
                            <p className="text-sm font-bold text-slate-700 dark:text-slate-300 mt-1">
                              {(p.tower_xp ?? 0).toLocaleString()} XP
                            </p>
                          </div>
                        </div>
                        {/* Stage completion meter */}
                        <div className="h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${stagePct}%`, backgroundColor: t.color }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span
                            className={cn(
                              'font-semibold rounded border px-1.5 py-0.5',
                              difficultyClasses(diff),
                            )}
                          >
                            Next: {difficultyLabel(diff)} · {floorXpFor(p.current_floor)} XP
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 text-slate-400 transition-transform group-hover:translate-x-0.5" />
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                        <span className="text-xs text-slate-400">Not climbed yet</span>
                        <ArrowRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5" />
                      </div>
                    )}
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      <p className="text-xs text-slate-400 dark:text-slate-500 max-w-2xl leading-relaxed">
        Progression is server-authoritative: XP, records, locks and the archive are computed and
        enforced by the database. Your first climb joins that tower&apos;s Faculty.
      </p>
    </div>
  );
}
