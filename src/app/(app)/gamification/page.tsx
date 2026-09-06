'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Award,
  BarChart3,
  CheckCircle2,
  Clock,
  FolderOpen,
  GraduationCap,
  Loader2,
  RotateCw,
  TrendingUp,
  Users,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import { useChat } from '@/context/ChatContext';
import { UserAvatar } from '@/components/ui/UserAvatar';
import {
  getGlobalLeaderboard,
  getMyProjects,
  getTeacherProjects,
  getProfileById,
  getMyXpActivity,
  evaluateProject,
  subscribeToProjects,
  type LeaderboardEntry,
  type TeacherProjectRow,
  type XpActivity,
  type SocialProfile,
  type ProjectStatus,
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
  under_review: 'Under review',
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

function errText(reason: unknown): string {
  if (reason instanceof Error) return reason.message;
  if (reason && typeof reason === 'object') {
    const r = reason as Record<string, unknown>;
    const nested = r.error && typeof r.error === 'object' ? (r.error as Record<string, unknown>) : null;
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
      setError(err instanceof Error ? err.message : String(err ?? 'Failed to load progress data.'));
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [user, isTeacher]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  useEffect(() => {
    if (!realMode) return;
    const channel = subscribeToProjects(
      () => load(),
      () => {},
    );
    return () => {
      channel.unsubscribe();
    };
  }, [realMode, load]);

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
  const myRank = myRankIndex >= 0 ? `#${myRankIndex + 1}` : '—';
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
      const res = await evaluateProject(p.id, score, '', 0);
      if (!res.success) {
        setGradeNotice('This project is already graded or no longer available.');
      } else {
        setGradeNotice(
          `Saved ${score}/100 — awarded ${res.new_xp} XP${res.leveled_up ? ` and leveled up to Level ${res.new_level}.` : '.'}`,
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
  const publishedCount = projects.filter((p) => p.status === 'published').length;

  if (!user) {
    return (
      <div className="mx-auto max-w-7xl p-8 text-center">
        <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
          <GraduationCap className="mx-auto h-8 w-8 text-slate-400" aria-hidden />
          <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">Sign in to view your progress</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">Your academic standing, projects, and momentum live here.</p>
          <Link href="/auth/login" className="mt-4 inline-flex">
            <Button size="sm">Sign in</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header — calm academic hero */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-[28px] font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-none">Progress</h1>
            <p className="mt-2 max-w-[60ch] text-[13px] leading-relaxed text-slate-600 dark:text-slate-400">
              Track your learning, projects, and academic momentum — a clear view of where you stand and what to focus on next.
            </p>
          </div>
          <Button variant="outline" size="sm" className="hidden sm:inline-flex gap-1.5 text-xs font-medium self-start" onClick={() => { setLoading(true); load(); }} aria-label="Refresh progress">
            <RotateCw className="h-3.5 w-3.5" aria-hidden /> Refresh
          </Button>
        </div>
        {!loading && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden /> Level {levelStats.level}
            </span>
            <span className="h-3 w-px bg-slate-200 dark:bg-slate-800" aria-hidden />
            <span>{levelStats.xp.toLocaleString()} XP</span>
            <span className="h-3 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" aria-hidden />
            <span className="hidden sm:inline">Rank {myRank} · {leaderboard.length} peers</span>
            <span className="h-3 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" aria-hidden />
            <span className="hidden sm:inline">{projects.length} projects · {publishedCount} published</span>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden />
          <span className="flex-1 whitespace-pre-wrap break-words">{error}</span>
          <button onClick={() => { setLoading(true); load(); }} className="ml-auto inline-flex items-center gap-1 font-semibold hover:underline shrink-0">
            <RotateCw className="h-3 w-3" aria-hidden /> Retry
          </button>
        </div>
      )}

      {!realMode && (
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
          <span>You are viewing a local preview — sign in to sync your progress and appear on the leaderboard.</span>
          <Link href="/auth/login" className="ml-auto font-semibold text-primary hover:underline">Sign in</Link>
        </div>
      )}

      {/* Overview — compact, informative, not oversized */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Level */}
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Level</p>
            <BarChart3 className="h-3.5 w-3.5 text-slate-400" aria-hidden />
          </div>
          {loading ? (
            <div className="mt-3 space-y-3 animate-pulse">
              <div className="h-6 w-20 rounded bg-slate-100 dark:bg-slate-800" />
              <div className="h-1.5 rounded bg-slate-100 dark:bg-slate-800" />
              <div className="h-3 w-32 rounded bg-slate-100 dark:bg-slate-800" />
            </div>
          ) : (
            <>
              <p className="mt-2 text-[22px] font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-none">Level {levelStats.level}</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{levelStats.xp.toLocaleString()} XP total</p>
              <div className="mt-4 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <span>{levelStats.into.toLocaleString()} XP in level</span>
                  <span>{levelStats.pct}%</span>
                </div>
                <Progress value={levelStats.pct} className="h-1.5" aria-label={`Level ${levelStats.level} progress ${levelStats.pct} percent`} />
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{levelStats.needed.toLocaleString()} XP to Level {levelStats.level + 1}</p>
              </div>
            </>
          )}
        </Card>

        {/* Standing */}
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Standing</p>
            <TrendingUp className="h-3.5 w-3.5 text-slate-400" aria-hidden />
          </div>
          {loading ? (
            <div className="mt-3 space-y-3 animate-pulse">
              <div className="h-6 w-16 rounded bg-slate-100 dark:bg-slate-800" />
              <div className="h-3 w-24 rounded bg-slate-100 dark:bg-slate-800" />
              <div className="h-3 w-28 rounded bg-slate-100 dark:bg-slate-800" />
            </div>
          ) : (
            <>
              <p className="mt-2 text-[22px] font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-none">{myRank}</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {myRankIndex >= 0 ? `Rank ${myRankIndex + 1} of ${leaderboard.length}` : 'Not ranked yet'}
              </p>
              <div className="mt-4 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  {leaderboard.length > 0 ? `${leaderboard.length} active learners` : 'Leaderboard building'}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {myEntry ? `You have ${myEntry.xp_total.toLocaleString()} XP at Level ${myEntry.current_level}.` : 'Earn XP through lessons and projects to appear here.'}
                </p>
              </div>
            </>
          )}
        </Card>

        {/* Projects */}
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{isTeacher ? 'To grade' : 'Projects'}</p>
            <FolderOpen className="h-3.5 w-3.5 text-slate-400" aria-hidden />
          </div>
          {loading ? (
            <div className="mt-3 space-y-3 animate-pulse">
              <div className="h-6 w-16 rounded bg-slate-100 dark:bg-slate-800" />
              <div className="h-3 w-24 rounded bg-slate-100 dark:bg-slate-800" />
              <div className="grid grid-cols-3 gap-2 pt-2">
                <div className="h-10 rounded bg-slate-100 dark:bg-slate-800" />
                <div className="h-10 rounded bg-slate-100 dark:bg-slate-800" />
                <div className="h-10 rounded bg-slate-100 dark:bg-slate-800" />
              </div>
            </div>
          ) : (
            <>
              <p className="mt-2 text-[22px] font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-none">
                {isTeacher ? pendingProjects.length : projects.length}
                <span className="ml-1.5 text-sm font-medium text-slate-500">{isTeacher ? 'pending' : 'total'}</span>
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {isTeacher ? `${gradedProjects.length} graded · ${projects.length} in scope` : `${publishedCount} published · ${projects.length - publishedCount} in progress`}
              </p>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg border border-slate-100 bg-white px-2 py-2.5 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{projects.filter((p) => p.status === 'draft').length}</p>
                  <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">Draft</p>
                </div>
                <div className="rounded-lg border border-slate-100 bg-white px-2 py-2.5 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{projects.filter((p) => p.status === 'submitted' || p.status === 'under_review').length}</p>
                  <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">Review</p>
                </div>
                <div className="rounded-lg border border-slate-100 bg-white px-2 py-2.5 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{publishedCount}</p>
                  <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">Published</p>
                </div>
              </div>
            </>
          )}
        </Card>

        {/* Momentum */}
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Momentum</p>
            <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden />
          </div>
          {loading ? (
            <div className="mt-3 space-y-3 animate-pulse">
              <div className="h-6 w-20 rounded bg-slate-100 dark:bg-slate-800" />
              <div className="h-3 w-24 rounded bg-slate-100 dark:bg-slate-800" />
              <div className="h-8 rounded bg-slate-100 dark:bg-slate-800" />
            </div>
          ) : (
            <>
              <p className="mt-2 text-[22px] font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-none">
                +{xpLast7.toLocaleString()}
                <span className="ml-1 text-sm font-medium text-slate-500">XP</span>
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Last 7 days · {xpActivity.length} recent events</p>
              <div className="mt-4 space-y-2">
                {xpActivity.slice(0, 3).map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-2 rounded-md border border-slate-100 bg-slate-50 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-800/40">
                    <span className="truncate text-[11px] font-medium text-slate-700 dark:text-slate-300">{a.description || a.source_type.replace(/_/g, ' ')}</span>
                    <span className="shrink-0 text-[11px] font-semibold text-slate-600 dark:text-slate-300">+{a.amount}</span>
                  </div>
                ))}
                {xpActivity.length === 0 && <p className="rounded-md border border-dashed border-slate-200 px-3 py-2 text-center text-[11px] text-slate-500 dark:border-slate-700">No recent activity yet — complete a lesson or project to get started.</p>}
              </div>
            </>
          )}
        </Card>
      </div>

      {/* Main: Leaderboard + Projects */}
      <div className="grid gap-6 lg:grid-cols-5">
        {/* Leaderboard — primary */}
        <Card className="lg:col-span-3 flex flex-col">
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2 text-[13px] font-semibold tracking-tight">
                  <Users className="h-4 w-4 text-slate-500" aria-hidden />
                  Leaderboard
                </CardTitle>
                <CardDescription className="mt-1 text-xs leading-relaxed">Healthy academic competition — every learner ranked by earned XP. Teachers and admins are excluded.</CardDescription>
              </div>
              <Button variant="ghost" size="sm" className="hidden sm:inline-flex gap-1.5 text-xs font-medium shrink-0" onClick={() => { setLoading(true); load(); }} aria-label="Refresh leaderboard">
                <RotateCw className="h-3.5 w-3.5" aria-hidden /> Refresh
              </Button>
            </div>
          </CardHeader>
          <CardContent className="flex-1">
            {loading ? (
              <div className="space-y-2 py-2" aria-busy="true" aria-label="Loading leaderboard">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="flex items-center gap-3 rounded-lg border border-slate-100 p-3 dark:border-slate-800 animate-pulse">
                    <div className="h-6 w-6 rounded bg-slate-100 dark:bg-slate-800" />
                    <div className="h-8 w-8 rounded-full bg-slate-100 dark:bg-slate-800" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 w-24 rounded bg-slate-100 dark:bg-slate-800" />
                      <div className="h-2.5 w-32 rounded bg-slate-100 dark:bg-slate-800" />
                    </div>
                    <div className="h-3 w-12 rounded bg-slate-100 dark:bg-slate-800" />
                  </div>
                ))}
              </div>
            ) : leaderboard.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center dark:border-slate-800 dark:bg-slate-800/20">
                <Users className="mx-auto h-6 w-6 text-slate-300 dark:text-slate-600" aria-hidden />
                <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">No learners ranked yet</p>
                <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">Complete lessons, quizzes, and projects to earn XP. Your progress will place you on this board.</p>
              </div>
            ) : (
              <div className="space-y-1.5" role="list" aria-label="Leaderboard">
                {leaderboard.map((player, index) => {
                  const rank = index + 1;
                  const isMe = user ? player.user_id === user.id : false;
                  const isTop3 = rank <= 3;
                  return (
                    <div
                      key={player.user_id}
                      role="listitem"
                      className={cn(
                        'flex items-center gap-3 rounded-lg border p-3 transition-colors',
                        isMe
                          ? 'border-slate-900/15 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60 ring-1 ring-slate-900/5 dark:ring-white/5'
                          : 'border-transparent hover:border-slate-200 hover:bg-slate-50 dark:hover:border-slate-800 dark:hover:bg-slate-800/40',
                      )}
                    >
                      <span
                        className={cn(
                          'w-7 text-center text-xs font-bold tabular-nums shrink-0',
                          isTop3 ? 'text-slate-900 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400',
                        )}
                        aria-label={`Rank ${rank}`}
                      >
                        {String(rank).padStart(2, '0')}
                      </span>
                      {isTop3 && <span className={cn('h-6 w-px shrink-0', rank === 1 ? 'bg-slate-900 dark:bg-slate-100' : rank === 2 ? 'bg-slate-300 dark:bg-slate-600' : 'bg-slate-200 dark:bg-slate-700')} aria-hidden />}
                      <UserAvatar
                        src={player.avatar_url}
                        name={player.display_name}
                        size="sm"
                        className="h-8 w-8 rounded-full border border-slate-200 dark:border-slate-700 shrink-0"
                        fallbackClassName={isMe ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 min-w-0">
                          <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{player.display_name}</span>
                          {isMe && <Badge variant="secondary" className="shrink-0 text-[10px] font-semibold px-1.5 py-0">You</Badge>}
                          {isTop3 && <span className="hidden sm:inline-flex text-[10px] font-medium uppercase tracking-wide text-slate-500">Top {rank}</span>}
                        </p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">Level {player.current_level} · @{player.username}</p>
                      </div>
                      <div className="text-right shrink-0 pl-2">
                        <p className="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">{player.xp_total.toLocaleString()}<span className="ml-1 text-xs font-medium text-slate-500">XP</span></p>
                        <p className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">Level {player.current_level}</p>
                      </div>
                    </div>
                  );
                })}
                {myRankIndex === -1 && leaderboard.length > 0 && (
                  <p className="pt-3 text-center text-xs text-slate-500 dark:text-slate-400">You are not yet ranked — earn XP to join the board. Your current XP is {levelStats.xp.toLocaleString()}.</p>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Projects — strong presence */}
        <Card className="lg:col-span-2 flex flex-col">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-[13px] font-semibold tracking-tight">
              <FolderOpen className="h-4 w-4 text-slate-500" aria-hidden />
              Projects
              <Badge variant="secondary" className="ml-1 text-[10px] font-medium">{projects.length}</Badge>
            </CardTitle>
            <CardDescription className="text-xs leading-relaxed">
              {isTeacher ? 'Submissions to review and your grading history.' : 'Your submissions, their status, and feedback from evaluators.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex-1 space-y-5">
            {gradeNotice && (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/30 dark:bg-emerald-950/30 dark:text-emerald-200" role="status">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden />
                <span>{gradeNotice}</span>
              </div>
            )}

            {loading ? (
              <div className="space-y-3 animate-pulse" aria-busy="true" aria-label="Loading projects">
                <div className="h-20 rounded-lg bg-slate-100 dark:bg-slate-800" />
                <div className="h-20 rounded-lg bg-slate-100 dark:bg-slate-800" />
                <div className="h-20 rounded-lg bg-slate-100 dark:bg-slate-800" />
              </div>
            ) : (
              <>
                {isTeacher && (
                  <section aria-label="Awaiting grade" className="space-y-3">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Awaiting grade · {pendingProjects.length}</h3>
                    {pendingProjects.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center dark:border-slate-800 dark:bg-slate-800/20">
                        <CheckCircle2 className="mx-auto h-5 w-5 text-slate-400" aria-hidden />
                        <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">All caught up</p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">New student submissions will appear here. You will be notified when a project needs review.</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {pendingProjects.map((p) => (
                          <div key={p.id} className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 space-y-3">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{p.title}</p>
                                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                                  {p.student?.display_name || 'Student'} · submitted {formatRelative(p.submitted_at || p.created_at)}
                                </p>
                                {p.description && <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{p.description}</p>}
                              </div>
                              <Badge variant={STATUS_VARIANT[p.status]} className="shrink-0 text-[10px]">{STATUS_LABEL[p.status]}</Badge>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                              <label htmlFor={`grade-${p.id}`} className="text-xs font-medium text-slate-600 dark:text-slate-400">Grade</label>
                              <input
                                id={`grade-${p.id}`}
                                type="number"
                                min={0}
                                max={100}
                                inputMode="numeric"
                                value={gradeDrafts[p.id] ?? ''}
                                onChange={(e) => setGradeDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))}
                                placeholder="0–100"
                                className="h-9 w-20 rounded-md border border-slate-200 bg-white px-3 text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
                                aria-label={`Grade for ${p.title}`}
                              />
                              <span className="text-xs text-slate-500">/ 100</span>
                              <Button size="sm" className="ml-auto text-xs font-semibold" disabled={gradingBusy === p.id} onClick={() => saveGrade(p)} aria-label={`Save grade for ${p.title}`}>
                                {gradingBusy === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />}
                                {gradingBusy === p.id ? 'Saving…' : 'Save grade'}
                              </Button>
                            </div>
                            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">XP is awarded automatically: 1 XP per 10 points (e.g. 50 → 5 XP).</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                <section aria-label={isTeacher ? 'Graded' : 'My submissions'} className="space-y-3">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {isTeacher ? `Graded · ${gradedProjects.length}` : `Submissions · ${projects.length}`}
                  </h3>
                  {projects.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
                      <FolderOpen className="mx-auto h-5 w-5 text-slate-300 dark:text-slate-600" aria-hidden />
                      <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">{isTeacher ? 'No graded projects yet' : 'No projects yet'}</p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{isTeacher ? 'Projects you grade will appear here with score and XP.' : 'Create and submit a project to begin your academic record.'}</p>
                      {!isTeacher && (
                        <Link href="/dashboard" className="mt-3 inline-flex">
                          <Button size="sm" variant="outline" className="text-xs">Go to dashboard</Button>
                        </Link>
                      )}
                    </div>
                  ) : isTeacher ? (
                    <div className="space-y-2">
                      {gradedProjects.slice(0, 6).map((p) => (
                        <div key={p.id} className="flex items-start justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50 px-3 py-3 dark:border-slate-800 dark:bg-slate-800/30">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{p.title}</p>
                            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{p.student?.display_name || 'Student'} · graded {formatRelative(p.evaluated_at || p.created_at)}</p>
                            {p.evaluation_feedback && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{p.evaluation_feedback}</p>}
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <Badge variant="secondary" className="text-[11px] tabular-nums">{p.evaluation_score ?? '—'}/100</Badge>
                            <Badge variant="secondary" className="hidden sm:inline-flex text-[11px] tabular-nums">+{p.xp_awarded} XP</Badge>
                          </div>
                        </div>
                      ))}
                      {gradedProjects.length === 0 && <p className="rounded-lg border border-slate-100 bg-white px-3 py-2 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">No graded items to show.</p>}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {projects.slice(0, 6).map((p) => (
                        <div key={p.id} className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                          <div className="flex items-start justify-between gap-2">
                            <p className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900 dark:text-slate-100">{p.title}</p>
                            <Badge variant={STATUS_VARIANT[p.status]} className="shrink-0 text-[10px]">{STATUS_LABEL[p.status]}</Badge>
                          </div>
                          {p.description && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{p.description}</p>}
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            {p.evaluated_at ? (
                              <>
                                <Badge variant="secondary" className="text-[11px] tabular-nums">{p.evaluation_score ?? '—'}/100</Badge>
                                <Badge variant="secondary" className="text-[11px] tabular-nums">+{p.xp_awarded} XP</Badge>
                                <span className="text-[11px] text-slate-500">· graded {formatRelative(p.evaluated_at)}</span>
                              </>
                            ) : p.submitted_at ? (
                              <span className="text-[11px] text-slate-500">Submitted {formatRelative(p.submitted_at)}</span>
                            ) : (
                              <span className="text-[11px] text-slate-500">Draft — not submitted</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Milestones / Recent activity — derived, not fabricated */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-[13px] font-semibold tracking-tight">
            <Award className="h-4 w-4 text-slate-500" aria-hidden />
            Academic milestones
          </CardTitle>
          <CardDescription className="text-xs leading-relaxed">Progress derived from your actual activity — levels, published work, and recent XP events. No points are invented.</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="grid gap-3 sm:grid-cols-3 animate-pulse">
              <div className="h-20 rounded-lg bg-slate-100 dark:bg-slate-800" />
              <div className="h-20 rounded-lg bg-slate-100 dark:bg-slate-800" />
              <div className="h-20 rounded-lg bg-slate-100 dark:bg-slate-800" />
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Level reached</p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">Level {levelStats.level}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{levelStats.pct}% into this level · {levelStats.needed.toLocaleString()} XP to next</p>
                <Progress value={levelStats.pct} className="mt-3 h-1.5" aria-label="Level milestone progress" />
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Published work</p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{publishedCount} {publishedCount === 1 ? 'project' : 'projects'}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {publishedCount > 0 ? 'Your published projects count toward academic standing.' : 'Publish a project to earn your first academic milestone.'}
                </p>
                <div className="mt-3 flex gap-1.5" aria-hidden>
                  {Array.from({ length: 5 }).map((_, i) => (
                    <span key={i} className={cn('h-1.5 flex-1 rounded-full', i < Math.min(5, publishedCount) ? 'bg-slate-900 dark:bg-slate-100' : 'bg-slate-100 dark:bg-slate-800')} />
                  ))}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Consistency</p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{xpLast7 > 0 ? `${xpLast7.toLocaleString()} XP` : 'Building habit'}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {xpActivity.length > 0 ? `Last activity ${formatRelative(xpActivity[0].created_at)} · ${xpActivity.length} events` : 'Recent activity will appear here as you learn.'}
                </p>
                <div className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-500">
                  <GraduationCap className="h-3.5 w-3.5" aria-hidden />
                  <span>{leaderboard.length > 0 ? `Among ${leaderboard.length} learners` : 'Leaderboard growing'}</span>
                </div>
              </div>
            </div>
          )}
          {!loading && xpActivity.length > 0 && (
            <div className="mt-6">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Recent activity</h4>
              <ol className="mt-3 space-y-2" aria-label="Recent XP activity">
                {xpActivity.slice(0, 5).map((a) => (
                  <li key={a.id} className="flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-800/30">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white text-slate-600 border border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700" aria-hidden>
                      <BarChart3 className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700 dark:text-slate-300">{a.description || a.source_type.replace(/_/g, ' ')}</span>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">+{a.amount} XP</span>
                    <span className="hidden sm:inline shrink-0 text-[11px] text-slate-500">{formatRelative(a.created_at)}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </CardContent>
      </Card>

      <p className="text-center text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
        Progress reflects real academic work — lessons, projects, and evaluations. No automation or AI ranking is advertised here.
      </p>
    </div>
  );
}
