'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { notFound } from 'next/navigation';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { getMyTowerProgress, getTowers, type MyTowerProgress, type TowerInfo } from '@/lib/supabase/tower';
import { stageCompletionXp, towerStageLevel } from '@/lib/tower/xp';
import { FacultyCrest } from '@/components/tower/FacultyCrest';
import { FloorTrack } from '@/components/tower/FloorTrack';
import { ExercisePanel } from '@/components/tower/ExercisePanel';
import { towerAssetForSlug } from '@/lib/tower/assets';
import {
  FacultyWarPanel,
  ImpossibleArchivePanel,
  LeaderboardPanel,
  RecordsPanel,
} from '@/components/tower/TowerPanels';

function errText(reason: unknown): string {
  if (reason instanceof Error) return reason.message;
  return 'Failed to load the tower.';
}

export default function TowerDetailPage({ params }: { params: { slug: string } }) {
  const slug = params.slug;
  const [tower, setTower] = useState<TowerInfo | null>(null);
  const [progress, setProgress] = useState<MyTowerProgress | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState('exercises');

  const load = useCallback(async () => {
    try {
      const [towers, prog] = await Promise.all([getTowers(), getMyTowerProgress()]);
      const found = towers.find((t) => t.slug === slug);
      if (!found) {
        setTower(null);
        return;
      }
      setTower(found);
      setProgress(prog.find((p) => p.tower_id === found.id) ?? null);
    } catch (err) {
      setError(errText(err));
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [towers, prog] = await Promise.all([getTowers(), getMyTowerProgress()]);
        if (cancelled) return;
        const found = towers.find((t) => t.slug === slug);
        if (!found) {
          setTower(null);
          return;
        }
        setTower(found);
        setProgress(prog.find((p) => p.tower_id === found.id) ?? null);
      } catch (err) {
        if (!cancelled) setError(errText(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (!tower) return notFound();

  const sl = progress ? towerStageLevel(progress.tower_xp ?? 0) : null;
  const highest = progress?.highest_floor ?? 0;
  const stagePct = sl
    ? Math.min(
        100,
        Math.round(
          (((progress?.tower_xp ?? 0) - stageCompletionXp(sl.stage - 1)) /
            Math.max(1, stageCompletionXp(sl.stage) - stageCompletionXp(sl.stage - 1))) *
            100,
        ),
      )
    : 0;

  const towerAsset = towerAssetForSlug(tower.slug);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* ── Faculty header — editorial, with asset as restrained identity ── */}
      <header className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
          {towerAsset ? (
            <img
              src={towerAsset}
              alt=""
              loading="lazy"
              decoding="async"
              className="absolute right-0 top-0 h-full w-[340px] object-cover object-top opacity-[0.07] dark:opacity-[0.09] hidden lg:block"
            />
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-r from-white via-white/80 to-transparent dark:from-slate-900 dark:via-slate-900/80 lg:from-white lg:via-white/90" />
        </div>
        <div className="h-[3px] relative" style={{ backgroundColor: tower.color }} />
        <div className="relative p-5 sm:p-7 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4 min-w-0 flex-1">
            <span className="rounded-xl bg-white dark:bg-slate-900 shadow-sm ring-1 ring-black/5 p-1 hidden sm:block">
              <FacultyCrest name={tower.icon} color={tower.color} size="lg" className="mt-0" />
            </span>
            <span className="sm:hidden rounded-lg bg-white dark:bg-slate-900 shadow-sm ring-1 ring-black/5 p-1">
              <FacultyCrest name={tower.icon} color={tower.color} size="md" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400 dark:text-slate-500 flex items-center gap-2">
                <span className="h-px w-6 bg-slate-300 dark:bg-slate-600 hidden sm:inline-block" aria-hidden />
                Faculty Tower
              </p>
              <div className="flex items-center gap-2 mt-1">
                <h1 className="text-[26px] sm:text-[28px] font-black tracking-[-0.02em] text-slate-900 dark:text-white leading-none">
                  {tower.name}
                </h1>
                <span
                  className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-700 ring-1 ring-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:ring-amber-800"
                  title="Curriculum is currently under development."
                >
                  Beta
                </span>
              </div>
              <p className="text-[13px] leading-relaxed text-slate-500 dark:text-slate-400 mt-2 max-w-xl">
                {tower.description}
              </p>
              {progress?.faculty_name && (
                <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1 text-[11px] font-semibold">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tower.color }} aria-hidden />
                  <span className="text-slate-500 dark:text-slate-400">Sworn faculty</span>
                  <span style={{ color: tower.color }}>{progress.faculty_name}</span>
                </p>
              )}
            </div>
          </div>

          {/* Standing ledger — more hierarchical */}
          <div className="grid grid-cols-3 gap-3 lg:w-[380px] shrink-0 relative">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 px-3 py-3 text-center">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Highest</p>
              <p className="text-[22px] font-black tracking-[-0.02em] text-slate-900 dark:text-white tabular-nums leading-none mt-1">
                {highest}
              </p>
              <p className="text-[10px] font-medium text-slate-400 mt-0.5">Floor</p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-3 text-center shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Position</p>
              <p className="text-[18px] font-black tracking-[-0.02em] tabular-nums leading-none mt-1" style={{ color: tower.color }}>
                {sl ? `S${sl.stage}·L${sl.level}` : '—'}
              </p>
              <p className="text-[10px] font-medium text-slate-400 mt-0.5">Stage · Level</p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 px-3 py-3 text-center">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">XP</p>
              <p className="text-[15px] font-black tracking-tight text-slate-900 dark:text-white tabular-nums leading-none mt-1.5">
                {(progress?.tower_xp ?? 0).toLocaleString()}
              </p>
              <p className="text-[10px] font-medium text-slate-400 mt-0.5">Tower</p>
            </div>
            {/* Stage completion meter */}
            <div className="col-span-3 rounded-lg border border-slate-200/60 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 mb-1.5">
                <span>Stage {sl?.stage ?? 1} progress</span>
                <span className="tabular-nums normal-case font-semibold" style={{ color: tower.color }}>
                  {stagePct}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{ width: `${stagePct}%`, backgroundColor: tower.color }}
                />
              </div>
            </div>
          </div>
        </div>
      </header>

      {error && (
        <div className="flex items-center gap-2 text-rose-500 text-sm">
          <AlertCircle className="h-4 w-4" />
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,380px)_minmax(0,1fr)] gap-6 items-start">
        {/* The tower itself */}
        <FloorTrack progress={progress} color={tower.color} />

        {/* Challenge + records */}
        <div className="space-y-6 min-w-0">
          <Tabs value={tab} onValueChange={setTab}>
            {/* Single swipeable row on phones; wraps naturally ≥sm. */}
            <div className="-mx-1 overflow-x-auto px-1 pb-1 sm:overflow-x-visible">
              <TabsList className="flex-nowrap sm:flex-wrap w-max sm:w-auto">
                <TabsTrigger value="exercises">Challenge</TabsTrigger>
                <TabsTrigger value="leaderboard">Leaderboard</TabsTrigger>
                <TabsTrigger value="records">Records</TabsTrigger>
                <TabsTrigger value="faculty-war">Faculty War</TabsTrigger>
                <TabsTrigger value="archive">R1 IMPOSSIBLE</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="exercises" className="mt-4">
              <ExercisePanel
                towerId={tower.id}
                towerName={tower.name}
                progress={progress}
                onProgressChange={() => load()}
              />
            </TabsContent>

            <TabsContent value="leaderboard" className="mt-4">
              <LeaderboardPanel towerId={tower.id} />
            </TabsContent>

            <TabsContent value="records" className="mt-4">
              <RecordsPanel towerId={tower.id} />
            </TabsContent>

            <TabsContent value="faculty-war" className="mt-4">
              <FacultyWarPanel />
            </TabsContent>

            <TabsContent value="archive" className="mt-4">
              <ImpossibleArchivePanel />
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}
