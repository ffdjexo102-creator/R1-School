'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { UserAvatar } from '@/components/ui/UserAvatar';
import {
  getTowerFloorStats,
  getTowerLeaderboard,
  getTowers,
  type TowerFloorStat,
  type TowerInfo,
  type TowerLeaderboardRow,
} from '@/lib/supabase/tower';
import { difficultyClasses, difficultyLabel } from '@/lib/tower/display';

const MIGRATION_NOTICE =
  'Tower insight views are not available yet. Ask an administrator to apply migration 20260821000001_tower_insights_views.sql.';

function solveBarClass(pct: number): string {
  if (pct >= 70) return 'bg-emerald-500';
  if (pct >= 40) return 'bg-amber-500';
  return 'bg-rose-500';
}

/**
 * Teacher Tower Insights — turns raw tower data into decisions: which floors
 * are too hard (low solve rates), where learners burn hints and time, and who
 * is leading each faculty. Read-only; derived entirely from server views.
 */
export function TeacherTowerInsights() {
  const [towers, setTowers] = useState<TowerInfo[]>([]);
  const [selectedTower, setSelectedTower] = useState<string>('');
  const [floorStats, setFloorStats] = useState<TowerFloorStat[] | null>(null);
  const [leaderboard, setLeaderboard] = useState<TowerLeaderboardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statsError, setStatsError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const t = await getTowers();
        if (cancelled) return;
        setTowers(t);
        setSelectedTower((prev) => prev || t[0]?.id || '');
      } catch {
        if (!cancelled) setLoading(false);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedTower) return;
    let cancelled = false;
    (async () => {
      const [fs, lb] = await Promise.allSettled([
        getTowerFloorStats(),
        getTowerLeaderboard(selectedTower),
      ]);
      if (cancelled) return;
      if (fs.status === 'fulfilled') {
        setFloorStats(fs.value);
        setStatsError(false);
      } else {
        setFloorStats(null);
        setStatsError(true);
      }
      if (lb.status === 'fulfilled') setLeaderboard(lb.value);
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedTower]);

  const towerName = useMemo(
    () => towers.find((t) => t.id === selectedTower)?.name ?? '',
    [towers, selectedTower],
  );

  const floors = useMemo(() => {
    if (!floorStats) return [];
    return floorStats
      .filter((f) => f.tower_id === selectedTower)
      .sort((a, b) => a.floor - b.floor);
  }, [floorStats, selectedTower]);

  /** Weak areas: enough evidence (≥3 attempts) and a failing solve rate. */
  const weakFloors = useMemo(
    () =>
      floors
        .filter((f) => f.attempts >= 3 && f.solve_pct < 50)
        .sort((a, b) => a.solve_pct - b.solve_pct)
        .slice(0, 4),
    [floors],
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-400">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  if (towers.length === 0) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-slate-400">
          No Faculty Towers exist yet.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Tower Insights — {towerName}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Floor difficulty, weak areas and top climbers. Use it to plan revision, not to grade anyone.
          </p>
        </div>
        <div className="w-full sm:w-56">
          <Select value={selectedTower} onChange={(e) => setSelectedTower(e.target.value)} aria-label="Tower">
            {towers.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Floor difficulty */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base font-bold">Floor Difficulty</CardTitle>
            <CardDescription>Solve rate per floor across all attempts by all students.</CardDescription>
          </CardHeader>
          <CardContent>
            {statsError && (
              <p className="text-xs text-slate-400 flex items-center gap-1.5 py-3">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {MIGRATION_NOTICE}
              </p>
            )}
            {!statsError && floors.length === 0 && (
              <p className="text-sm text-slate-400 py-4 text-center">No attempts recorded yet.</p>
            )}
            {!statsError && floors.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse min-w-[520px]">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-[10px] uppercase tracking-wider text-slate-400">
                      <th className="px-3 py-2 font-semibold">Floor</th>
                      <th className="px-3 py-2 font-semibold">Difficulty</th>
                      <th className="px-3 py-2 font-semibold">Attempts</th>
                      <th className="px-3 py-2 font-semibold">Avg time</th>
                      <th className="px-3 py-2 font-semibold w-36">Solve rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {floors.map((f) => (
                      <tr key={f.floor}>
                        <td className="px-3 py-2.5 font-semibold text-slate-800 dark:text-slate-200 tabular-nums">{f.floor}</td>
                        <td className="px-3 py-2.5">
                          <span className={cn('rounded border px-1.5 py-0.5 text-[10px] font-semibold', difficultyClasses(f.difficulty))}>
                            {difficultyLabel(f.difficulty)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 tabular-nums text-slate-600 dark:text-slate-300">{f.attempts}</td>
                        <td className="px-3 py-2.5 tabular-nums text-slate-600 dark:text-slate-300">
                          {f.avg_time_ms ? `${Math.round(f.avg_time_ms / 1000)}s` : '—'}
                        </td>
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

        {/* Weak areas + top climbers */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold">Weak Areas</CardTitle>
              <CardDescription>Floors where most students fail (≥3 attempts, &lt;50% solve).</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {weakFloors.length === 0 ? (
                <p className="text-xs text-slate-400 py-2">
                  {statsError ? MIGRATION_NOTICE : 'No weak floors detected — or not enough attempts yet.'}
                </p>
              ) : (
                weakFloors.map((f) => (
                  <div key={f.floor} className="flex items-center gap-2.5 rounded-lg border border-rose-200/70 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20 px-3 py-2">
                    <Badge variant="destructive" className="text-[10px] shrink-0 tabular-nums">F{f.floor}</Badge>
                    <p className="text-xs text-slate-600 dark:text-slate-300 min-w-0 truncate">
                      {f.correct}/{f.attempts} solved · avg {f.avg_hints ?? 0} hints
                    </p>
                    <span className="ml-auto text-xs font-bold text-rose-500 tabular-nums shrink-0">{f.solve_pct}%</span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold">Top Climbers</CardTitle>
              <CardDescription>Highest XP in this tower.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {leaderboard.slice(0, 5).map((r) => (
                <div key={r.user_id} className="flex items-center gap-2.5">
                  <span className="w-5 text-center text-[11px] font-bold text-slate-400 tabular-nums">{r.tower_rank}</span>
                  <UserAvatar src={r.avatar_url} name={r.display_name} size="sm" className="h-7 w-7 rounded-full" />
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate min-w-0 flex-1">
                    {r.display_name}
                  </p>
                  <p className="text-[11px] text-slate-400 tabular-nums shrink-0">
                    F{r.highest_floor} · {(r.tower_xp ?? 0).toLocaleString()} XP
                  </p>
                </div>
              ))}
              {leaderboard.length === 0 && (
                <p className="text-xs text-slate-400 py-2">No climbers yet.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
