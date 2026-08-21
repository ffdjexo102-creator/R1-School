'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Users, ClipboardCheck, Trophy, Sparkles, Loader2, AlertCircle, RotateCw,
  FileText, CheckCircle2, GraduationCap, Clock, Star, PartyPopper,
  Building2, MessageSquare,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useAuth } from '@/context/AuthContext';
import { UserAvatar } from '@/components/ui/UserAvatar';
import R1ReviewQueue from '@/components/review/R1ReviewQueue';
import { TeacherTowerInsights } from '@/components/teacher/TeacherTowerInsights';
import TeacherCommunity from '@/components/teacher/TeacherCommunity';
import { evaluationXp } from '@/lib/progression/xp';
import {
  getEvaluationQueue, getMyEvaluated, getTeacherProjectHistory, evaluateProject,
  getAllProfiles, type ProjectRow, type ProjectStatus, type SocialProfile,
  type EvaluateResult,
} from '@/lib/supabase/social';

const STATUS_VARIANT: Record<ProjectStatus, 'secondary' | 'warning' | 'ai' | 'success' | 'destructive'> = {
  draft: 'secondary',
  submitted: 'warning',
  under_review: 'ai',
  published: 'success',
  rejected: 'destructive',
};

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
      <div className="p-8 text-center space-y-4">
        <p className="text-slate-500 dark:text-slate-400">Please sign in to view your teacher dashboard.</p>
        <Link href="/auth/login"><Button>Sign In</Button></Link>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-8">
      {/* 1. Teacher Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <UserAvatar
            src={user.avatarUrl}
            name={user.displayName}
            size="lg"
            className="border-2 border-slate-200 dark:border-slate-700 shadow-sm"
          />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{user.displayName}</h1>
              <Badge variant="warning" className="text-[10px] capitalize">Teacher Account</Badge>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Student supervision & project evaluation</p>
          </div>
        </div>
        <Link href="/profile"><Button variant="outline" className="text-xs font-semibold">View Profile</Button></Link>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 dark:border-red-500/20 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-400">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          <button onClick={() => { setLoading(true); load(); }} className="ml-auto inline-flex items-center gap-1 font-semibold hover:underline"><RotateCw className="h-3 w-3" /> Retry</button>
        </div>
      )}

      {levelUp && (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-200 dark:border-emerald-500/20 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <PartyPopper className="h-4 w-4 shrink-0" />
          Evaluation saved! Student now has {levelUp.new_xp} XP, level {levelUp.new_level}
          {levelUp.leveled_up ? ' — level up! 🎉' : ''}.
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" /> Loading your dashboard…
        </div>
      ) : (
        <Tabs value={tab} onValueChange={setTab} className="space-y-6">
          <TabsList className="flex-wrap h-auto w-full sm:w-auto">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="students">Students</TabsTrigger>
            <TabsTrigger value="community" className="gap-1.5">
              <MessageSquare className="h-3.5 w-3.5" /> Community
            </TabsTrigger>
            <TabsTrigger value="tower" className="gap-1.5"><Building2 className="h-3.5 w-3.5" /> Tower Insights</TabsTrigger>
          </TabsList>

          {/* ══════ OVERVIEW ══════ */}
          <TabsContent value="overview" className="space-y-8 mt-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Card className="p-5 space-y-1 dark:bg-slate-900 dark:border-slate-800">
                <ClipboardCheck className="h-5 w-5 text-amber-500" />
                <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2">{stats.pending}</p>
                <p className="text-xs text-slate-500 font-medium">Projects awaiting evaluation</p>
              </Card>
              <Card className="p-5 space-y-1 dark:bg-slate-900 dark:border-slate-800">
                <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2">{stats.evaluatedCount}</p>
                <p className="text-xs text-slate-500 font-medium">Projects evaluated</p>
              </Card>
              <Card className="p-5 space-y-1 dark:bg-slate-900 dark:border-slate-800">
                <Trophy className="h-5 w-5 text-amber-500" />
                <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2">+{stats.totalXpAwarded}</p>
                <p className="text-xs text-slate-500 font-medium">XP awarded to students</p>
              </Card>
              <Card className="p-5 space-y-1 dark:bg-slate-900 dark:border-slate-800">
                <Users className="h-5 w-5 text-primary" />
                <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2">{stats.activeStudents}</p>
                <p className="text-xs text-slate-500 font-medium">Students with activity</p>
              </Card>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Evaluation Queue */}
              <Card className="lg:col-span-2 dark:bg-slate-900 dark:border-slate-800">
                <CardHeader>
                  <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <ClipboardCheck className="h-5 w-5 text-primary" /> Project Evaluation Queue
                  </CardTitle>
                  <CardDescription className="dark:text-slate-400">
                    Submitted projects waiting for evaluation. You can claim and evaluate any of them.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {queue.length === 0 ? (
                    <div className="text-center py-10 space-y-3">
                      <CheckCircle2 className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
                      <p className="text-sm font-medium text-slate-600 dark:text-slate-300">Queue is clear</p>
                      <p className="text-xs text-slate-500 max-w-sm mx-auto">Projects submitted for review will appear here as soon as students submit them.</p>
                    </div>
                  ) : (
                    queue.map((p) => {
                      const student = profileOf(p.student_id);
                      return (
                        <div key={p.id} className="rounded-xl border border-slate-100 dark:border-slate-800 p-4 space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="font-semibold text-slate-900 dark:text-slate-100 text-sm truncate">{p.title}</p>
                                <Badge variant={STATUS_VARIANT[p.status]} className="text-[10px] capitalize">{p.status.replace('_', ' ')}</Badge>
                              </div>
                              {p.description && <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{p.description}</p>}
                              <div className="flex items-center gap-3 mt-2 text-[11px] text-slate-500">
                                <span className="flex items-center gap-1"><GraduationCap className="h-3 w-3" /> {student?.display_name || 'Student'}</span>
                                {p.submitted_at && <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> Submitted {formatRelative(p.submitted_at)}</span>}
                              </div>
                            </div>
                            {evaluatingId !== p.id && (
                              <Button size="sm" className="text-xs font-semibold shrink-0" onClick={() => setEvaluatingId(p.id)}>
                                <Star className="h-3.5 w-3.5" /> Evaluate
                              </Button>
                            )}
                          </div>

                          {evaluatingId === p.id && (
                            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 space-y-3">
                              <p className="text-xs font-bold text-slate-900 dark:text-slate-100">Evaluation — {p.title}</p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Score (0–100)</label>
                                  <Input type="number" min={0} max={100} value={score} onChange={(e) => handleScoreChange(e.target.value)} className="h-9 text-xs mt-1 bg-white dark:bg-slate-800" />
                                  <p className="text-[10px] text-slate-400 mt-1">Your verdict — recorded as-is.</p>
                                </div>
                                <div>
                                  <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">XP awarded (deterministic)</label>
                                  <div className="h-9 flex items-center px-3 mt-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100">
                                    +{computedXp} XP
                                  </div>
                                  <p className="text-[10px] text-slate-400 mt-1">Computed from the score by the XP engine — not editable.</p>
                                </div>
                              </div>
                              <div>
                                <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Feedback</label>
                                <textarea
                                  rows={3}
                                  placeholder="Constructive feedback for the student…"
                                  value={feedback}
                                  onChange={(e) => setFeedback(e.target.value)}
                                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs mt-1 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-primary"
                                />
                              </div>
                              <div className="flex gap-2">
                                <Button size="sm" className="text-xs font-semibold gap-1.5" disabled={evalBusy} onClick={() => doEvaluate(p)}>
                                  {evalBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                                  Save Evaluation
                                </Button>
                                <Button size="sm" variant="ghost" className="text-xs font-semibold" disabled={evalBusy} onClick={() => setEvaluatingId(null)}>Cancel</Button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>

              {/* Your Impact */}
              <Card className="dark:bg-slate-900 dark:border-slate-800">
                <CardHeader>
                  <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Trophy className="h-5 w-5 text-amber-500" /> Your Impact
                  </CardTitle>
                  <CardDescription className="dark:text-slate-400">Live numbers from the database.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Project status distribution (your projects)</p>
                    {Object.entries(statusDistribution).length === 0 ? (
                      <p className="text-xs text-slate-400 py-3">No project activity yet.</p>
                    ) : (
                      Object.entries(statusDistribution).sort().map(([status, count]) => (
                        <div key={status} className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-slate-600 dark:text-slate-300 capitalize">{status.replace('_', ' ')}</span>
                            <span className="font-semibold text-slate-900 dark:text-slate-100">{count}</span>
                          </div>
                          <Progress value={Math.min(100, (count / Math.max(1, history.length)) * 100)} className="h-1.5 bg-slate-100 dark:bg-slate-800" indicatorClassName={status === 'published' ? 'bg-emerald-500' : status === 'rejected' ? 'bg-red-500' : 'bg-primary'} />
                        </div>
                      ))
                    )}
                  </div>
                  <div className="rounded-xl bg-primary/5 dark:bg-primary/10 border border-primary/20 p-4 flex items-center gap-3">
                    <Sparkles className="h-6 w-6 text-primary shrink-0" />
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100">+{stats.totalXpAwarded} XP awarded</p>
                      <p className="text-[11px] text-slate-500">across {stats.evaluatedCount} evaluations</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Evaluated Projects */}
              <Card className="lg:col-span-2 dark:bg-slate-900 dark:border-slate-800">
                <CardHeader>
                  <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <FileText className="h-5 w-5 text-primary" /> Evaluated Projects
                  </CardTitle>
                  <CardDescription className="dark:text-slate-400">Your evaluation history.</CardDescription>
                </CardHeader>
                <CardContent>
                  {evaluated.length === 0 ? (
                    <div className="text-center py-10">
                      <FileText className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
                      <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mt-2">No evaluations yet</p>
                      <p className="text-xs text-slate-500 mt-1">Completed evaluations will be listed here.</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {evaluated.map((p) => {
                        const student = profileOf(p.student_id);
                        return (
                          <div key={p.id} className="flex items-center gap-3 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                            <div className="h-10 w-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                              <Star className="h-4 w-4" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{p.title}</p>
                              <p className="text-[11px] text-slate-500">
                                {student?.display_name || 'Student'} • {p.evaluated_at ? formatRelative(p.evaluated_at) : ''}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{p.evaluation_score}/100</p>
                              <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">+{p.xp_awarded} XP</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* R1 Diagnostic review queue */}
              <Card className="dark:bg-slate-900 dark:border-slate-800">
                <CardContent className="pt-5">
                  <R1ReviewQueue compact />
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ══════ STUDENTS ══════ */}
          <TabsContent value="students" className="mt-6">
            <div className="grid grid-cols-1 gap-6">
              <Card className="dark:bg-slate-900 dark:border-slate-800">
                <CardHeader>
                  <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Users className="h-5 w-5 text-primary" /> Students
                  </CardTitle>
                  <CardDescription className="dark:text-slate-400">Students whose projects you manage.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {students.length === 0 ? (
                    <div className="text-center py-10">
                      <Users className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
                      <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mt-2">No students yet</p>
                      <p className="text-xs text-slate-500 mt-1">Students appear here once you evaluate their projects.</p>
                    </div>
                  ) : (
                    students.map(({ profile, projects: sProjects }) => {
                      const xp = profile!.xp_total;
                      const level = profile!.current_level;
                      const start = 100 * (level - 1) * (level - 1);
                      const end = 100 * level * level;
                      const pct = Math.min(100, Math.round(((xp - start) / Math.max(1, end - start)) * 100));
                      return (
                        <div key={profile!.id} className="rounded-xl border border-slate-100 dark:border-slate-800 p-4 space-y-2">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                            <UserAvatar
                              src={profile!.avatar_url}
                              name={profile!.display_name}
                              size="sm"
                              fallbackClassName="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                              className="rounded-full border border-slate-200 dark:border-slate-700"
                            />
                            <div className="flex-1 min-w-[120px]">
                              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{profile!.display_name}</p>
                              <p className="text-[11px] text-slate-500">Level {level} • {xp.toLocaleString()} XP</p>
                            </div>
                            <div className="flex items-center gap-2 ml-auto">
                              <Badge variant="secondary" className="text-[10px]">{sProjects.length} project{sProjects.length !== 1 ? 's' : ''}</Badge>
                              <Link href={`/teacher/progression?userId=${profile!.id}`}>
                                <Button variant="outline" size="sm" className="text-[10px] font-semibold gap-1">
                                  Progression
                                </Button>
                              </Link>
                            </div>
                          </div>
                          <Progress value={pct} className="h-1.5 bg-slate-100 dark:bg-slate-800" />
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ══════ COMMUNITY ══════ */}
          <TabsContent value="community" className="mt-6">
            <TeacherCommunity />
          </TabsContent>

          {/* ══════ TOWER INSIGHTS ══════ */}
          <TabsContent value="tower" className="mt-6 space-y-6">
            <TeacherTowerInsights />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
