'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, AlertCircle, ArrowRight, TowerControl } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  getMyTowerProgress,
  getTowers,
  type MyTowerProgress,
  type TowerInfo,
} from '@/lib/supabase/tower';
import { towerStageLevel } from '@/lib/tower/xp';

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

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <TowerControl className="h-6 w-6 text-primary" />
            Infinite Tower
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
            Seven Faculty Towers. Infinite floors. Climb in order, earn floor XP, hold
            records, and fight for your Faculty in the Faculty War. Floors 1&ndash;4 are
            GUIDED; floors 1000+ are IMPOSSIBLE.
          </p>
        </div>
      </div>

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

      {!loading && !error && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {towers.map((t) => {
            const p = progressByTower.get(t.id);
            const sl = p ? towerStageLevel(p.tower_xp ?? 0) : null;
            return (
              <Link key={t.id} href={`/tower/${t.slug}`} className="group">
                <Card className="h-full transition-all hover:shadow-elevated hover:-translate-y-0.5 overflow-hidden">
                  <div className="h-1.5" style={{ backgroundColor: t.color }} />
                  <CardContent className="p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span
                        className="flex h-11 w-11 items-center justify-center rounded-xl text-white"
                        style={{ backgroundColor: t.color }}
                      >
                        <TowerControl className="h-5 w-5" />
                      </span>
                      <Badge variant="secondary" className="text-[10px]">
                        Floor {p?.highest_floor ?? 0} / ∞
                      </Badge>
                    </div>
                    <div>
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t.name}</h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                        {t.description}
                      </p>
                    </div>
                    {p ? (
                      <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                          Stage {sl?.stage ?? 1} · Level {sl?.level ?? 1}
                        </span>
                        <span className="text-xs font-semibold text-slate-400">
                          {p.tower_xp ?? 0} XP
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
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

      <p className="text-xs text-slate-400 dark:text-slate-500">
        Server-authoritative progression: XP, records, locks and the archive are computed
        and enforced by the database. Your first climb in a tower joins its Faculty.
      </p>
    </div>
  );
}