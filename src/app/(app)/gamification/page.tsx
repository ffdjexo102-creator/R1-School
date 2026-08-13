'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Trophy, Medal, Crown, Sparkles, Loader2, AlertCircle, RotateCw,
  TrendingUp, FolderOpen, GraduationCap, CheckCircle2, Star,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import { useChat } from '@/context/ChatContext';
import {
  getGlobalLeaderboard, getMyProjects, getTeacherProjects, getProfileById,
  getMyXpActivity, evaluateProject, subscribeToProjects,
  type LeaderboardEntry, type ProjectRow, type TeacherProjectRow,
  type XpActivity, type SocialProfile, type ProjectStatus,
} from '@/lib/supabase/social';

const STATUS_VARIANT: Record<ProjectStatus, 'secondary' | 'warning' | 'ai' | 'success' | 'destructive'> = {
  draft: 'secondary',
  submitted: 'warning',
  under_review: 'ai',
  published: 'success',
  rejected: 'destructive',
};

const STATUS_LABEL: Record<ProjectStatus, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  under_review: 'Under Review',
  published: 'Published',
  rejected: 'Rejected',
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

function initialsOf(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((s) => s[0]).join('').toUpperCase() || '?';
}

function errText(reason: unknown): string {
  if (reason instanceof Error) return reason.message;
  if (reason && typeof reason === 'object') {
    const r = reason as Record<string, unknown>;
    const nested = r.error && typeof r.error === 'object'
      ? (r.error as Record<string, unknown>)
      : null;
    const parts: string[] = [];
    const msg = r.message ?? nested?.message;
    if (typeof msg === 'string' && msg) parts.push(msg);
    if (typeof r.details === 'string' && r.details) parts.push(r.details);
    if (typeof nested?.details === 'string' && nested.details) parts.push(nested.details);
    if (typeof r.hint === 'string' && r.hint) parts.push(r.hint);
    if (typeof r.code === 'string' && r.code) parts.push(`(code ${r.code})`);
    if (parts.length > 0) return parts.join(' — ');
    try {
      return JSON.stringify(reason);
    } catch {
      /* fall through */
    }
  }
  return String(reason ?? 'unknown error');
}

const PROJECTS_LABEL = 'Projects';
const LEADERBOARD_LABEL = 'Leaderboard';
const PROFILE_LABEL = 'Profile';
const XP_ACTIVITY_LABEL = 'XP activity';

