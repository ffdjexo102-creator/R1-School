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
import { towerAssetForSlug } from '@/lib/tower/assets';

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
        <div className="mt-2 flex items-center gap-3">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">The Curriculum</h1>
          <span
            className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-700 ring-1 ring-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:ring-amber-800"
            title="Curriculum is currently under development."
          >
            Beta
          </span>
        </div>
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

            const asset = towerAssetForSlug(t.slug);
            return (
              <Link key={t.id} href={`/tower/${t.slug}`} className="group focus-visible:outline-none">
                <Card
                  className={cn(
                    'h-full transition-all overflow-hidden rounded-xl flex flex-col',
                    'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700',
                    'hover:shadow-elevated hover:-translate-y-[2px] focus-within:ring-2 focus-within:ring-primary/30',
                  )}
                >
                  {/* ── Faculty header media ── */}
                  <div className="relative h-[132px] overflow-hidden bg-slate-50 dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800">
                    {asset ? (
                      <img
                        src={asset}
                        alt=""
                        aria-hidden="true"
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 h-full w-full object-cover object-top opacity-[0.92] transition-transform duration-700 motion-safe:group-hover:scale-[1.02]"
                      />
                    ) : (
                      <div className="absolute inset-0 bg-gradient-to-br from-slate-100 to-slate-50 dark:from-slate-800 dark:to-slate-900" />
                    )}
                    {/* Readability veil — keeps the crest + badge legible without blocking the illustration */}
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-900/55 via-slate-900/10 to-white/0 dark:from-slate-950/60 dark:via-transparent" />
                    <div className="absolute inset-0 bg-gradient-to-r from-white/85 via-white/30 to-transparent dark:from-slate-900/80 dark:via-slate-900/20" />
                    {/* Faculty colour rule */}
                    <div className="absolute bottom-0 left-0 right-0 h-[3px]" style={{ backgroundColor: t.color }} />
                    {/* Crest + badge */}
                    <div className="absolute left-4 bottom-4 flex items-end gap-3">
                      <span className="rounded-lg bg-white/95 dark:bg-slate-900/90 backdrop-blur shadow-sm ring-1 ring-black/5 p-1.5">
                        <FacultyCrest name={t.icon} color={t.color} />
                      </span>
                    </div>
                    <div className="absolute right-3 top-3">
                      {isMyFaculty ? (
                        <span
                          className="inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider shadow-sm backdrop-blur"
                          style={{
                            backgroundColor: `${t.color}14`,
                            color: t.color,
                            borderColor: `${t.color}30`,
                          }}
                        >
                          Your Faculty
                        </span>
                      ) : (
                        <Badge variant="secondary" className="text-[10px] bg-white/90 dark:bg-slate-900/80 backdrop-blur border-slate-200/60">
                          Floor {p?.highest_floor ?? 0}
                        </Badge>
                      )}
                    </div>
                    {/* Faculty name watermark — large, ultra-light, academic */}
                    <span
                      className="absolute -right-2 bottom-6 hidden sm:block text-[52px] font-black leading-none tracking-[-0.04em] opacity-[0.07] dark:opacity-[0.09] select-none pointer-events-none"
                      aria-hidden="true"
                      style={{ color: t.color }}
                    >
                      {t.slug.slice(0, 3).toUpperCase()}
                    </span>
                  </div>

                  <CardContent className="p-5 space-y-4 flex-1 flex flex-col">
                    <div>
                      <h2 className="text-[15px] font-extrabold tracking-tight text-slate-900 dark:text-white group-hover:text-primary transition-colors leading-none">
                        {t.name}
                      </h2>
                      <p className="text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400 mt-2 line-clamp-2">
                        {t.description}
                      </p>
                    </div>

                    {p && sl ? (
                      <div className="space-y-3 pt-3 mt-auto border-t border-slate-100 dark:border-slate-800">
                        <div className="flex items-end justify-between">
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                              Current floor
                            </p>
                            <p className="text-[28px] font-black leading-none tracking-[-0.02em] text-slate-900 dark:text-white mt-1 tabular-nums">
                              {p.current_floor}
                              <span className="ml-2 text-[11px] font-semibold text-slate-400 align-middle">/ 1000</span>
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                              Stage {sl.stage} · Level {sl.level}
                            </p>
                            <p className="text-[13px] font-bold tabular-nums mt-1" style={{ color: t.color }}>
                              {(p.tower_xp ?? 0).toLocaleString()} XP
                            </p>
                          </div>
                        </div>
                        {/* Stage completion meter — thinner, more editorial */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] font-medium text-slate-400">
                            <span>Stage {sl.stage} progress</span>
                            <span className="tabular-nums">{stagePct}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-700"
                              style={{ width: `${stagePct}%`, backgroundColor: t.color }}
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-between">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold',
                              difficultyClasses(diff),
                            )}
                          >
                            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: t.color }} aria-hidden />
                            {difficultyLabel(diff)} · {floorXpFor(p.current_floor)} XP
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-900 dark:text-slate-200">
                            Enter <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between pt-3 mt-auto border-t border-slate-100 dark:border-slate-800">
                        <span className="text-xs font-medium text-slate-500">Not climbed yet — start at Floor 1</span>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-900 dark:text-slate-200">
                          Begin <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                        </span>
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
