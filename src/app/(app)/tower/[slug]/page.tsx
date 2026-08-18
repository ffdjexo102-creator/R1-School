'use client';

import React, { useEffect, useState } from 'react';
import { notFound } from 'next/navigation';
import { AlertCircle, Loader2, TowerControl } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { getMyTowerProgress, getTowers, type MyTowerProgress, type TowerInfo } from '@/lib/supabase/tower';
import { towerStageLevel } from '@/lib/tower/xp';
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

  const load = async () => {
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
  };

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

  return (
    <div className="space-y-6">
      {/* Tower header */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
        <div className="h-1.5" style={{ backgroundColor: tower.color }} />
        <div className="p-6 flex flex-wrap items-center gap-4">
          <span
            className="flex h-14 w-14 items-center justify-center rounded-2xl text-white"
            style={{ backgroundColor: tower.color }}
          >
            <TowerControl className="h-6 w-6" />
          </span>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {tower.name}
              </h1>
              <Badge variant="secondary" className="text-[10px]">
                Faculty Tower
              </Badge>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
              {tower.description}
            </p>
          </div>
          {progress && (
            <div className="flex gap-2 text-center">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-4 py-2">
                <p className="text-lg font-black text-slate-900 dark:text-white">{highest}</p>
                <p className="text-[10px] uppercase tracking-wider text-slate-400">Highest floor</p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-4 py-2">
                <p className="text-lg font-black text-slate-900 dark:text-white">
                  Stage {sl?.stage ?? 1} · L{sl?.level ?? 1}
                </p>
                <p className="text-[10px] uppercase tracking-wider text-slate-400">{progress.tower_xp} XP</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 text-rose-500 text-sm">
          <AlertCircle className="h-4 w-4" />
          {error}
        </div>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="exercises">Exercises</TabsTrigger>
          <TabsTrigger value="leaderboard">Leaderboard</TabsTrigger>
          <TabsTrigger value="records">Records</TabsTrigger>
          <TabsTrigger value="faculty-war">Faculty War</TabsTrigger>
          <TabsTrigger value="archive">R1 IMPOSSIBLE</TabsTrigger>
        </TabsList>

        <TabsContent value="exercises">
          <ExercisePanel
            towerId={tower.id}
            towerName={tower.name}
            progress={progress}
            onProgressChange={() => load()}
          />
        </TabsContent>

        <TabsContent value="leaderboard">
          <LeaderboardPanel towerId={tower.id} />
        </TabsContent>

        <TabsContent value="records">
          <RecordsPanel towerId={tower.id} />
        </TabsContent>

        <TabsContent value="faculty-war">
          <FacultyWarPanel />
        </TabsContent>

        <TabsContent value="archive">
          <ImpossibleArchivePanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}