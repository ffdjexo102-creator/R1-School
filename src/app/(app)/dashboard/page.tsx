'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  FlaskConical,
  GraduationCap,
  Clock,
  Loader2,
  AlertCircle,
  Beaker,
  Sparkles,
  Target,
  ChevronRight,
  Award,
  MessageSquare,
  Users,
  Lightbulb,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { useAuth } from '@/context/AuthContext';
import { UserAvatar } from '@/components/ui/UserAvatar';
import {
  getMyLessons,
  getMyProjects,
  getMyXpActivity,
  getProfileById,
  getLeaderboardPreview,
  type LessonProgressRow,
  type ProjectRow,
  type XpActivity,
  type LeaderboardEntry,
  type SocialProfile,
} from '@/lib/supabase/social';
import { EDUCATION_LEVELS, getSpecialization } from '@/lib/r1/education';

// ── Types for welcome & R1 ─────────────────────────────────────────────
interface WelcomeStatus {
  firstName: string | null;
  lastName: string | null;
  displayName: string | null;
  educationLevel: string | null;
  specialization: string | null;
  academicYear: string | null;
  assessment: null | {
    score: { total: number; correct: number; pct: number; breakdown: { subject: string; total: number; correct: number; pct: number }[] };
    strongSubjects: string[];
    weakSubjects: string[];
    recommendation: string;
    scoredAt: string;
  };
  onboarded: boolean;
}

interface R1Me {
  onboarded: boolean;
  domain: { name: string; color: string; icon: string; slug: string } | null;
  stage: { title: string } | null;
  placement: { stage_number: number; level_number: number; mastery_pct: number } | null;
  profile: Record<string, number> | null;
  strategy: { label: string }[];
  path: { skill_code: string; name: string; stage_number: number; level_number: number; status: string }[];
}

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

function levelLabel(id: string | null): string {
  if (!id) return '';
  return EDUCATION_LEVELS.find((l) => l.id === id)?.label ?? id;
}

