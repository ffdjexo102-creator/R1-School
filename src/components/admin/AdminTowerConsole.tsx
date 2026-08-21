'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { TowerIcon } from '@/components/tower/TowerIcon';
import {
  getFacultyScores,
  getImpossibleArchive,
  getRecentTowerExercises,
  getTowerFloorStats,
  getTowers,
  type FacultyScore,
  type ImpossibleEntry,
  type RecentTowerExercise,
  type TowerFloorStat,
  type TowerInfo,
} from '@/lib/supabase/tower';
import { difficultyClasses, difficultyLabel } from '@/lib/tower/display';

const MIGRATION_NOTICE =
  'Staff insight views are not available yet. Ask an administrator to apply migration 20260821000001_tower_insights_views.sql to the database.';

function solveBarClass(pct: number): string {
  if (pct >= 70) return 'bg-emerald-500';
  if (pct >= 40) return 'bg-amber-500';
  return 'bg-rose-500';
}

/**
 * Admin Tower Console — read-only academic administration over the Infinite
 * Tower: faculty standings, per-floor difficulty statistics (solve rates) and
 * a browser for recently generated exercises. Writes stay server-side; this
 * console never mutates tower data.
 */
export function AdminTowerConsole() {
  const [towers, setTowers] = useState<TowerInfo[]>([]);
  const [scores, setScores] = useState<FacultyScore[]>([]);
  const [archive, setArchive] = useState<ImpossibleEntry[]>([]);
  const [floorStats, setFloorStats] = useState<TowerFloorStat[] | null>(null);
  const [exercises, setExercises] = useState<RecentTowerExercise[] | null>(null);
  const [selectedTower, setSelectedTower] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [t, s, a] = await Promise.all([getTowers(), getFacultyScores(), getImpossibleArchive()]);
        if (cancelled) return;
        setTowers(t);
        setScores(s);
        setArchive(a);
        setSelectedTower((prev) => prev || t[0]?.id || '');
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load the tower.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Insight views are additive — load them separately so the console still
  // works (with a notice) on databases that have not applied the migration.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [fs, ex] = await Promise.allSettled([getTowerFloorStats(), getRecentTowerExercises(50)]);
      if (cancelled) return;
      if (fs.status === 'fulfilled') setFloorStats(fs.value);
      if (ex.status === 'fulfilled') setExercises(ex.value);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const towerName = useMemo(
    () => towers.find((t) => t.id === selectedTower)?.name ?? 'All towers',
    [towers, selectedTower],
  );

  const floorsForTower = useMemo(() => {
    if (!floorStats) return [];
    return floorStats
      .filter((f) => f.tower_id === selectedTower)
      .sort((a, b) => a.floor - b.floor);
  }, [floorStats, selectedTower]);

  const difficultFloors = useMemo(
    () =>
      floorsForTower
        .filter((f) => f.attempts >= 5 && f.solve_pct < 50)
        .sort((a, b) => a.solve_pct - b.solve_pct)
        .slice(0, 3),
    [floorsForTower],
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-400">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <Card>
        <CardContent className="py-6 flex items-center gap-2 text-rose-500 text-sm">
          <AlertCircle className="h-4 w-4" /> {error}
        </CardContent>
      </Card>
    );
  }

  const solvedArchive = archive.filter((a) => a.solved).length;

  return (
    <div className="space-y-8">
      {/* ── Faculty standings ─────────────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-bold">Faculty Standings</CardTitle>
          <CardDescription>
            Faculty War scores across all seven towers — member XP plus records, impossible solves and takeovers.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {scores.length === 0 && (
            <p className="text-sm text-slate-400 py-4 text-center">No faculty activity recorded yet.</p>
          )}
          {scores.map((s) => (
            <div key={s.tower_id} className="flex items-center gap-3 rounded-lg border border-slate-100 dark:border-slate-800 px-3 py-2.5">
              <span className="w-6 text-center text-xs font-bold text-slate-400 tabular-nums">{s.faculty_rank}</span>
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border"
                style={{ backgroundColor: `${s.color}14`, borderColor: `${s.color}45`, color: s.color }}
              >
                <TowerIcon name={s.icon} className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{s.name}</p>
                <p className="text-[11px] text-slate-400 tabular-nums">
                  {(s.member_xp ?? 0).toLocaleString()} member XP · {s.records_held} records ·{' '}
                  {s.impossible_solved} impossible · {s.cross_faculty_records} takeovers
                </p>
              </div>
              <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums shrink-0">
                {s.faculty_score.toLocaleString()}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* ── Floor difficulty ──────────────────────────────────────────────── */}
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-lg font-bold">Floor Difficulty</CardTitle>
              <CardDescription>Solve rates per floor — low bars mark floors that need attention.</CardDescription>
            </div>
            <div className="w-full sm:w-56">
              <Select value={selectedTower} onChange={(e) => setSelectedTower(e.target.value)} aria-label="Tower">
                {towers.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </Select>
            </div>
          </div>
          {difficultFloors.length > 0 && (
            <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/30 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              <span className="font-bold">Difficult floors in {towerName}:</span>{' '}
              {difficultFloors.map((f) => `F${f.floor} (${f.solve_pct}%)`).join(' · ')}
            </div>
          )}
        </CardHeader>
        <CardContent>
          {!floorStats ? (
            <p className="text-xs text-slate-400 flex items-center gap-1.5 py-3">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {MIGRATION_NOTICE}
            </p>
          ) : floorsForTower.length === 0 ? (
            <p className="text-sm text-slate-400 py-4 text-center">
              No attempts recorded for {towerName} yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[560px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-[10px] uppercase tracking-wider text-slate-400">
                    <th className="px-3 py-2 font-semibold">Floor</th>
                    <th className="px-3 py-2 font-semibold">Difficulty</th>
                    <th className="px-3 py-2 font-semibold">Attempts</th>
                    <th className="px-3 py-2 font-semibold">Climbers</th>
                    <th className="px-3 py-2 font-semibold">Avg hints</th>
                    <th className="px-3 py-2 font-semibold w-40">Solve rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {floorsForTower.map((f) => (
                    <tr key={f.floor}>
                      <td className="px-3 py-2.5 font-semibold text-slate-800 dark:text-slate-200 tabular-nums">{f.floor}</td>
                      <td className="px-3 py-2.5">
                        <span className={cn('rounded border px-1.5 py-0.5 text-[10px] font-semibold', difficultyClasses(f.difficulty))}>
                          {difficultyLabel(f.difficulty)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 tabular-nums text-slate-600 dark:text-slate-300">{f.attempts}</td>
                      <td className="px-3 py-2.5 tabular-nums text-slate-600 dark:text-slate-300">{f.climbers}</td>
                      <td className="px-3 py-2.5 tabular-nums text-slate-600 dark:text-slate-300">{f.avg_hints ?? '—'}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={cn('h-full rounded-full', solveBarClass(f.solve_pct))}
                              style={{ width: `${f.solve_pct}%` }}
                            />
                          </div>
                          <span className="tabular-nums text-slate-500 w-9 text-right">{f.solve_pct}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Exercise browser + archive summary ────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-lg font-bold">Recent Exercises</CardTitle>
            <CardDescription>
              Latest generated challenges across all towers (answer keys are never exposed here).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {!exercises ? (
              <p className="text-xs text-slate-400 flex items-center gap-1.5 py-3">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {MIGRATION_NOTICE}
              </p>
            ) : exercises.length === 0 ? (
              <p className="text-sm text-slate-400 py-4 text-center">No exercises generated yet.</p>
            ) : (
              exercises.map((ex) => (
                <div key={ex.id} className="flex items-center gap-3 rounded-lg border border-slate-100 dark:border-slate-800 px-3 py-2.5">
                  <Badge variant="secondary" className="text-[10px] shrink-0 tabular-nums">
                    F{ex.floor}
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {ex.title_preview || '(untitled exercise)'}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {ex.tower_name} · {difficultyLabel(ex.difficulty)} · {new Date(ex.created_at).toLocaleDateString()} ·{' '}
                      {ex.attempt_count} attempt{ex.attempt_count === 1 ? '' : 's'}
                    </p>
                  </div>
                  <Badge
                    variant={ex.status === 'solved' ? 'success' : ex.status === 'failed' ? 'destructive' : 'secondary'}
                    className="text-[10px] capitalize shrink-0"
                  >
                    {ex.status}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-bold">Impossible Archive</CardTitle>
            <CardDescription>Floors 1000+ are archived permanently.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-xl font-black text-slate-900 dark:text-white tabular-nums">{archive.length}</p>
              <p className="text-[10px] uppercase tracking-wider text-slate-400">Challenges</p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-xl font-black text-emerald-500 tabular-nums">{solvedArchive}</p>
              <p className="text-[10px] uppercase tracking-wider text-slate-400">Solved</p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-xl font-black text-slate-900 dark:text-white tabular-nums">
                {archive.length ? Math.round((solvedArchive / archive.length) * 100) : 0}%
              </p>
              <p className="text-[10px] uppercase tracking-wider text-slate-400">Solve rate</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
