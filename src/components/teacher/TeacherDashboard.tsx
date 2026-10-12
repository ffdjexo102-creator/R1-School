'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Loader2,
  CheckCircle2,
  MessageSquare,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { R1Masthead, R1Section, R1Meter, R1Note, R1Index, R1Empty, R1Loading, R1Error, R1StatLedger } from '@/components/r1/R1';
import { R1Field, R1NumberInput, R1Textarea } from '@/components/r1/R1Forms';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useAuth } from '@/context/AuthContext';
import { UserAvatar } from '@/components/ui/UserAvatar';
import R1ReviewQueue from '@/components/review/R1ReviewQueue';
import TeacherCommunity from '@/components/teacher/TeacherCommunity';
import { evaluationXp } from '@/lib/progression/xp';
import {
  getEvaluationQueue, getMyEvaluated, getTeacherProjectHistory, evaluateProject,
  getAllProfiles, type ProjectRow, type SocialProfile,
  type EvaluateResult,
} from '@/lib/supabase/social';

function formatRelative(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function TeacherDashboard() {
  const { user } = useAuth();
  const [tab, setTab] = useState('overview');

  const [queue, setQueue] = useState<ProjectRow[]>([]);
  const [evaluated, setEvaluated] = useState<ProjectRow[]>([]);
  const [history, setHistory] = useState<ProjectRow[]>([]);
  const [profiles, setProfiles] = useState<SocialProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);
  const [score, setScore] = useState('80');
  const [feedback, setFeedback] = useState('');
  const [evalBusy, setEvalBusy] = useState(false);
  const [levelUp, setLevelUp] = useState<EvaluateResult | null>(null);

  // The verdict (0–100) drives the XP deterministically via evaluation_xp —
  // the teacher records the note, the system computes the reward. XP is
  // never editable, so a teacher can never manually inflate a balance.
  const computedXp = evaluationXp(Number(score) || 0);

  const handleScoreChange = (value: string) => {
    setScore(value);
  };

  const load = useCallback(async () => {
    if (!user) return;
    setError('');
    try {
      const [q, ev, h, p] = await Promise.all([
        getEvaluationQueue(user.id),
        getMyEvaluated(user.id),
        getTeacherProjectHistory(user.id),
        getAllProfiles(),
      ]);
      setQueue(q);
      setEvaluated(ev);
      setHistory(h);
      setProfiles(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load the evaluation dashboard.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const profileOf = useCallback(
    (id: string) => profiles.find((p) => p.id === id),
    [profiles]
  );

  const students = useMemo(() => {
    const ids = new Set<string>();
    history.forEach((p) => ids.add(p.student_id));
    return Array.from(ids)
      .map((id) => ({
        profile: profileOf(id),
        projects: history.filter((p) => p.student_id === id),
      }))
      .filter((s) => s.profile)
      .sort((a, b) => (b.profile?.xp_total ?? 0) - (a.profile?.xp_total ?? 0));
  }, [history, profileOf]);

  const stats = useMemo(() => {
    const pending = queue.length;
    const evaluatedCount = evaluated.length;
    const totalXpAwarded = evaluated.reduce((s, p) => s + p.xp_awarded, 0);
    const activeStudents = students.length;
    return { pending, evaluatedCount, totalXpAwarded, activeStudents };
  }, [queue, evaluated, students]);

  const statusDistribution = useMemo(() => {
    const dist: Record<string, number> = {};
    history.forEach((p) => {
      dist[p.status] = (dist[p.status] ?? 0) + 1;
    });
    return dist;
  }, [history]);

  const doEvaluate = async (p: ProjectRow) => {
    setEvalBusy(true);
    setError('');
    setLevelUp(null);
    try {
      const sc = Math.max(0, Math.min(100, Number(score) || 0));
      const res = await evaluateProject(p.id, sc, feedback.trim(), 0);
      if (!res.success) throw new Error('Evaluation rejected — the project may already be evaluated.');
      setLevelUp(res);
      setEvaluatingId(null);
      setFeedback('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit the evaluation.');
    } finally {
      setEvalBusy(false);
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-24 text-center sm:px-6">
        <p className="r1-kicker text-slate-400">R1 University</p>
        <p className="r1-display mt-3 text-2xl text-slate-900 dark:text-white">Please sign in to view your teacher dashboard.</p>
        <Link href="/auth/login" className="mt-6 inline-flex"><Button>Sign in</Button></Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <R1Masthead
        kicker="R1 University · Faculty"
        title={user.displayName}
        lede="Student supervision and project evaluation."
        meta="Teacher account"
        action={<Link href="/profile"><Button variant="outline" size="sm" className="text-xs font-medium">View profile</Button></Link>}
      />

      {error && <R1Error message={error} onRetry={() => { setLoading(true); load(); }} />}

      {levelUp && (
        <div className="border-t border-slate-200 py-4 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Evaluation saved. Student now has {levelUp.new_xp} XP, level {levelUp.new_level}
            {levelUp.leveled_up ? ' — level up.' : ''}.
          </p>
        </div>
      )}

      {loading ? (
        <R1Loading label="Loading teacher dashboard" rows={4} />
      ) : (
        <Tabs value={tab} onValueChange={setTab} className="space-y-6">
          <TabsList className="flex-wrap h-auto w-full sm:w-auto">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="students">Students</TabsTrigger>
            <TabsTrigger value="community" className="gap-1.5">
              <MessageSquare className="h-3.5 w-3.5" /> Community
            </TabsTrigger>
          </TabsList>

          {/* ══════ OVERVIEW ══════ */}
          <TabsContent value="overview" className="space-y-10 mt-6">
            <R1Section label="Standing" hint={`${stats.pending} awaiting · ${stats.evaluatedCount} evaluated`}>
              <R1StatLedger
                stats={[
                  { v: String(stats.pending), l: 'Awaiting evaluation' },
                  { v: String(stats.evaluatedCount), l: 'Evaluated' },
                  { v: `+${stats.totalXpAwarded}`, l: 'XP awarded' },
                ]}
              />
              <R1Note className="mt-3">
                {stats.activeStudents} student{stats.activeStudents === 1 ? '' : 's'} with activity · live numbers from the database.
              </R1Note>
            </R1Section>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-10 lg:gap-12">
              {/* Evaluation Queue */}
              <R1Section
                label="Evaluation queue"
                hint={`${queue.length} submitted`}
                className="lg:col-span-2"
              >
                <p className="mt-2 text-xs leading-relaxed text-slate-500">
                  Submitted projects waiting for evaluation. You can claim and evaluate any of them.
                </p>
                  {queue.length === 0 ? (
                    <R1Empty
                      title="Queue is clear."
                      body="Projects submitted for review will appear here as soon as students submit them."
                    />
                  ) : (
                    <ol className="mt-1">
                    {queue.map((p, i) => {
                      const student = profileOf(p.student_id);
                      return (
                        <li key={p.id} className="border-t border-slate-200 py-4 last:border-b dark:border-slate-800">
                          <div className="flex items-start gap-4">
                            <R1Index n={i + 1} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[14px] font-semibold text-slate-900 dark:text-slate-100">{p.title}</p>
                              <p className="mt-0.5 truncate text-xs text-slate-500">
                                {student?.display_name || 'Student'}
                                {p.submitted_at && ` · submitted ${formatRelative(p.submitted_at)}`}
                                {' · '}{p.status.replace('_', ' ')}
                              </p>
                              {p.description && <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{p.description}</p>}
                            </div>
                            {evaluatingId !== p.id && (
                              <Button size="sm" className="shrink-0 text-xs font-semibold" onClick={() => setEvaluatingId(p.id)}>
                                Evaluate
                              </Button>
                            )}
                          </div>

                          {evaluatingId === p.id && (
                            <div className="mt-3 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Evaluation — {p.title}</p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <R1Field label="Score (0–100)" htmlFor={`eval-score-${p.id}`} hint="Your verdict — recorded as-is.">
                                  <R1NumberInput id={`eval-score-${p.id}`} min={0} max={100} value={score} onChange={(e) => handleScoreChange(e.target.value)} className="h-8 text-xs" />
                                </R1Field>
                                <R1Field label="XP awarded (deterministic)" hint="Computed from the score by the XP engine — not editable.">
                                  <p className="flex h-8 items-center text-[13px] font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                                    +{computedXp} XP
                                  </p>
                                </R1Field>
                              </div>
                              <R1Field label="Feedback" htmlFor={`eval-feedback-${p.id}`}>
                                <R1Textarea
                                  id={`eval-feedback-${p.id}`}
                                  rows={3}
                                  placeholder="Constructive feedback for the student…"
                                  value={feedback}
                                  onChange={(e) => setFeedback(e.target.value)}
                                  className="text-xs"
                                />
                              </R1Field>
                              <div className="flex gap-2">
                                <Button size="sm" className="gap-1.5 text-xs font-semibold" disabled={evalBusy} onClick={() => doEvaluate(p)}>
                                  {evalBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                                  Save evaluation
                                </Button>
                                <Button size="sm" variant="ghost" className="text-xs font-semibold" disabled={evalBusy} onClick={() => setEvaluatingId(null)}>Cancel</Button>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                    </ol>
                  )}
              </R1Section>

              {/* Your Impact */}
              <R1Section label="Your impact" hint="Live numbers">
                  <div className="border-t-2 border-slate-900 pt-5 dark:border-slate-100">
                    <p className="r1-display text-[22px] leading-tight tabular-nums text-slate-900 dark:text-white">
                      +{stats.totalXpAwarded} XP
                    </p>
                    <p className="mt-1 text-xs text-slate-500">awarded across {stats.evaluatedCount} evaluations</p>
                    <div className="mt-4 space-y-3">
                      <p className="r1-section-label text-slate-400 dark:text-slate-500">Project status distribution</p>
                      {Object.entries(statusDistribution).length === 0 ? (
                        <R1Empty title="No project activity yet." />
                      ) : (
                        Object.entries(statusDistribution).sort().map(([status, count]) => (
                          <R1Meter key={status} value={Math.min(100, (count / Math.max(1, history.length)) * 100)} label={status.replace('_', ' ')} detail={String(count)} />
                        ))
                      )}
                    </div>
                  </div>
              </R1Section>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-10 lg:gap-12">
              {/* Evaluated Projects */}
              <R1Section
                label="Evaluated projects"
                hint={`${evaluated.length} completed`}
                className="lg:col-span-2"
              >
                <p className="mt-2 text-xs leading-relaxed text-slate-500">Your evaluation history.</p>
                  {evaluated.length === 0 ? (
                    <R1Empty
                      title="No evaluations yet."
                      body="Completed evaluations will be listed here."
                    />
                  ) : (
                    <ol className="mt-1">
                      {evaluated.map((p, i) => {
                        const student = profileOf(p.student_id);
                        return (
                          <li key={p.id} className="border-t border-slate-200 py-3 last:border-b dark:border-slate-800">
                            <div className="flex items-baseline gap-4">
                              <R1Index n={i + 1} />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-[14px] font-semibold text-slate-900 dark:text-slate-100">{p.title}</p>
                                <p className="mt-0.5 truncate text-xs text-slate-500">
                                  {student?.display_name || 'Student'}{p.evaluated_at ? ` · ${formatRelative(p.evaluated_at)}` : ''}
                                </p>
                              </div>
                              <span className="shrink-0 text-right text-[11px] tabular-nums text-slate-500">
                                {p.evaluation_score}/100 · +{p.xp_awarded} XP
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  )}
              </R1Section>

              {/* R1 Diagnostic review queue */}
              <R1Section label="Review queue" hint="Diagnostics">
                <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                  <R1ReviewQueue />
                </div>
              </R1Section>
            </div>
          </TabsContent>

          {/* ══════ STUDENTS ══════ */}
          <TabsContent value="students" className="mt-6">
            <R1Section
              label="Students"
              hint={`${students.length} under supervision`}
            >
              <p className="mt-2 text-xs leading-relaxed text-slate-500">Students whose projects you manage.</p>
                  {students.length === 0 ? (
                    <R1Empty
                      title="No students yet."
                      body="Students appear here once you evaluate their projects."
                    />
                  ) : (
                    <ol className="mt-1">
                    {students.map(({ profile, projects: sProjects }) => {
                      const xp = profile!.xp_total;
                      const level = profile!.current_level;
                      const start = 100 * (level - 1) * (level - 1);
                      const end = 100 * level * level;
                      const pct = Math.min(100, Math.round(((xp - start) / Math.max(1, end - start)) * 100));
                      return (
                        <li key={profile!.id} className="border-t border-slate-200 py-4 last:border-b dark:border-slate-800">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                            <UserAvatar
                              src={profile!.avatar_url}
                              name={profile!.display_name}
                              size="sm"
                              fallbackClassName="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                              className="rounded-full border border-slate-200 dark:border-slate-700"
                            />
                            <div className="min-w-[120px] flex-1">
                              <p className="truncate text-[14px] font-semibold text-slate-900 dark:text-slate-100">{profile!.display_name}</p>
                              <p className="mt-0.5 text-xs text-slate-500">Level {level} · {xp.toLocaleString()} XP · {sProjects.length} project{sProjects.length !== 1 ? 's' : ''}</p>
                            </div>
                            <Link href={`/teacher/progression?userId=${profile!.id}`} className="ml-auto">
                              <Button variant="outline" size="sm" className="text-xs">
                                Progression
                              </Button>
                            </Link>
                          </div>
                          <div className="mt-3 max-w-md">
                            <R1Meter value={pct} label={`Level ${profile!.current_level} progress`} detail={`${pct}%`} />
                          </div>
                        </li>
                      );
                    })}
                    </ol>
                  )}
            </R1Section>
          </TabsContent>

          {/* ══════ COMMUNITY ══════ */}
          <TabsContent value="community" className="mt-6">
            <TeacherCommunity />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
