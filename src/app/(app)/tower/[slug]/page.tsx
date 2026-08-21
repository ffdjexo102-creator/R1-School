'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { notFound } from 'next/navigation';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { getMyTowerProgress, getTowers, type MyTowerProgress, type TowerInfo } from '@/lib/supabase/tower';
import { stageCompletionXp, towerStageLevel } from '@/lib/tower/xp';
import { TowerIcon } from '@/components/tower/TowerIcon';
import { FloorTrack } from '@/components/tower/FloorTrack';
import { ExercisePanel } from '@/components/tower/ExercisePanel';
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

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* ── Faculty crest header ─────────────────────────────────────────── */}
      <header className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="h-1" style={{ backgroundColor: tower.color }} />
        <div className="p-5 sm:p-6 flex flex-col gap-5 lg:flex-row lg:items-center">
          <div className="flex items-start gap-4 min-w-0 flex-1">
            <span
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border"
              style={{ backgroundColor: `${tower.color}14`, borderColor: `${tower.color}45`, color: tower.color }}
            >
              <TowerIcon name={tower.icon} className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400 dark:text-slate-500">
                Faculty Tower
              </p>
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-0.5">
                {tower.name}
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 leading-relaxed max-w-xl">
                {tower.description}
              </p>
              {progress?.faculty_name && (
                <p className="mt-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Sworn faculty:{' '}
                  <span style={{ color: tower.color }}>{progress.faculty_name}</span>
                </p>
              )}
            </div>
          </div>

          {/* Standing ledger */}
          <div className="grid grid-cols-3 gap-3 lg:w-[340px] shrink-0">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2.5 text-center">
              <p className="text-xl font-black text-slate-900 dark:text-white tabular-nums">{highest}</p>
              <p className="text-[9px] uppercase tracking-wider text-slate-400 font-semibold">Highest floor</p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2.5 text-center">
              <p className="text-xl font-black text-slate-900 dark:text-white tabular-nums">
                {sl ? `${sl.stage}·${sl.level}` : '—'}
              </p>
              <p className="text-[9px] uppercase tracking-wider text-slate-400 font-semibold">Stage · Level</p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2.5 text-center">
              <p className="text-xl font-black text-slate-900 dark:text-white tabular-nums">
                {(progress?.tower_xp ?? 0).toLocaleString()}
              </p>
              <p className="text-[9px] uppercase tracking-wider text-slate-400 font-semibold">Tower XP</p>
            </div>
            {/* Stage completion meter */}
            <div className="col-span-3">
              <div className="flex items-center justify-between text-[10px] font-medium text-slate-400 mb-1">
                <span>Stage {sl?.stage ?? 1} progress</span>
                <span>{stagePct}%</span>
              </div>
              <div className="h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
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