export default function DashboardPage() {
  const { user } = useAuth();

  const [welcome, setWelcome] = useState<WelcomeStatus | null>(null);
  const [r1, setR1] = useState<R1Me | null>(null);
  const [r1Configured, setR1Configured] = useState(true);
  const [lessons, setLessons] = useState<LessonProgressRow[]>([]);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [xpActivity, setXpActivity] = useState<XpActivity[]>([]);
  const [leaderboard, setLeaderboard] = useState<{ top: LeaderboardEntry[]; me: LeaderboardEntry | null }>({ top: [], me: null });
  const [dbProfile, setDbProfile] = useState<SocialProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [r1Error, setR1Error] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setError('');
    setR1Error(false);
    try {
      const [welcomeRes, r1Res, lessonsRes, projectsRes, xpRes, lbRes, profRes] = await Promise.allSettled([
        fetch('/api/r1/welcome/status').then((r) => (r.ok ? r.json() : { welcome: null })),
        fetch('/api/r1/me').then((r) => (r.ok ? r.json() : { configured: false })),
        getMyLessons(user.id),
        getMyProjects(user.id),
        getMyXpActivity(user.id, 6),
        getLeaderboardPreview(user.id),
        getProfileById(user.id),
      ]);

      if (welcomeRes.status === 'fulfilled' && (welcomeRes.value as any)?.welcome) {
        setWelcome((welcomeRes.value as any).welcome as WelcomeStatus);
      }
      if (r1Res.status === 'fulfilled') {
        const data = r1Res.value as any;
        if (data?.configured === false) setR1Configured(false);
        else if (data?.r1) setR1(data.r1 as R1Me);
        else setR1Configured(false);
      } else {
        setR1Error(true);
      }
      if (lessonsRes.status === 'fulfilled') setLessons(lessonsRes.value as LessonProgressRow[]);
      if (projectsRes.status === 'fulfilled') setProjects(projectsRes.value as ProjectRow[]);
      if (xpRes.status === 'fulfilled') setXpActivity(xpRes.value as XpActivity[]);
      if (lbRes.status === 'fulfilled') setLeaderboard(lbRes.value as { top: LeaderboardEntry[]; me: LeaderboardEntry | null });
      if (profRes.status === 'fulfilled') setDbProfile(profRes.value as SocialProfile | null);

      // If any critical fetch rejected, surface a soft error but keep dashboard usable
      const anyRejected = [lessonsRes, projectsRes, xpRes].some((r) => r.status === 'rejected');
      if (anyRejected) {
        // non-blocking: keep data that succeeded
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const greetingName = useMemo(() => {
    if (welcome?.firstName) return welcome.firstName;
    if (user?.displayName) return user.displayName.split(' ')[0];
    return 'there';
  }, [welcome, user]);

  const educationPath = useMemo(() => {
    if (!welcome?.educationLevel) return null;
    const lvl = levelLabel(welcome.educationLevel);
    const spec = welcome.specialization ? getSpecialization(welcome.specialization)?.name ?? welcome.specialization : null;
    const year = welcome.academicYear ? welcome.academicYear.replace('master', "Master's").replace('phd', 'PhD') : null;
    const parts = [lvl, spec, year ? `Year ${year}` : null].filter(Boolean);
    return parts.join(' • ');
  }, [welcome]);

  const levelStats = useMemo(() => {
    const xp = dbProfile?.xp_total ?? user?.xp ?? 0;
    const level = dbProfile?.current_level ?? user?.level ?? 1;
    const start = 100 * (level - 1) * (level - 1);
    const end = 100 * level * level;
    const into = Math.max(0, xp - start);
    const span = Math.max(1, end - start);
    return { xp, level, into, needed: Math.max(0, end - xp), pct: Math.min(100, Math.round((into / span) * 100)) };
  }, [dbProfile, user]);

  const mostRecentLesson = useMemo(() => {
    if (lessons.length === 0) return null;
    return [...lessons].sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())[0];
  }, [lessons]);

  const hero = useMemo(() => {
    if (mostRecentLesson) {
      const pct = mostRecentLesson.blueprint.length > 0
        ? Math.min(100, Math.round((mostRecentLesson.parts_ready / mostRecentLesson.blueprint.length) * 100))
        : mostRecentLesson.parts_ready > 0 ? 100 : 0;
      const isReady = mostRecentLesson.status === 'ready';
      return {
        title: mostRecentLesson.title,
        subtitle: `${mostRecentLesson.subject} • ${mostRecentLesson.stage}`,
        progress: pct,
        progressLabel: `${mostRecentLesson.parts_ready}/${mostRecentLesson.blueprint.length || '?'} parts`,
        cta: isReady ? 'Continue lesson' : 'View lesson',
        href: `/lessons/${mostRecentLesson.id}`,
        meta: `Updated ${formatRelative(mostRecentLesson.updated_at)}`,
      };
    }
    if (r1?.onboarded && r1.domain && r1.placement && r1.path.length > 0) {
      const next = r1.path.find((p) => p.status !== 'mastered');
      if (next) {
        return {
          title: next.name,
          subtitle: `${r1.domain.name} • Stage ${next.stage_number} • Level ${next.level_number}`,
          progress: Math.round(r1.placement.mastery_pct),
          progressLabel: `Stage mastery`,
          cta: 'Continue path',
          href: '/assessments',
          meta: `${r1.domain.name} — Stage ${r1.placement.stage_number}`,
        };
      }
    }
    if (welcome?.assessment) {
      const weak = welcome.assessment.weakSubjects.slice(0, 2).join(', ') || 'foundations';
      return {
        title: `Start with ${weak}`,
        subtitle: welcome.assessment.recommendation.slice(0, 90) + (welcome.assessment.recommendation.length > 90 ? '…' : ''),
        progress: welcome.assessment.score.pct,
        progressLabel: `Welcome score`,
        cta: 'Generate first lesson',
        href: '/lessons',
        meta: `Welcome • ${welcome.assessment.score.correct}/${welcome.assessment.score.total} correct`,
      };
    }
    if (!r1Configured || !r1?.onboarded) {
      return {
        title: 'Welcome to R1',
        subtitle: 'Complete your short welcome to unlock your personalized path.',
        progress: null as number | null,
        progressLabel: '',
        cta: 'Start welcome',
        href: '/welcome',
        meta: 'Takes about 5 minutes',
      };
    }
    return {
      title: 'Explore your curriculum',
      subtitle: 'Generate a lesson tailored to your stage and interests.',
      progress: null as number | null,
      progressLabel: '',
      cta: 'Explore lessons',
      href: '/lessons',
      meta: 'Lessons adapt to your level',
    };
  }, [mostRecentLesson, r1, r1Configured, welcome]);

  const recentActivity = useMemo(() => {
    const events: { id: string; at: string; label: string; kind: string }[] = [];
    xpActivity.slice(0, 4).forEach((a) =>
      events.push({ id: `xp_${a.id}`, at: a.created_at, label: `${a.amount > 0 ? '+' : ''}${a.amount} ${a.description || a.source_type.replace(/_/g, ' ')}`, kind: 'xp' })
    );
    projects.slice(0, 2).forEach((p) => {
      if (p.evaluated_at) events.push({ id: `eval_${p.id}`, at: p.evaluated_at, label: `Evaluated ${p.title} — ${p.evaluation_score}/100`, kind: 'project' });
      else if (p.submitted_at) events.push({ id: `sub_${p.id}`, at: p.submitted_at, label: `Submitted ${p.title}`, kind: 'project' });
    });
    lessons.slice(0, 1).forEach((l) => events.push({ id: `lesson_${l.id}`, at: l.updated_at, label: `Lesson ${l.title}`, kind: 'lesson' }));
    return events.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, 4);
  }, [xpActivity, projects, lessons]);

  if (!user) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-8 text-center">
        <div className="space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">Please sign in to view your dashboard.</p>
          <Link href="/auth/login"><Button>Sign in</Button></Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      {/* ── Header: greeting + path ───────────────────────────────────── */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <UserAvatar src={user.avatarUrl} name={user.displayName} size="lg" className="h-11 w-11 shrink-0 border border-slate-200 dark:border-slate-800" />
          <div className="min-w-0">
            <h1 className="text-[22px] font-bold leading-tight tracking-tight text-slate-900 dark:text-slate-100 truncate">
              Good to see you, {greetingName}
            </h1>
            <p className="mt-0.5 text-[13px] leading-snug text-slate-600 dark:text-slate-400 truncate">
              {educationPath ? (
                <span className="inline-flex items-center gap-1.5">
                  <GraduationCap className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden />
                  {educationPath}
                </span>
              ) : (
                <span>Level {levelStats.level} • {levelStats.xp.toLocaleString()} XP • Joined {user.joinedAt}</span>
              )}
            </p>
          </div>
        </div>
        <Link href="/profile" className="hidden sm:inline-flex">
          <Button variant="outline" size="sm" className="text-xs font-medium">View profile</Button>
        </Link>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/30 dark:bg-red-950/30 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
          <span className="flex-1">{error}</span>
          <button onClick={() => { setLoading(true); load(); }} className="font-semibold underline underline-offset-2 hover:no-underline">Retry</button>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <div className="h-36 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
          <div className="grid md:grid-cols-2 gap-4">
            <div className="h-32 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
            <div className="h-32 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
          </div>
        </div>
      ) : (
        <>
          {/* ── Level 1: What should I do now? (Hero) ─────────────────── */}
          <Card className="overflow-hidden border-slate-200 dark:border-slate-800">
            <CardContent className="p-0">
              <div className="flex flex-col sm:flex-row">
                <div className="flex-1 p-6 sm:p-7 space-y-4">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
                    Continue learning
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-primary">{hero.subtitle}</p>
                    <h2 className="text-xl font-bold leading-tight tracking-tight text-slate-900 dark:text-slate-100">
                      {hero.title}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{hero.meta}</p>
                  </div>
                  {hero.progress !== null && (
                    <div className="space-y-1.5 max-w-sm">
                      <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        <span>{hero.progressLabel}</span>
                        <span>{hero.progress}%</span>
                      </div>
                      <Progress value={hero.progress} className="h-1.5 bg-slate-100 dark:bg-slate-800" />
                    </div>
                  )}
                  <Link href={hero.href}>
                    <Button className="mt-1 gap-1.5 px-5 font-semibold">
                      {hero.cta} <ArrowRight className="h-4 w-4" aria-hidden />
                    </Button>
                  </Link>
                </div>
                <div className="hidden sm:flex w-56 shrink-0 items-center justify-center border-l border-slate-100 bg-slate-50/60 p-6 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="text-center space-y-2">
                    <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-white text-primary shadow-sm border border-slate-200 dark:bg-slate-900 dark:border-slate-700">
                      <BookOpen className="h-5 w-5" aria-hidden />
                    </div>
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300">Your next step is ready</p>
                    <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">R1 keeps this focused on one clear action.</p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* ── Level 2: Where am I? ─────────────────────────────────── */}
          <div className="grid gap-4 md:grid-cols-2">
            {/* R1 Placement — authoritative learning state */}
            <Card className="border-slate-200 dark:border-slate-800">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-[13px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  <Target className="h-4 w-4 text-primary" aria-hidden />
                  Your stage
                </CardTitle>
                <CardDescription className="text-xs">
                  {r1Configured && r1?.onboarded && r1.domain ? `${r1.domain.name} • deterministic placement` : 'Your learning placement'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {!r1Configured ? (
                  <p className="text-sm text-slate-600 dark:text-slate-400">R1 engine not configured yet.</p>
                ) : !r1?.onboarded ? (
                  <div className="space-y-3">
                    <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      Complete the welcome to unlock your Stage, Level and personalized path.
                    </p>
                    <Link href="/welcome"><Button size="sm" className="gap-1.5">Start welcome <ChevronRight className="h-3.5 w-3.5" /></Button></Link>
                  </div>
                ) : r1.domain && r1.placement ? (
                  <>
                    <div className="flex items-center gap-3">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold"
                        style={{ backgroundColor: `${r1.domain.color}14`, color: r1.domain.color }}
                        aria-hidden
                      >
                        {r1.domain.icon}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{r1.domain.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{r1.stage?.title ?? `Stage ${r1.placement.stage_number}`}</p>
                      </div>
                      <Badge variant="secondary" className="ml-auto text-[10px]">Stage {r1.placement.stage_number} • Level {r1.placement.level_number}</Badge>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        <span>Stage mastery</span><span>{r1.placement.mastery_pct}%</span>
                      </div>
                      <Progress value={r1.placement.mastery_pct} className="h-1.5 bg-slate-100 dark:bg-slate-800" />
                    </div>
                    {r1.path.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Next up</p>
                        <ol className="space-y-1.5">
                          {r1.path.filter((p) => p.status !== 'mastered').slice(0, 3).map((p, i) => (
                            <li key={p.skill_code} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">{i + 1}</span>
                              <span className="truncate">{p.name}</span>
                              <span className="ml-auto text-[10px] text-slate-400">St {p.stage_number} • Lv {p.level_number}</span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                    <Link href="/assessments"><Button variant="outline" size="sm" className="w-full text-xs font-medium">View learning path</Button></Link>
                  </>
                ) : (
                  <p className="text-sm text-slate-600 dark:text-slate-400">Placement pending — generate a lesson or revisit the welcome.</p>
                )}
                {r1Error && <p className="text-xs text-slate-500">Placement unavailable right now.</p>}
              </CardContent>
            </Card>

            {/* Progress — XP is engagement, not academic; plus lesson pulse */}
            <Card className="border-slate-200 dark:border-slate-800">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-[13px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  <Award className="h-4 w-4 text-slate-500" aria-hidden />
                  Your progress
                </CardTitle>
                <CardDescription className="text-xs">Engagement and lesson momentum.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Level {levelStats.level}</p>
                    <p className="text-xs text-slate-500">{levelStats.xp.toLocaleString()} XP • {levelStats.needed.toLocaleString()} to next</p>
                  </div>
                  <Progress value={levelStats.pct} className="h-1.5 bg-slate-100 dark:bg-slate-800" />
                  <p className="text-[11px] text-slate-500">{levelStats.into.toLocaleString()} XP into this level — {levelStats.pct}%</p>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg border border-slate-100 bg-slate-50 px-2 py-2.5 dark:border-slate-800 dark:bg-slate-800/50">
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{lessons.length}</p>
                    <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">Lessons</p>
                  </div>
                  <div className="rounded-lg border border-slate-100 bg-slate-50 px-2 py-2.5 dark:border-slate-800 dark:bg-slate-800/50">
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{projects.length}</p>
                    <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">Projects</p>
                  </div>
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-2.5 dark:border-amber-900/30 dark:bg-amber-950/20">
                    <p className="text-sm font-bold text-amber-700 dark:text-amber-300">{levelStats.level}</p>
                    <p className="text-[10px] font-medium uppercase tracking-wide text-amber-700/70 dark:text-amber-300/70">Level</p>
                  </div>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500">XP reflects engagement — your Stage and Level above are the academic placement.</p>
              </CardContent>
            </Card>
          </div>

          {/* ── Level 3: Where to improve + Recent work ────────────────── */}
          <div className="grid gap-4 lg:grid-cols-5">
            {/* Focus areas from Welcome */}
            <Card className="lg:col-span-3 border-slate-200 dark:border-slate-800">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-[13px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  <Lightbulb className="h-4 w-4 text-amber-500" aria-hidden />
                  Focus areas
                </CardTitle>
                <CardDescription className="text-xs">
                  {welcome?.assessment ? `From your welcome assessment • ${welcome.assessment.score.pct}% overall` : r1?.profile ? 'From your R1 profile' : 'Personalized once you complete the welcome'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {welcome?.assessment ? (
                  <>
                    <div className="flex flex-wrap gap-1.5">
                      {welcome.assessment.strongSubjects.slice(0, 3).map((s) => (
                        <Badge key={s} variant="success" className="text-[11px]">{s} • strong</Badge>
                      ))}
                      {welcome.assessment.weakSubjects.slice(0, 3).map((s) => (
                        <Badge key={s} variant="warning" className="text-[11px]">{s} • to review</Badge>
                      ))}
                      {welcome.assessment.strongSubjects.length === 0 && welcome.assessment.weakSubjects.length === 0 && (
                        <span className="text-xs text-slate-500">Well rounded — no strong skew detected.</span>
                      )}
                    </div>
                    <div className="space-y-2">
                      {welcome.assessment.score.breakdown.slice(0, 4).map((b) => (
                        <div key={b.subject} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-700 dark:text-slate-300">{b.subject}</span>
                            <span className="text-slate-500">{b.correct}/{b.total} • {b.pct}%</span>
                          </div>
                          <Progress value={b.pct} className="h-1.5 bg-slate-100 dark:bg-slate-800" indicatorClassName={b.pct >= 70 ? 'bg-emerald-500' : b.pct >= 50 ? 'bg-amber-500' : 'bg-slate-400'} />
                        </div>
                      ))}
                    </div>
                    <p className="rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 dark:bg-slate-800/50 dark:text-slate-300">
                      {welcome.assessment.recommendation}
                    </p>
                  </>
                ) : r1?.profile && Object.keys(r1.profile).length > 0 ? (
                  <div className="space-y-2">
                    {Object.entries(r1.profile).slice(0, 4).map(([dim, val]) => (
                      <div key={dim} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium capitalize text-slate-700 dark:text-slate-300">{dim.replace('_', ' ')}</span>
                          <span className="text-slate-500">{val}</span>
                        </div>
                        <Progress value={val as number} className="h-1.5 bg-slate-100 dark:bg-slate-800" />
                      </div>
                    ))}
                    <Link href="/assessments"><Button variant="outline" size="sm" className="mt-1 text-xs">View full profile</Button></Link>
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center dark:border-slate-800">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No focus areas yet</p>
                    <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500">Complete the welcome to get a subject breakdown and a tailored starting point.</p>
                    <Link href="/welcome" className="mt-3 inline-flex"><Button size="sm" variant="outline" className="text-xs">Open welcome</Button></Link>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Recent lessons — compact */}
            <Card className="lg:col-span-2 border-slate-200 dark:border-slate-800">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2 text-[13px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                    <BookOpen className="h-4 w-4 text-primary" aria-hidden />
                    Recent lessons
                  </CardTitle>
                  <Link href="/lessons"><Button variant="ghost" size="sm" className="h-7 px-2.5 text-xs font-medium">All</Button></Link>
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {lessons.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center dark:border-slate-800">
                    <Beaker className="mx-auto h-6 w-6 text-slate-300 dark:text-slate-600" aria-hidden />
                    <p className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-300">No lessons yet</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-500">Generate your first lesson — R1 adapts it to your Stage and Level.</p>
                    <Link href="/lessons" className="mt-3 inline-flex"><Button size="sm" className="text-xs">Generate lesson</Button></Link>
                  </div>
                ) : (
                  lessons.slice(0, 3).map((l) => {
                    const pct = l.blueprint.length > 0 ? Math.min(100, Math.round((l.parts_ready / l.blueprint.length) * 100)) : 0;
                    return (
                      <Link key={l.id} href={`/lessons/${l.id}`} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <FlaskConical className="h-4 w-4" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-slate-900 dark:text-slate-100">{l.title}</span>
                          <span className="block truncate text-[11px] text-slate-500">{l.subject} • {pct}% • {formatRelative(l.updated_at)}</span>
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                      </Link>
                    );
                  })
                )}
              </CardContent>
            </Card>
          </div>

          {/* ── Level 4: Quick actions + Recent activity ───────────────── */}
          <div className="grid gap-4 lg:grid-cols-5">
            <Card className="lg:col-span-2 border-slate-200 dark:border-slate-800">
              <CardHeader className="pb-3">
                <CardTitle className="text-[13px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">Quick actions</CardTitle>
                <CardDescription className="text-xs">Jump to what matters.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-2">
                {[
                  { href: '/lessons', icon: Beaker, label: 'Generate lesson', desc: 'Create a tailored lesson' },
                  { href: '/ai-tutor', icon: Sparkles, label: 'AI Tutor', desc: 'Ask for help on any topic' },
                  { href: '/lab', icon: FlaskConical, label: 'Lab', desc: 'Hands-on simulations' },
                  ...((user?.roles?.includes('admin') || user?.roles?.includes('super_admin'))
                    ? [{ href: '/tower', icon: Target, label: 'Curriculum', desc: 'Faculty Towers — under development', isBeta: true } as const]
                    : []),
                ].map((a) => (
                  <Link key={a.href} href={a.href} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-slate-800">
                      <a.icon className="h-4 w-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        {a.label}
                        {(a as any).isBeta && (
                          <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-700 dark:bg-amber-900/30 dark:text-amber-300" title="Curriculum is currently under development.">Beta</span>
                        )}
                      </span>
                      <span className="block text-[11px] text-slate-500">{a.desc}</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                  </Link>
                ))}
              </CardContent>
            </Card>

            <Card className="lg:col-span-3 border-slate-200 dark:border-slate-800">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2 text-[13px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                    <Clock className="h-4 w-4 text-slate-500" aria-hidden />
                    Recent activity
                  </CardTitle>
                  <span className="text-[11px] text-slate-400">Latest 4 events</span>
                </div>
              </CardHeader>
              <CardContent>
                {recentActivity.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center dark:border-slate-800">
                    <Clock className="mx-auto h-6 w-6 text-slate-300 dark:text-slate-600" aria-hidden />
                    <p className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-300">No recent activity</p>
                    <p className="mt-1 text-[11px] text-slate-500">Lessons, projects and XP will appear here.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {recentActivity.map((e) => (
                      <div key={e.id} className="flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-800/30">
                        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${e.kind === 'xp' ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' : 'bg-slate-900 text-white dark:bg-slate-700'}`}>
                          {e.kind === 'xp' ? <Award className="h-3.5 w-3.5" aria-hidden /> : <BookOpen className="h-3.5 w-3.5" aria-hidden />}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700 dark:text-slate-300">{e.label}</span>
                        <span className="shrink-0 text-[11px] text-slate-400">{formatRelative(e.at)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* ── Rankings — compact secondary ───────────────────────────── */}
          <Card className="border-slate-200 dark:border-slate-800">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-[13px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  <Users className="h-4 w-4 text-slate-500" aria-hidden />
                  Community pulse
                </CardTitle>
                <Link href="/community"><Button variant="ghost" size="sm" className="h-7 px-2.5 text-xs">Community</Button></Link>
              </div>
              <CardDescription className="text-xs">Top learners and your standing.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                {leaderboard.me && (
                  <div className="flex items-center gap-3 rounded-lg border border-primary/20 bg-primary/5 px-3.5 py-2.5 dark:border-primary/30 dark:bg-primary/10">
                    <span className="text-xs font-bold text-primary">You</span>
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100">#{leaderboard.me.global_rank}</span>
                    <span className="text-xs text-slate-600 dark:text-slate-400">{leaderboard.me.xp_total.toLocaleString()} XP • Lv {leaderboard.me.current_level}</span>
                  </div>
                )}
                <div className="flex flex-1 items-center gap-2 overflow-x-auto">
                  {leaderboard.top.slice(0, 5).map((e, i) => (
                    <div key={e.user_id} className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900 shrink-0">
                      <span className="text-[11px] font-bold text-slate-500">#{i + 1}</span>
                      <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate max-w-[90px]">{e.display_name}</span>
                      <span className="text-[11px] text-slate-500">{e.xp_total.toLocaleString()}</span>
                    </div>
                  ))}
                  {leaderboard.top.length === 0 && <span className="text-xs text-slate-500">Leaderboard warming up — earn XP to appear.</span>}
                </div>
                <Link href="/gamification" className="shrink-0"><Button variant="outline" size="sm" className="text-xs">Rankings</Button></Link>
              </div>
            </CardContent>
          </Card>

          {/* ── Projects — compact summary (not full CRUD) ─────────────── */}
          {projects.length > 0 && (
            <Card className="border-slate-200 dark:border-slate-800">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-[13px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">My projects</CardTitle>
                  <span className="text-[11px] text-slate-500">{projects.length} total • {projects.filter((p) => p.status === 'published').length} published</span>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                {projects.slice(0, 2).map((p) => (
                  <div key={p.id} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-900 dark:text-slate-100">{p.title}</span>
                      <span className="block text-[11px] text-slate-500 capitalize">{p.status.replace('_', ' ')} • {formatRelative(p.updated_at)}</span>
                    </span>
                    <Badge variant={p.status === 'published' ? 'success' : p.status === 'draft' ? 'secondary' : 'warning'} className="text-[10px] shrink-0">{p.status.replace('_', ' ')}</Badge>
                  </div>
                ))}
                <Link href="/community" className="block"><Button variant="ghost" size="sm" className="w-full text-xs">View all projects</Button></Link>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