export default function GamificationPage() {
  const { user } = useAuth();
  const { byRealtime } = useChat();

  const [activeTab, setActiveTab] = useState('overview');
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [projects, setProjects] = useState<TeacherProjectRow[]>([]);
  const [xpActivity, setXpActivity] = useState<XpActivity[]>([]);
  const [dbProfile, setDbProfile] = useState<SocialProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [gradeDrafts, setGradeDrafts] = useState<Record<string, string | undefined>>({});
  const [gradingBusy, setGradingBusy] = useState<string | null>(null);
  const [gradeNotice, setGradeNotice] = useState('');

  const loadingRef = useRef(false);

  const isTeacher = user?.role === 'teacher' || user?.role === 'admin';
  const realMode = byRealtime && !!user;

  const load = useCallback(async () => {
    if (!user || loadingRef.current) return;
    loadingRef.current = true;
    setError('');
    try {
      // allSettled: one failing source (e.g. a pending DB grant) must not
      // blank the whole page — each section keeps working with what it got.
      const [proj, lb, prof, xp] = await Promise.allSettled([
        isTeacher ? getTeacherProjects() : getMyProjects(user.id),
        getGlobalLeaderboard(),
        getProfileById(user.id),
        getMyXpActivity(user.id, 8),
      ]);
      const failures: string[] = [];
      const labels = [PROJECTS_LABEL, LEADERBOARD_LABEL, PROFILE_LABEL, XP_ACTIVITY_LABEL];
      [proj, lb, prof, xp].forEach((r, i) => {
        if (r.status === 'fulfilled') return;
        const reason = (r as PromiseRejectedResult).reason;
        failures.push(`${labels[i]}: ${errText(reason)}`);
        console.error(`[gamification] ${labels[i]} failed`, reason);
      });
      if (proj.status === 'fulfilled') setProjects(proj.value as TeacherProjectRow[]);
      if (lb.status === 'fulfilled') setLeaderboard(lb.value);
      if (prof.status === 'fulfilled') setDbProfile(prof.value);
      if (xp.status === 'fulfilled') setXpActivity(xp.value);
      if (failures.length > 0) setError(failures.join(' · '));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err ?? 'Failed to load gamification data.'));
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [user, isTeacher]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  // Live project events (submission/evaluation) refresh the whole board.
  useEffect(() => {
    if (!realMode) return;
    const channel = subscribeToProjects(() => load(), () => { /* supabase off */ });
    return () => {
      channel.unsubscribe();
    };
  }, [realMode, load]);

  // Soft refresh: window focus + every 30s so XP/rank changes show up.
  useEffect(() => {
    if (!user) return;
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    const interval = window.setInterval(load, 30000);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(interval);
    };
  }, [user, load]);

  // ── Real XP / level (DB profile is the source of truth) ───────────────────
  const levelStats = useMemo(() => {
    const xp = dbProfile?.xp_total ?? user?.xp ?? 0;
    const level = dbProfile?.current_level ?? user?.level ?? 1;
    const start = 100 * (level - 1) * (level - 1);
    const end = 100 * level * level;
    const into = Math.max(0, xp - start);
    const span = Math.max(1, end - start);
    return { xp, level, into, needed: Math.max(0, end - xp), pct: Math.min(100, Math.round((into / span) * 100)) };
  }, [dbProfile, user]);

  const xpLast7 = useMemo(() => {
    const cutoff = Date.now() - 7 * 86400000;
    return xpActivity.filter((a) => new Date(a.created_at).getTime() >= cutoff).reduce((s, a) => s + a.amount, 0);
  }, [xpActivity]);

  const myRankIndex = user ? leaderboard.findIndex((e) => e.user_id === user.id) : -1;
  const myRank = myRankIndex >= 0 ? `#${myRankIndex + 1}` : dbProfile ? '—' : '#1';
  const myEntry = myRankIndex >= 0 ? leaderboard[myRankIndex] : null;

  const saveGrade = async (p: TeacherProjectRow) => {
    const raw = gradeDrafts[p.id];
    const score = Number(raw);
    if (!Number.isInteger(score) || score < 0 || score > 100) {
      setGradeNotice('Enter a grade between 0 and 100.');
      return;
    }
    setGradingBusy(p.id);
    setGradeNotice('');
    try {
      // XP is derived server-side: grade ÷ 10 (e.g. 50/100 → 5 XP).
      const res = await evaluateProject(p.id, score, '', 0);
      if (!res.success) {
        setGradeNotice('This project is already graded or no longer available.');
      } else {
        setGradeNotice(
          `Saved ${score}/100 — awarded ${res.new_xp} XP${res.leveled_up ? ` and leveled up to Level ${res.new_level}!` : '.'}`
        );
        setGradeDrafts((prev) => ({ ...prev, [p.id]: undefined }));
      }
      await load();
    } catch (err) {
      setGradeNotice(err instanceof Error ? err.message : 'Could not save the grade.');
    } finally {
      setGradingBusy(null);
    }
  };

  const pendingProjects = projects.filter((p) => !p.evaluated_at);
  const gradedProjects = projects.filter((p) => !!p.evaluated_at);

  if (!user) {
    return (
      <div className="p-8 text-center space-y-4">
        <p className="text-slate-500 dark:text-slate-400">Please sign in to view Gamification &amp; Progress.</p>
        <Link href="/auth/login"><Button>Sign In</Button></Link>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">Gamification &amp; Progress</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Real XP, live student leaderboard, and project grades.</p>
      </div>

      {/* XP & Level Hero Card */}
      <Card className="p-8 bg-gradient-to-br from-slate-900 to-slate-800 text-white border-0 shadow-elevated">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-16 w-16 rounded-2xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center">
                <Trophy className="h-8 w-8 text-amber-400" />
              </div>
              <div>
                <p className="text-slate-400 text-xs font-semibold uppercase tracking-wider">Current Progress</p>
                <p className="text-3xl font-bold tracking-tight">
                  Level {levelStats.level} <span className="text-lg font-medium text-slate-300">•</span> {levelStats.xp.toLocaleString()} XP
                </p>
              </div>
            </div>
            <div className="space-y-2 max-w-md">
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-400">{levelStats.into.toLocaleString()} XP into Level {levelStats.level}</span>
                <span className="text-slate-400">{levelStats.needed.toLocaleString()} XP to Level {levelStats.level + 1}</span>
              </div>
              <Progress value={levelStats.pct} className="h-3 bg-slate-700" indicatorClassName="bg-gradient-to-r from-amber-400 to-amber-500" />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-6 text-center">
            <div>
              <p className="text-2xl font-bold text-white">{levelStats.xp.toLocaleString()}</p>
              <p className="text-xs text-slate-400 font-medium">Total XP</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-emerald-400">+{xpLast7.toLocaleString()}</p>
              <p className="text-xs text-slate-400 font-medium">XP This Week</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-amber-400">{myRank}</p>
              <p className="text-xs text-slate-400 font-medium">Student Rank</p>
            </div>
          </div>
        </div>
      </Card>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-500/20 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-400">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span className="whitespace-pre-wrap break-all">{error}</span>
          <button onClick={() => { setLoading(true); load(); }} className="ml-auto inline-flex items-center gap-1 font-semibold hover:underline"><RotateCw className="h-3 w-3" /> Retry</button>
        </div>
      )}

      {!realMode && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 dark:border-amber-500/20 bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-xs font-medium text-amber-700 dark:text-amber-400">
          <AlertCircle className="h-4 w-4 shrink-0" />
          You are signed in locally — sign in to save your progress to appear on the real leaderboard.
          <Link href="/auth/login" className="ml-auto font-semibold hover:underline">Sign In</Link>
        </div>
      )}

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="overview" className="text-xs font-semibold gap-1.5">
            <TrendingUp className="h-3.5 w-3.5" /> Leaderboard
          </TabsTrigger>
          <TabsTrigger value="projects" className="text-xs font-semibold gap-1.5">
            <FolderOpen className="h-3.5 w-3.5" /> Projects
          </TabsTrigger>
        </TabsList>

        {/* Real Leaderboard Tab */}
        <TabsContent value="overview" className="mt-6">
          <Card className="dark:bg-slate-900 dark:border-slate-800">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 dark:text-slate-100">
                  <Crown className="h-5 w-5 text-amber-500" /> Real Student Leaderboard
                </CardTitle>
                <CardDescription className="dark:text-slate-400">
                  Every active student ranked by true XP from the database (teachers &amp; admins excluded).
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" className="text-xs font-semibold gap-1.5" onClick={() => { setLoading(true); load(); }}>
                <RotateCw className="h-3.5 w-3.5" /> Refresh
              </Button>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
                  <Loader2 className="h-5 w-5 animate-spin" /> Loading leaderboard…
                </div>
              ) : leaderboard.length === 0 ? (
                <div className="text-center py-12 space-y-2">
                  <Medal className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No students on the leaderboard yet</p>
                  <p className="text-xs text-slate-500">XP earned through lessons, quizzes and project grades will rank students here.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {leaderboard.map((player, index) => {
                    const rank = index + 1;
                    const isMe = user ? player.user_id === user.id : false;
                    return (
                      <div
                        key={player.user_id}
                        className={cn(
                          'flex items-center justify-between p-4 rounded-xl transition-colors',
                          isMe
                            ? 'bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 border border-transparent'
                        )}
                      >
                        <div className="flex items-center gap-4">
                          <span className={cn(
                            'text-lg font-bold w-8 text-center',
                            rank === 1 ? 'text-amber-500' : rank === 2 ? 'text-slate-400' : rank === 3 ? 'text-amber-700' : 'text-slate-500'
                          )}>
                            {rank <= 3 ? ['🥇', '🥈', '🥉'][rank - 1] : `#${rank}`}
                          </span>
                          {player.avatar_url ? (
                            <img
                              src={player.avatar_url}
                              alt={player.display_name}
                              className="h-10 w-10 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                            />
                          ) : (
                            <div className={cn(
                              'h-10 w-10 rounded-full font-bold text-sm flex items-center justify-center border',
                              isMe ? 'bg-primary text-white border-primary' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            )}>
                              {initialsOf(player.display_name)}
                            </div>
                          )}
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-slate-100 text-sm flex items-center gap-2">
                              {player.display_name}
                              {isMe && <Badge variant="secondary" className="text-[9px]">You</Badge>}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Level {player.current_level} • @{player.username}
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="font-bold text-slate-900 dark:text-slate-100 text-sm">{player.xp_total.toLocaleString()} XP</p>
                          {isMe && myEntry && (
                            <p className="text-[10px] font-semibold text-primary">Rank #{player.global_rank}</p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Projects Tab */}
        <TabsContent value="projects" className="mt-6">
          <Card className="dark:bg-slate-900 dark:border-slate-800">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 dark:text-slate-100">
                <GraduationCap className="h-5 w-5 text-primary" /> Projects
                {isTeacher
                  ? <Badge variant="secondary" className="text-[10px] normal-case">Teacher — grade submissions</Badge>
                  : <Badge variant="secondary" className="text-[10px] normal-case">My submissions</Badge>}
              </CardTitle>
              <CardDescription className="dark:text-slate-400">
                {isTeacher
                  ? `Grade each submission from 0–100. XP is awarded automatically at ${'1 XP per 10 grade points'} (e.g. 50/100 → 5 XP).`
                  : 'Track your submitted projects and the grades you earn. Grading is done by your teachers.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {gradeNotice && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-500/20 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4 shrink-0" /> {gradeNotice}
                </div>
              )}

              {loading ? (
                <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
                  <Loader2 className="h-5 w-5 animate-spin" /> Loading projects…
                </div>
              ) : (
                <>
                  {/* Pending grading (teachers) */}
                  {isTeacher && (
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
                        Submitted — awaiting grade ({pendingProjects.length})
                      </p>
                      {pendingProjects.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center">
                          <CheckCircle2 className="h-7 w-7 text-emerald-400 mx-auto mb-2" />
                          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">Nothing to grade right now</p>
                          <p className="text-xs text-slate-500 mt-1">New student submissions will appear here live.</p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {pendingProjects.map((p) => (
                            <div key={p.id} className="rounded-xl border border-slate-100 dark:border-slate-800 p-4 space-y-3">
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-900 dark:text-slate-100 text-sm truncate">{p.title}</p>
                                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                    {p.student?.display_name || 'Student'} • submitted {formatRelative(p.submitted_at || p.created_at)}
                                  </p>
                                  {p.description && (
                                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 line-clamp-3">{p.description}</p>
                                  )}
                                </div>
                                <Badge variant={STATUS_VARIANT[p.status]} className="text-[10px] shrink-0">{STATUS_LABEL[p.status]}</Badge>
                              </div>
                              <div className="flex flex-wrap items-center gap-3">
                                <div className="flex items-center gap-2">
                                  <Star className="h-4 w-4 text-amber-500" />
                                  <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    value={gradeDrafts[p.id] ?? ''}
                                    onChange={(e) => setGradeDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))}
                                    placeholder="0–100"
                                    className="h-9 w-20 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-primary"
                                  />
                                  <span className="text-xs text-slate-500">/ 100</span>
                                </div>
                                <Button
                                  size="sm"
                                  className="text-xs font-semibold gap-1.5"
                                  disabled={gradingBusy === p.id}
                                  onClick={() => saveGrade(p)}
                                >
                                  {gradingBusy === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                                  Save Grade &amp; Award XP
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Graded history (teachers) / My projects (students) */}
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
                      {isTeacher ? `Graded (${gradedProjects.length})` : `My submissions (${projects.length})`}
                    </p>
                    {projects.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center space-y-2">
                        <FolderOpen className="h-7 w-7 text-slate-300 dark:text-slate-600 mx-auto" />
                        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                          {isTeacher ? 'No graded projects yet' : 'No projects yet'}
                        </p>
                        {!isTeacher && (
                          <>
                            <p className="text-xs text-slate-500">Create and submit projects from your dashboard.</p>
                            <Link href="/dashboard"><Button size="sm" variant="outline" className="text-xs font-semibold">Go to Dashboard</Button></Link>
                          </>
                        )}
                      </div>
                    ) : isTeacher ? (
                      <div className="space-y-3">
                        {gradedProjects.map((p) => (
                          <div key={p.id} className="rounded-xl border border-slate-100 dark:border-slate-800 p-4 space-y-2">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900 dark:text-slate-100 text-sm truncate">{p.title}</p>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                  {p.student?.display_name || 'Student'} • graded {formatRelative(p.evaluated_at || p.created_at)}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <Badge variant="success" className="text-[10px]">{p.evaluation_score ?? '—'}/100</Badge>
                                <Badge variant="secondary" className="text-[10px]">+{p.xp_awarded} XP</Badge>
                              </div>
                            </div>
                            {p.evaluation_feedback && (
                              <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{p.evaluation_feedback}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {projects.map((p) => (
                          <div key={p.id} className="rounded-xl border border-slate-100 dark:border-slate-800 p-4 space-y-2">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900 dark:text-slate-100 text-sm truncate">{p.title}</p>
                                {p.description && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">{p.description}</p>}
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <Badge variant={STATUS_VARIANT[p.status]} className="text-[10px]">{STATUS_LABEL[p.status]}</Badge>
                                {p.evaluated_at && (
                                  <>
                                    <Badge variant="success" className="text-[10px]">{p.evaluation_score ?? '—'}/100</Badge>
                                    <Badge variant="secondary" className="text-[10px]">+{p.xp_awarded} XP</Badge>
                                  </>
                                )}
                              </div>
                            </div>
                            <p className="text-[11px] text-slate-400">
                              {p.evaluated_at
                                ? `Graded ${formatRelative(p.evaluated_at)}${p.evaluation_feedback ? ` — ${p.evaluation_feedback}` : ''}`
                                : p.submitted_at
                                  ? `Submitted ${formatRelative(p.submitted_at)}`
                                  : 'Draft — not submitted yet'}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}