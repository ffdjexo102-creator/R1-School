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
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      {/* ── Faculty header — register entry, flat with hairline hierarchy ── */}
      <header>
        <div className="flex items-start gap-4">
          <span className="hidden sm:block">
            <FacultyCrest name={tower.icon} color={tower.color} size="lg" />
          </span>
          <span className="sm:hidden">
            <FacultyCrest name={tower.icon} color={tower.color} size="md" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="r1-kicker text-slate-400 dark:text-slate-500">Faculty tower · In development</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
              <h1 className="r1-display text-[30px] leading-none text-slate-900 dark:text-white">
                {tower.name}
              </h1>
            </div>
            <p className="mt-3 max-w-xl text-[13.5px] leading-relaxed text-slate-500 dark:text-slate-400">
              {tower.description}
            </p>
            {progress?.faculty_name && (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Sworn faculty · <span className="font-semibold" style={{ color: tower.color }}>{progress.faculty_name}</span>
              </p>
            )}
          </div>
        </div>
        <div className="mt-4 space-y-[3px]" aria-hidden="true">
          <div className="r1-rule" />
          <div className="r1-rule-sub" />
        </div>
        {/* Standing ledger — plain figures on hairlines */}
        <dl className="mt-4 grid grid-cols-3 gap-6 sm:max-w-xl">
          <div className="border-t-2 border-slate-900 pt-2.5 dark:border-slate-100">
            <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Highest floor</dt>
            <dd className="mt-1 font-display text-[26px] tabular-nums leading-none text-slate-900 dark:text-white">{highest}</dd>
          </div>
          <div className="border-t-2 pt-2.5" style={{ borderColor: tower.color }}>
            <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Position</dt>
            <dd className="mt-1 font-display text-[26px] tabular-nums leading-none" style={{ color: tower.color }}>
              {sl ? `S${sl.stage}·L${sl.level}` : '—'}
            </dd>
          </div>
          <div className="border-t border-slate-200 pt-2.5 dark:border-slate-800">
            <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Tower XP</dt>
            <dd className="mt-1 font-display text-[26px] tabular-nums leading-none text-slate-900 dark:text-white">
              {(progress?.tower_xp ?? 0).toLocaleString()}
            </dd>
          </div>
        </dl>
        <div className="mt-4 sm:max-w-xl">
          <div className="flex items-baseline justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>Stage {sl?.stage ?? 1} progress</span>
            <span className="tabular-nums">{stagePct}%</span>
          </div>
          <div className="r1-meter mt-1.5" role="progressbar" aria-valuenow={stagePct} aria-valuemin={0} aria-valuemax={100} aria-label={`Stage ${sl?.stage ?? 1} progress`}>
            <span style={{ width: `${stagePct}%`, backgroundColor: tower.color }} />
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
