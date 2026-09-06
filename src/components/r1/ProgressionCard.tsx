'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Flag, LineChart, Map, ShieldCheck, Target, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface ProgressionSnapshot {
  ok: boolean;
  stages: {
    declared_stage: number | null;
    academic: { stage_number: number; level_number: number; mastery_pct: number } | null;
  } | null;
  xp: { xp_total: number; xp_level: number } | null;
  domain: { id: string; name: string; slug: string } | null;
  assessments: {
    statuses: {
      cycle_type: string;
      cycle_key: string;
      status: string;
      score: number | null;
      passed: boolean | null;
      completed_at: string | null;
    }[];
  } | null;
  next_milestone: string | null;
  timeline: { event_type: string; payload: Record<string, unknown>; created_at: string }[] | null;
}

/**
 * R1 Progression card — the unified view of the learner's journey:
 * academic stage/level (placement), self-declared stage (intent),
 * XP level (gamification, explicitly NOT academic), assessment cycles,
 * next milestone and recent progression timeline.
 */
export function ProgressionCard() {
  const [snap, setSnap] = useState<ProgressionSnapshot | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/r1/progression')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => {
        if (cancelled) return;
        if (data?.ok) setSnap(data);
        else setUnavailable(true);
      })
      .catch(() => {
        if (!cancelled) setUnavailable(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (unavailable) return null;
  if (!snap?.stages?.academic) {
    return (
      <Card className="dark:bg-slate-900 dark:border-slate-800">
        <CardHeader>
          <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-primary" /> R1 Progression
          </CardTitle>
          <CardDescription className="dark:text-slate-400">
            Complete your R1 diagnostic to unlock your progression dashboard.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/welcome">
            <Button className="text-xs font-semibold">
              Take the Diagnostic <span aria-hidden>→</span>
            </Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  const ac = snap.stages.academic;
  const declared = snap.stages.declared_stage;
  const xp = snap.xp;
  const cycles = snap.assessments?.statuses ?? [];
  const timeline = snap.timeline ?? [];

  const cycleLabel: Record<string, string> = { weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' };

  return (
    <Card className="dark:bg-slate-900 dark:border-slate-800">
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-primary" /> R1 Progression
            <span className="text-xs font-semibold text-slate-400 normal-case">
              {snap.domain?.name}
            </span>
          </CardTitle>
          <CardDescription className="dark:text-slate-400">
            One journey — academic stage/level, declared intent, XP, assessments and milestones.
          </CardDescription>
        </div>
        <Link href="/assessments">
          <Button variant="outline" size="sm" className="text-xs font-semibold">
            <LineChart className="h-3.5 w-3.5 mr-1.5" /> Assessments
          </Button>
        </Link>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Academic vs declared vs XP level — explicitly distinguished. */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">
              <Target className="h-3 w-3 inline mr-1" /> Academic
            </p>
            <p className="text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1 whitespace-nowrap">
              Stage {ac.stage_number} · L{ac.level_number}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Mastery {ac.mastery_pct}% — your learning path
            </p>
          </div>
          <div className="rounded-md border border-slate-200 dark:border-slate-700 p-3 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <Flag className="h-3 w-3 inline mr-1" /> Declared
            </p>
            <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1">
              {declared ? `Stage ${declared}` : '—'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Where you chose to start
            </p>
          </div>
          <div className="rounded-md border border-amber-300/40 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/30 p-3 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              <ShieldCheck className="h-3 w-3 inline mr-1" /> XP Level
            </p>
            <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1">
              {xp?.xp_level ?? 1}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {xp?.xp_total.toLocaleString()} XP — engagement only
            </p>
          </div>
        </div>

        {/* Assessment cycles */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {cycles.map((c) => (
            <div key={c.cycle_type} className="rounded-md border border-slate-200 dark:border-slate-700 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {cycleLabel[c.cycle_type] ?? c.cycle_type}
              </p>
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1">
                {c.status === 'completed' ? (
                  <>
                    {c.score}%{' '}
                    <span className={c.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                      {c.passed ? 'passed' : 'failed'}
                    </span>
                  </>
                ) : c.status === 'open' ? (
                  <span className="text-amber-600 dark:text-amber-400">in progress</span>
                ) : (
                  <span className="text-slate-400">not taken</span>
                )}
              </p>
              <p className="text-[10px] text-slate-400 mt-0.5">
                {c.cycle_key || 'this period'}
              </p>
            </div>
          ))}
        </div>

        {/* Next milestone */}
        {snap.next_milestone && (
          <div className="flex items-start gap-2.5 rounded-md bg-slate-50 dark:bg-slate-800/60 p-3">
            <Map className="h-4 w-4 text-primary mt-0.5 shrink-0" />
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <span className="font-semibold text-slate-900 dark:text-slate-100">Next milestone:</span>{' '}
              {snap.next_milestone}
            </p>
          </div>
        )}

        {/* Timeline preview */}
        {timeline.length > 0 && (
          <div className="space-y-1.5">
            {timeline.slice(0, 4).map((e) => (
              <div key={e.created_at + e.event_type} className="flex items-center gap-2 text-xs">
                <span className="h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                <span className="capitalize text-slate-500 dark:text-slate-400">
                  {e.event_type.replace(/_/g, ' ')}
                </span>
                <span className="text-slate-300 dark:text-slate-600 ml-auto">
                  {new Date(e.created_at).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}