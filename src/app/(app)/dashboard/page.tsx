'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  AlertCircle,
  BookOpen,
  Clock,
  FlaskConical,
  GraduationCap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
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
import { R1Index, R1Masthead, R1Meter, R1Note, R1Section } from '@/components/r1/R1';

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

function formatTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay) return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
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
    return parts.join(' · ');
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
        kicker: 'Up next',
        title: mostRecentLesson.title,
        subtitle: `${mostRecentLesson.subject} · ${mostRecentLesson.stage}`,
        progress: pct,
        progressLabel: `${mostRecentLesson.parts_ready}/${mostRecentLesson.blueprint.length || '?'} parts complete`,
        cta: isReady ? 'Continue lesson' : 'View lesson',
        href: `/lessons/${mostRecentLesson.id}`,
        meta: `Last worked on ${formatRelative(mostRecentLesson.updated_at)}`,
      };
    }
    if (r1?.onboarded && r1.domain && r1.placement && r1.path.length > 0) {
      const next = r1.path.find((p) => p.status !== 'mastered');
      if (next) {
        return {
          kicker: 'Up next',
          title: next.name,
          subtitle: `${r1.domain.name} · Stage ${next.stage_number} · Level ${next.level_number}`,
          progress: Math.round(r1.placement.mastery_pct),
          progressLabel: 'Stage mastery',
          cta: 'Continue path',
          href: '/assessments',
          meta: `${r1.domain.name} — Stage ${r1.placement.stage_number}`,
        };
      }
    }
    if (welcome?.assessment) {
      const weak = welcome.assessment.weakSubjects.slice(0, 2).join(', ') || 'foundations';
      return {
        kicker: 'Recommended start',
        title: `Start with ${weak}`,
        subtitle: welcome.assessment.recommendation.slice(0, 110) + (welcome.assessment.recommendation.length > 110 ? '…' : ''),
        progress: welcome.assessment.score.pct,
        progressLabel: `Welcome score`,
        cta: 'Generate first lesson',
        href: '/lessons',
        meta: `Welcome · ${welcome.assessment.score.correct}/${welcome.assessment.score.total} correct`,
      };
    }
    if (!r1Configured || !r1?.onboarded) {
      return {
        kicker: 'Getting started',
        title: 'Complete your welcome',
        subtitle: 'A short welcome unlocks your Stage, Level and personal path.',
        progress: null as number | null,
        progressLabel: '',
        cta: 'Start welcome',
        href: '/welcome',
        meta: 'Takes about 5 minutes',
      };
    }
    return {
      kicker: 'Getting started',
      title: 'Generate your first lesson',
      subtitle: 'Lessons are set to your stage and interests.',
      progress: null as number | null,
      progressLabel: '',
      cta: 'Explore lessons',
      href: '/lessons',
      meta: 'Lessons adapt to your level',
    };
  }, [mostRecentLesson, r1, r1Configured, welcome]);

  const recentActivity = useMemo(() => {
    const events: { id: string; at: string; label: string; subject: string; result: string }[] = [];
    xpActivity.slice(0, 4).forEach((a) =>
      events.push({
        id: `xp_${a.id}`,
        at: a.created_at,
        label: a.description || a.source_type.replace(/_/g, ' '),
        subject: 'Engagement',
        result: `${a.amount > 0 ? '+' : ''}${a.amount} XP`,
      })
    );
    projects.slice(0, 2).forEach((p) => {
      if (p.evaluated_at) events.push({ id: `eval_${p.id}`, at: p.evaluated_at, label: p.title, subject: 'Project', result: `${p.evaluation_score}/100` });
      else if (p.submitted_at) events.push({ id: `sub_${p.id}`, at: p.submitted_at, label: p.title, subject: 'Project', result: 'Submitted' });
    });
    lessons.slice(0, 2).forEach((l) => events.push({ id: `lesson_${l.id}`, at: l.updated_at, label: l.title, subject: l.subject, result: l.status === 'ready' ? 'Ready' : l.status }));
    return events.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, 5);
  }, [xpActivity, projects, lessons]);

  const nextActions = useMemo(() => {
    const items = [
      { href: '/lessons', title: 'Generate a lesson', desc: 'Set to your stage and interests' },
      { href: '/ai-tutor', title: 'Ask the study assistant', desc: 'Help on any topic' },
      { href: '/lab', title: 'Open the simulation library', desc: 'Hands-on practice' },
    ];
    if (user?.roles?.includes('admin') || user?.roles?.includes('super_admin')) {
      items.push({ href: '/tower', title: 'Review the curriculum', desc: 'Faculty towers and progression' });
    }
    return items;
  }, [user]);

  if (!user) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-24 text-center sm:px-6">
        <p className="r1-kicker text-slate-400">R1 University</p>
        <p className="r1-display mt-3 text-2xl text-slate-900 dark:text-white">Please sign in to view your dashboard.</p>
        <Link href="/auth/login" className="mt-6 inline-flex">
          <Button>Sign in</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <R1Masthead
        kicker="R1 University · Academic overview"
        title={<>Good to see you, {greetingName}.</>}
        meta={
          educationPath ? (
            <span className="inline-flex items-center gap-1.5">
              <GraduationCap className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              {educationPath}
              <span className="mx-1 text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
              Academic year 2025–2026
            </span>
          ) : (
            <span>
              Level {levelStats.level} · {levelStats.xp.toLocaleString()} XP · Academic year 2025–2026
            </span>
          )
        }
        action={
          <Link href="/profile" className="hidden sm:inline-flex">
            <Button variant="outline" size="sm" className="text-xs font-medium">View profile</Button>
          </Link>
        }
      />

      {error && (
        <div className="flex items-center gap-2 border-b border-red-200 pb-3 text-xs font-medium text-red-700 dark:border-red-900/40 dark:text-red-300" role="alert">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">{error}</span>
          <button onClick={() => { setLoading(true); load(); }} className="font-semibold underline underline-offset-2 hover:no-underline">Retry</button>
        </div>
      )}

      {loading ? (
        <div className="space-y-8" aria-live="polite" aria-label="Loading dashboard">
          <div className="space-y-3">
            <div className="h-3 w-24 bg-slate-100 dark:bg-slate-800" />
            <div className="h-8 w-2/3 bg-slate-100 dark:bg-slate-800" />
            <div className="h-px bg-slate-200 dark:bg-slate-800" />
          </div>
          <div className="grid gap-8 lg:grid-cols-3">
            <div className="h-40 bg-slate-100/60 dark:bg-slate-800/40 lg:col-span-2" />
            <div className="h-40 bg-slate-100/60 dark:bg-slate-800/40" />
          </div>
        </div>
      ) : (
        <>
          {/* ── Continue studying + Standing ─────────────────────────── */}
          <div className="grid gap-10 lg:grid-cols-3 lg:gap-12">
            <R1Section
              label="Continue studying"
              className="lg:col-span-2"
              action={<Link href="/lessons" className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">All lessons</Link>}
            >
              <div className="border-t-2 border-slate-900 pt-5 dark:border-slate-100">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{hero.kicker}</p>
                <h3 className="r1-display mt-2 text-[22px] leading-snug text-slate-900 dark:text-white">
                  {hero.title}
                </h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">{hero.subtitle}</p>
                {hero.progress !== null && (
                  <div className="mt-5 max-w-md">
                    <R1Meter value={hero.progress} label={hero.progressLabel} detail={`${hero.progress}%`} />
                  </div>
                )}
                <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
                  <Link href={hero.href}>
                    <Button className="gap-1.5 px-5 font-semibold">
                      {hero.cta} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </Link>
                  <span className="text-xs text-slate-400">{hero.meta}</span>
                </div>
              </div>

              {/* Recent lessons — divider rows, not cards */}
              <div className="mt-8">
                <h4 className="r1-section-label text-slate-400 dark:text-slate-500">Recent lessons</h4>
                {lessons.length === 0 ? (
                  <div className="mt-3 border-t border-slate-200 py-6 dark:border-slate-800">
                    <p className="text-[13px] font-medium text-slate-700 dark:text-slate-300">No lessons yet.</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">Generate your first lesson — R1 sets it to your stage and level.</p>
                    <Link href="/lessons" className="mt-3 inline-flex">
                      <Button size="sm" variant="outline" className="text-xs">Generate lesson</Button>
                    </Link>
                  </div>
                ) : (
                  <ol className="mt-1">
                    {lessons.slice(0, 3).map((l) => {
                      const pct = l.blueprint.length > 0 ? Math.min(100, Math.round((l.parts_ready / l.blueprint.length) * 100)) : 0;
                      return (
                        <li key={l.id} className="border-t border-slate-200 last:border-b dark:border-slate-800">
                          <Link href={`/lessons/${l.id}`} className="group flex items-baseline gap-4 py-3.5">
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[14px] font-semibold text-slate-900 group-hover:underline group-hover:underline-offset-4 dark:text-slate-100">
                                {l.title}
                              </span>
                              <span className="mt-0.5 block text-xs text-slate-500">
                                {l.subject} · {l.stage} · {formatRelative(l.updated_at)}
                              </span>
                            </span>
                            <span className="shrink-0 text-[11px] tabular-nums text-slate-400">{pct}%</span>
                            <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" aria-hidden="true" />
                          </Link>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            </R1Section>

            {/* Standing — subordinate ledger */}
            <R1Section label="Standing">
              <div className="border-t-2 border-slate-900 pt-5 dark:border-slate-100">
                {r1Configured && r1?.onboarded && r1.domain && r1.placement ? (
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                      {r1.domain.name}
                    </p>
                    <p className="r1-display mt-1.5 text-[22px] leading-tight text-slate-900 dark:text-white">
                      Stage {r1.placement.stage_number} · Level {r1.placement.level_number}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">{r1.stage?.title ?? 'Placed by R1 assessment'}</p>
                    <div className="mt-4">
                      <R1Meter value={r1.placement.mastery_pct} label="Stage mastery" detail={`${r1.placement.mastery_pct}%`} accentColor={r1.domain.color} />
                    </div>
                    {r1.path.length > 0 && (
                      <ol className="mt-5 space-y-2.5">
                        {r1.path.filter((p) => p.status !== 'mastered').slice(0, 3).map((p, i) => (
                          <li key={p.skill_code} className="flex items-baseline gap-3 text-[13px]">
                            <R1Index n={i + 1} />
                            <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-300">{p.name}</span>
                            <span className="shrink-0 text-[11px] tabular-nums text-slate-400">S{p.stage_number}·L{p.level_number}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                    <div className="mt-5">
                      <Link href="/assessments" className="text-xs font-semibold text-slate-900 underline-offset-4 hover:underline dark:text-slate-100">
                        View learning path
                      </Link>
                    </div>
                  </div>
                ) : !r1Configured || !r1?.onboarded ? (
                  <div>
                    <p className="text-[13px] font-medium text-slate-700 dark:text-slate-300">Placement pending.</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">Complete the welcome to unlock your stage, level and path.</p>
                    <Link href="/welcome" className="mt-3 inline-flex">
                      <Button size="sm" className="text-xs">Start welcome</Button>
                    </Link>
                  </div>
                ) : (
                  <p className="text-[13px] text-slate-500">Placement pending — generate a lesson or revisit the welcome.</p>
                )}
                {r1Error && <R1Note className="mt-3">Placement unavailable right now.</R1Note>}
              </div>

              <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-slate-200 pt-4 text-center dark:border-slate-800 sm:text-left">
                {[
                  { v: String(lessons.length), l: 'Lessons' },
                  { v: String(projects.length), l: 'Projects' },
                  { v: `${levelStats.pct}%`, l: `Level ${levelStats.level}` },
                ].map((s) => (
                  <div key={s.l}>
                    <dt className="mt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">{s.l}</dt>
                    <dd className="font-display text-[20px] tabular-nums text-slate-900 dark:text-white">{s.v}</dd>
                  </div>
                ))}
              </dl>
              <R1Note className="mt-3">XP reflects engagement; your stage and level above are the academic placement.</R1Note>
            </R1Section>
          </div>

          {/* ── Focus areas ──────────────────────────────────────────── */}
          <R1Section
            label="Focus areas"
            hint={welcome?.assessment ? `Welcome assessment · ${welcome.assessment.score.pct}% overall` : r1?.profile ? 'From your R1 profile' : undefined}
          >
            <div className="grid gap-10 lg:grid-cols-2 lg:gap-12">
              <div>
                {welcome?.assessment ? (
                  <div>
                    <p className="border-t border-slate-200 pt-4 text-[13px] leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-300">
                      {welcome.assessment.recommendation}
                    </p>
                    <p className="mt-3 text-xs text-slate-500">
                      {welcome.assessment.strongSubjects.slice(0, 3).map((s) => `${s} · strong`).join('    ')}
                      {welcome.assessment.strongSubjects.length > 0 && welcome.assessment.weakSubjects.length > 0 && <span className="mx-2 text-slate-300">·</span>}
                      {welcome.assessment.weakSubjects.slice(0, 3).map((s) => `${s} · to review`).join('    ')}
                    </p>
                  </div>
                ) : r1?.profile && Object.keys(r1.profile).length > 0 ? (
                  <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                    <Link href="/assessments" className="text-xs font-semibold text-slate-900 underline-offset-4 hover:underline dark:text-slate-100">
                      View full profile
                    </Link>
                  </div>
                ) : (
                  <div className="border-t border-slate-200 py-6 dark:border-slate-800">
                    <p className="text-[13px] font-medium text-slate-700 dark:text-slate-300">No focus areas yet.</p>
                    <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500">Complete the welcome to receive a subject breakdown and a starting point.</p>
                    <Link href="/welcome" className="mt-3 inline-flex">
                      <Button size="sm" variant="outline" className="text-xs">Open welcome</Button>
                    </Link>
                  </div>
                )}
              </div>
              <div>
                {welcome?.assessment ? (
                  <ol className="space-y-4">
                    {welcome.assessment.score.breakdown.slice(0, 4).map((b) => (
                      <li key={b.subject}>
                        <R1Meter value={b.pct} label={b.subject} detail={`${b.correct}/${b.total} · ${b.pct}%`} />
                      </li>
                    ))}
                  </ol>
                ) : r1?.profile && Object.keys(r1.profile).length > 0 ? (
                  <ol className="space-y-4">
                    {Object.entries(r1.profile).slice(0, 4).map(([dim, val]) => (
                      <li key={dim}>
                        <R1Meter value={val as number} label={dim.replace('_', ' ')} detail={String(val)} />
                      </li>
                    ))}
                  </ol>
                ) : null}
              </div>
            </div>
          </R1Section>

          {/* ── Recent activity — ledger table ───────────────────────── */}
          <R1Section label="Recent activity" hint="Latest five events">
            {recentActivity.length === 0 ? (
              <div className="border-t border-slate-200 py-6 dark:border-slate-800">
                <p className="text-[13px] font-medium text-slate-700 dark:text-slate-300">No recent activity.</p>
                <p className="mt-1 text-xs text-slate-500">Lessons, projects and XP will appear here.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] border-collapse text-left">
                  <thead>
                    <tr className="border-t-2 border-slate-900 dark:border-slate-100">
                      <th scope="col" className="w-24 py-2.5 pr-4 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Time</th>
                      <th scope="col" className="py-2.5 pr-4 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Activity</th>
                      <th scope="col" className="w-32 py-2.5 pr-4 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Subject</th>
                      <th scope="col" className="w-28 py-2.5 text-right text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentActivity.map((e) => (
                      <tr key={e.id} className="border-t border-slate-200 dark:border-slate-800">
                        <td className="py-3 pr-4 text-xs tabular-nums text-slate-400">{formatTime(e.at)}</td>
                        <td className="max-w-0 truncate py-3 pr-4 text-[13px] font-medium text-slate-800 dark:text-slate-200" title={e.label}>{e.label}</td>
                        <td className="py-3 pr-4 text-xs text-slate-500">{e.subject}</td>
                        <td className="py-3 text-right text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">{e.result}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </R1Section>

          {/* ── Next actions ─────────────────────────────────────────── */}
          <R1Section label="Next actions">
            <ol>
              {nextActions.map((a, i) => (
                <li key={a.href} className="border-t border-slate-200 last:border-b dark:border-slate-800">
                  <Link href={a.href} className="group flex items-center gap-4 py-3.5">
                    <R1Index n={i + 1} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-semibold text-slate-900 group-hover:underline group-hover:underline-offset-4 dark:text-slate-100">
                        {a.title}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500">{a.desc}</span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ol>
          </R1Section>

          {/* ── Secondary: community + projects ──────────────────────── */}
          <div className="grid gap-10 border-t border-slate-200 pt-6 sm:grid-cols-2 lg:gap-12 dark:border-slate-800">
            <div>
              <div className="flex items-baseline justify-between">
                <h2 className="r1-section-label text-slate-400 dark:text-slate-500">Community</h2>
                <Link href="/community" className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">Open</Link>
              </div>
              <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[13px]">
                {leaderboard.me ? (
                  <>
                    <span className="font-display text-[20px] tabular-nums text-slate-900 dark:text-white">#{leaderboard.me.global_rank}</span>
                    <span className="text-xs text-slate-500">Your standing · {leaderboard.me.xp_total.toLocaleString()} XP</span>
                  </>
                ) : (
                  <R1Note>Leaderboard warming up — earn XP to appear.</R1Note>
                )}
              </div>
              {leaderboard.top.length > 0 && (
                <ol className="mt-3 space-y-1.5">
                  {leaderboard.top.slice(0, 3).map((e, i) => (
                    <li key={e.user_id} className="flex items-baseline gap-3 text-[13px]">
                      <span className="w-5 shrink-0 text-[11px] tabular-nums text-slate-400">#{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-300">{e.display_name}</span>
                      <span className="text-[11px] tabular-nums text-slate-400">{e.xp_total.toLocaleString()} XP</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <div>
              <div className="flex items-baseline justify-between">
                <h2 className="r1-section-label text-slate-400 dark:text-slate-500">Projects</h2>
                {projects.length > 0 && <Link href="/community" className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">All</Link>}
              </div>
              {projects.length === 0 ? (
                <R1Note className="mt-3">No projects yet. Submitted work will be listed here.</R1Note>
              ) : (
                <ol className="mt-3 space-y-1.5">
                  {projects.slice(0, 3).map((p) => (
                    <li key={p.id} className="flex items-baseline gap-3 text-[13px]">
                      <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-300">{p.title}</span>
                      <span className="shrink-0 text-[11px] capitalize text-slate-400">{p.status.replace('_', ' ')} · {formatRelative(p.updated_at)}</span>
                    </li>
                  ))}
                </ol>
              )}
              <div className="mt-3 flex items-center gap-4 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5"><BookOpen className="h-3.5 w-3.5" aria-hidden="true" />{lessons.length} lessons</span>
                <span className="inline-flex items-center gap-1.5"><FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />{projects.length} projects</span>
                <span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" aria-hidden="true" />{levelStats.xp.toLocaleString()} XP</span>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
