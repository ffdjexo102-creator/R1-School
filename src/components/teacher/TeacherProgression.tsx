'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { R1Masthead, R1Section, R1Meter, R1Note, R1Loading, R1Error, R1Empty } from '@/components/r1/R1';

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
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <R1Masthead
        kicker="R1 University · Faculty"
        title="Learner progression"
        lede="Evidence-based view of the learner's R1 journey — every decision is explainable."
        meta={snap?.learner.full_name ? snap.learner.full_name : userId ? 'Learner record' : undefined}
        action={
          <Link href="/teacher">
            <Button variant="outline" size="sm" className="text-xs font-medium">Back to teacher panel</Button>
          </Link>
        }
      />

      {error && <R1Error message={error} />}

      {!snap && !error && <R1Loading label="Loading progression" rows={4} />}

      {snap && (
        <>
          <R1Section label="Placement" hint={snap.domain?.name ?? 'R1 assessment'}>
            <div className="border-t-2 border-slate-900 pt-5 dark:border-slate-100">
              <div className="grid gap-10 sm:grid-cols-3 lg:gap-12">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Academic (placement)</p>
                  {snap.stages.academic ? (
                    <>
                      <p className="r1-display mt-1.5 text-[22px] leading-tight text-slate-900 dark:text-white">
                        Stage {snap.stages.academic.stage_number} · L{snap.stages.academic.level_number}
                      </p>
                      <div className="mt-3 max-w-xs">
                        <R1Meter value={snap.stages.academic.mastery_pct} label="Mastery" detail={`${snap.stages.academic.mastery_pct}%`} />
                      </div>
                    </>
                  ) : (
                    <p className="mt-1.5 text-[13px] text-slate-500">No placement yet.</p>
                  )}
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Declared stage (intent)</p>
                  <p className="r1-display mt-1.5 text-[22px] leading-tight text-slate-900 dark:text-white">
                    {snap.stages.declared_stage ? `Stage ${snap.stages.declared_stage}` : '—'}
                  </p>
                  <R1Note className="mt-2">Self-declared — shown for comparison only.</R1Note>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">XP (engagement only)</p>
                  <p className="r1-display mt-1.5 text-[22px] leading-tight tabular-nums text-slate-900 dark:text-white">
                    {snap.xp.xp_total.toLocaleString()}
                  </p>
                  <R1Note className="mt-2">XP Level {snap.xp.xp_level} — never drives academic advancement.</R1Note>
                </div>
              </div>
            </div>
          </R1Section>

          {snap.next_milestone && (
            <R1Section label="Next milestone">
              <div className="border-t border-slate-200 py-4 dark:border-slate-800">
                <p className="text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">{snap.next_milestone}</p>
              </div>
            </R1Section>
          )}

          <R1Section label="Progression decisions" hint={`${snap.decisions.length} recorded`}>
            {snap.decisions.length === 0 ? (
              <R1Empty title="No progression decisions yet." />
            ) : (
              <ol className="mt-1">
                {snap.decisions.map((d) => (
                  <li key={d.created_at + d.decision_type} className="border-t border-slate-200 py-3.5 last:border-b dark:border-slate-800">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="text-[14px] font-semibold capitalize text-slate-900 dark:text-slate-100">
                        {d.decision_type === 'none'
                          ? 'No advancement'
                          : d.decision_type === 'level_up'
                            ? `Level ${d.from_level} → ${d.to_level}`
                            : `Stage ${d.from_stage} → ${d.to_stage}`}
                      </span>
                      <span className="text-[11px] tabular-nums text-slate-400">
                        {new Date(d.created_at).toLocaleString()}
                      </span>
                    </div>
                    <ul className="mt-1.5 space-y-1">
                      {(d.reasons ?? []).map((r) => (
                        <li key={r} className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">• {r}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            )}
          </R1Section>

          <R1Section label="Timeline" hint={`${snap.timeline.length} events`}>
            {snap.timeline.length === 0 ? (
              <R1Empty title="No progression events yet." />
            ) : (
              <ol className="mt-1">
                {snap.timeline.map((e) => (
                  <li key={e.created_at + e.event_type} className="border-t border-slate-200 py-3 last:border-b dark:border-slate-800">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="text-[13px] font-medium capitalize text-slate-800 dark:text-slate-200">
                        {e.event_type.replace(/_/g, ' ')}
                      </span>
                      <span className="ml-auto text-[11px] tabular-nums text-slate-400">
                        {new Date(e.created_at).toLocaleString()}
                      </span>
                    </div>
                    {Object.keys(e.payload).length > 0 && (
                      <code className="mt-1 block break-all text-[11px] leading-relaxed text-slate-400" dir="ltr">
                        {JSON.stringify(e.payload)}
                      </code>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </R1Section>
        </>
      )}
    </div>
  );
}