'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, Flag, Loader2, Map, ShieldCheck, Target, TrendingUp } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface Snapshot {
  ok: boolean;
  learner: { id: string; full_name: string | null };
  stages: {
    declared_stage: number | null;
    academic: { stage_number: number; level_number: number; mastery_pct: number } | null;
  };
  xp: { xp_total: number; xp_level: number };
  domain: { id: string; name: string; slug: string } | null;
  next_milestone: string;
  next_decision: string | null;
  decisions: { decision_type: string; from_stage: number | null; from_level: number | null; to_stage: number | null; to_level: number | null; reasons: string[]; created_at: string }[];
  timeline: { event_type: string; payload: Record<string, unknown>; created_at: string }[];
}

export default function TeacherProgression() {
  const params = useSearchParams();
  const userId = params.get('userId') ?? '';
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setError('');
    fetch(`/api/r1/progression?userId=${encodeURIComponent(userId)}`)
      .then((res) => res.json().then((body) => ({ res, body })))
      .then(({ res, body }) => {
        if (cancelled) return;
        if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
        if (!body.ok) throw new Error('Progression data unavailable');
        setSnap(body);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load progression.');
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return (
    <div className="max-w-4xl mx-auto py-8 space-y-6">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <Link
          href="/teacher"
          aria-label="Back to teacher panel"
          className="h-10 w-10 shrink-0 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:text-slate-300 dark:hover:bg-slate-800 transition-colors"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-2">
            <TrendingUp className="h-6 w-6 text-primary shrink-0" /> Learner Progression
            {snap?.learner.full_name && (
              <Badge variant="secondary" className="text-[10px] break-all whitespace-normal max-w-full">{snap.learner.full_name}</Badge>
            )}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Evidence-based view of the learner&apos;s R1 journey — every decision is explainable.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-500/10 dark:border-rose-500/30 p-3 text-sm text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}

      {!snap && !error && (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" /> Loading progression…
        </div>
      )}

      {snap && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="dark:bg-slate-900 dark:border-slate-800">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Target className="h-3.5 w-3.5" /> Academic (placement)
                </CardTitle>
              </CardHeader>
              <CardContent>
                {snap.stages.academic ? (
                  <>
                    <p className="text-3xl font-extrabold text-primary">
                      Stage {snap.stages.academic.stage_number} · L{snap.stages.academic.level_number}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Mastery {snap.stages.academic.mastery_pct}% — {snap.domain?.name ?? ''}
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-slate-400">No placement yet.</p>
                )}
              </CardContent>
            </Card>
            <Card className="dark:bg-slate-900 dark:border-slate-800">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Flag className="h-3.5 w-3.5" /> Declared stage (intent)
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-extrabold text-slate-900 dark:text-slate-100">
                  {snap.stages.declared_stage ? `Stage ${snap.stages.declared_stage}` : '—'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Self-declared — shown for comparison only.
                </p>
              </CardContent>
            </Card>
            <Card className="dark:bg-slate-900 dark:border-slate-800">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5" /> XP (engagement only)
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-extrabold text-slate-900 dark:text-slate-100">
                  {snap.xp.xp_total.toLocaleString()}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  XP Level {snap.xp.xp_level} — never drives academic advancement.
                </p>
              </CardContent>
            </Card>
          </div>

          {snap.next_milestone && (
            <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4">
              <Map className="h-4 w-4 text-primary mt-0.5 shrink-0" />
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Next milestone</p>
                <p className="text-sm text-slate-700 dark:text-slate-200 mt-0.5">{snap.next_milestone}</p>
              </div>
            </div>
          )}

          <Card className="dark:bg-slate-900 dark:border-slate-800">
            <CardHeader>
              <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-primary" /> Progression decisions
              </CardTitle>
            </CardHeader>
            <CardContent>
              {snap.decisions.length === 0 ? (
                <p className="text-xs text-slate-400">No progression decisions yet.</p>
              ) : (
                <div className="space-y-3">
                  {snap.decisions.map((d) => (
                    <div key={d.created_at + d.decision_type} className="rounded-xl border border-slate-100 dark:border-slate-800 p-4">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge
                          variant={d.decision_type === 'none' ? 'secondary' : 'success'}
                          className="text-[10px] capitalize"
                        >
                          {d.decision_type === 'none'
                            ? 'No advancement'
                            : d.decision_type === 'level_up'
                              ? `Level ${d.from_level} → ${d.to_level}`
                              : `Stage ${d.from_stage} → ${d.to_stage}`}
                        </Badge>
                        <span className="text-[10px] text-slate-400">
                          {new Date(d.created_at).toLocaleString()}
                        </span>
                      </div>
                      <ul className="mt-2 space-y-1">
                        {(d.reasons ?? []).map((r) => (
                          <li key={r} className="text-xs text-slate-500 dark:text-slate-400">• {r}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="dark:bg-slate-900 dark:border-slate-800">
            <CardHeader>
              <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-primary" /> Timeline
              </CardTitle>
            </CardHeader>
            <CardContent>
              {snap.timeline.length === 0 ? (
                <p className="text-xs text-slate-400">No progression events yet.</p>
              ) : (
                <div className="space-y-2">
                  {snap.timeline.map((e) => (
                    <div key={e.created_at + e.event_type} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                      <span className="h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                      <span className="capitalize text-slate-700 dark:text-slate-200">
                        {e.event_type.replace(/_/g, ' ')}
                      </span>
                      {Object.keys(e.payload).length > 0 && (
                        <code className="min-w-0 flex-1 basis-48 break-all whitespace-pre-wrap text-[10px] text-slate-400">
                          {JSON.stringify(e.payload)}
                        </code>
                      )}
                      <span className="text-[10px] text-slate-400 ml-auto shrink-0">
                        {new Date(e.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}