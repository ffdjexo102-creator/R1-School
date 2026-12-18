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
import { fetchR1Me } from '@/lib/r1/me-client';
import { R1Index, R1Masthead, R1Meter, R1Note, R1Section } from '@/components/r1/R1';
import { useI18n, type TranslateFn } from '@/lib/i18n/provider';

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

/**
 * Relative time ("just now", "12m ago", "3d ago"). Locale-aware because the
 * duration units are words, and which abbreviation applies depends on the
 * interface language.
 */
function formatRelative(iso: string, t: TranslateFn, intl: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return t('time.justNow');
  if (mins < 60) return t('time.minutesAgo', { n: formatNumber(mins, intl) });
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return t('time.hoursAgo', { n: formatNumber(hrs, intl) });
  const days = Math.floor(hrs / 24);
  if (days < 7) return t('time.daysAgo', { n: formatNumber(days, intl) });
  return new Date(iso).toLocaleDateString(intl, { month: 'short', day: 'numeric' });
}

/** Locale-aware number formatting, kept module-level so it stays a pure helper. */
function formatNumber(n: number, intl: string): string {
  try {
    return new Intl.NumberFormat(intl).format(n);
  } catch {
    return String(n);
  }
}

/**
 * Time-of-day / "Yesterday" / short date. Yesterday is a word, so it comes from
 * the catalogue; the clock and calendar faces come from Intl.
 */
function formatTime(iso: string, t: TranslateFn, intl: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay) {
    return d.toLocaleTimeString(intl, { hour: 'numeric', minute: '2-digit' });
  }
  if (d.toDateString() === yesterday.toDateString()) return t('time.yesterday');
  return d.toLocaleDateString(intl, { month: 'short', day: 'numeric' });
}

function levelLabel(id: string | null): string {
  if (!id) return '';
  return EDUCATION_LEVELS.find((l) => l.id === id)?.label ?? id;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { t, intl, formatNumber: fmt } = useI18n();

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
        // Shared single-flight client with the gate/placement-card fetches.
        fetchR1Me().then((r) => (r.ok ? r.json() : { configured: false })),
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
    return t('community.you');
  }, [welcome, user, t]);

  const educationPath = useMemo(() => {
    if (!welcome?.educationLevel) return null;
    const lvl = levelLabel(welcome.educationLevel);
    const spec = welcome.specialization ? getSpecialization(welcome.specialization)?.name ?? welcome.specialization : null;
    const year = welcome.academicYear ? welcome.academicYear.replace('master', "Master's").replace('phd', 'PhD') : null;
    const parts = [lvl, spec, year ? t('lessons.yearOf', { year }) : null].filter(Boolean);
    return parts.join(' · ');
  }, [welcome, t]);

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
        kicker: t('dashboard.upNext'),
        title: mostRecentLesson.title,
        subtitle: `${mostRecentLesson.subject} · ${mostRecentLesson.stage}`,
        progress: pct,
        progressLabel: t('dashboard.partsComplete', {
          ready: fmt(mostRecentLesson.parts_ready),
          total: mostRecentLesson.blueprint.length > 0 ? fmt(mostRecentLesson.blueprint.length) : '?',
        }),
        cta: isReady ? t('dashboard.continueLesson') : t('dashboard.viewLesson'),
        href: `/lessons/${mostRecentLesson.id}`,
        meta: t('dashboard.lastWorkedOn', { time: formatRelative(mostRecentLesson.updated_at, t, intl) }),
      };
    }
    if (r1?.onboarded && r1.domain && r1.placement && r1.path.length > 0) {
      const next = r1.path.find((p) => p.status !== 'mastered');
      if (next) {
        return {
          kicker: t('dashboard.upNext'),
          title: next.name,
          subtitle: `${r1.domain.name} · ${t('common.stage')} ${fmt(next.stage_number)} · ${t('common.level')} ${fmt(next.level_number)}`,
          progress: Math.round(r1.placement.mastery_pct),
          progressLabel: t('dashboard.stageMastery'),
          cta: t('assessments.start'),
          href: '/assessments',
          meta: `${r1.domain.name} — ${t('common.stage')} ${fmt(r1.placement.stage_number)}`,
        };
      }
    }
    if (welcome?.assessment) {
      const weak = welcome.assessment.weakSubjects.slice(0, 2).join(', ');
      return {
        kicker: t('dashboard.recommendedStart'),
        title: weak ? t('dashboard.startWith', { subjects: weak }) : t('dashboard.welcomeScore'),
        subtitle: welcome.assessment.recommendation.slice(0, 110) + (welcome.assessment.recommendation.length > 110 ? '…' : ''),
        progress: welcome.assessment.score.pct,
        progressLabel: t('dashboard.welcomeScore'),
        cta: t('dashboard.generateFirstLesson'),
        href: '/lessons',
        meta: t('dashboard.welcomeCorrect', {
          correct: fmt(welcome.assessment.score.correct),
          total: fmt(welcome.assessment.score.total),
        }),
      };
    }
    if (!r1Configured || !r1?.onboarded) {
      return {
        kicker: t('dashboard.gettingStarted'),
        title: t('dashboard.completeWelcome'),
        subtitle: t('dashboard.welcomeSubtitle'),
        progress: null as number | null,
        progressLabel: '',
        cta: t('dashboard.startWelcome'),
        href: '/welcome',
        meta: t('dashboard.takesAbout'),
      };
    }
    return {
      kicker: t('dashboard.gettingStarted'),
      title: t('dashboard.generateYourFirstLesson'),
      subtitle: t('dashboard.lessonsSubtitle'),
      progress: null as number | null,
      progressLabel: '',
      cta: t('dashboard.exploreLessons'),
      href: '/lessons',
      meta: t('dashboard.lessonsAdapt'),
    };
  }, [mostRecentLesson, r1, r1Configured, welcome, t, fmt, intl]);

  const recentActivity = useMemo(() => {
    const events: { id: string; at: string; label: string; subject: string; result: string }[] = [];
    xpActivity.slice(0, 4).forEach((a) =>
      events.push({
        id: `xp_${a.id}`,
        at: a.created_at,
        label: a.description || a.source_type.replace(/_/g, ' '),
        subject: t('dashboard.engagement'),
        result: `${a.amount > 0 ? '+' : ''}${fmt(a.amount)} XP`,
      })
    );
    projects.slice(0, 2).forEach((p) => {
      if (p.evaluated_at) events.push({ id: `eval_${p.id}`, at: p.evaluated_at, label: p.title, subject: t('dashboard.project'), result: `${p.evaluation_score ?? '—'}/100` });
      else if (p.submitted_at) events.push({ id: `sub_${p.id}`, at: p.submitted_at, label: p.title, subject: t('dashboard.project'), result: t('dashboard.submitted') });
    });
    lessons.slice(0, 2).forEach((l) => events.push({ id: `lesson_${l.id}`, at: l.updated_at, label: l.title, subject: l.subject, result: l.status === 'ready' ? t('dashboard.ready') : l.status }));
    return events.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, 5);
  }, [xpActivity, projects, lessons, t, fmt]);

  const nextActions = useMemo(() => {
    const items = [
      { href: '/lessons', title: t('dashboard.generateALesson'), desc: t('dashboard.generateALessonDesc') },
      { href: '/ai-tutor', title: t('dashboard.askAssistant'), desc: t('dashboard.askAssistantDesc') },
      { href: '/lab', title: t('dashboard.openSimLibrary'), desc: t('dashboard.openSimLibraryDesc') },
    ];
    return items;
  }, [t]);

  if (!user) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-24 text-center sm:px-6">
        <p className="r1-kicker text-[var(--color-text-secondary)]">{t('app.name')}</p>
        <p className="r1-display mt-3 text-2xl text-[var(--color-text-primary)]">{t('dashboard.signInPrompt')}</p>
        <Link href="/auth/login" className="mt-6 inline-flex">
          <Button>{t('dashboard.signIn')}</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <R1Masthead
        kicker={t('dashboard.overview')}
        title={<>{t('dashboard.greeting', { name: greetingName })}</>}
        meta={
          educationPath ? (
            <span className="inline-flex items-center gap-1.5">
              <GraduationCap className="h-3.5 w-3.5 text-[var(--color-text-secondary)]" aria-hidden="true" />
              {educationPath}
              <span className="mx-1 text-[var(--color-border-emphasized)]" aria-hidden="true">·</span>
              {t('header.academicYear')}
            </span>
          ) : (
            <span>
              {t('dashboard.level', { level: fmt(levelStats.level) })} · {fmt(levelStats.xp)} XP · {t('header.academicYear')}
            </span>
          )
        }
        action={
          <Link href="/profile" className="hidden sm:inline-flex">
            <Button variant="outline" size="sm" className="text-xs font-medium">{t('dashboard.viewProfile')}</Button>
          </Link>
        }
      />

      {error && (
        <div className="flex items-center gap-2 border-b border-[var(--color-border-error)] bg-[var(--color-error-muted)] px-3 py-2.5 rounded-[var(--radius-element,8px)] text-xs font-medium text-[var(--color-on-error-muted)]" role="alert">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">{error}</span>
          <button onClick={() => { setLoading(true); load(); }} className="font-semibold underline underline-offset-2 hover:no-underline">{t('common.retry')}</button>
        </div>
      )}

      {loading ? (
        <div className="space-y-8" aria-live="polite" aria-label={t('dashboard.loading')}>
          <div className="space-y-3">
            <div className="h-3 w-24 rounded bg-[var(--color-background-surface)] animate-pulse" />
            <div className="h-8 w-2/3 rounded bg-[var(--color-background-surface)] animate-pulse" />
            <div className="h-px bg-[var(--color-border)]" />
          </div>
          <div className="grid gap-8 lg:grid-cols-3">
            <div className="h-40 rounded-[var(--radius-container,12px)] bg-[var(--color-background-surface)] animate-pulse lg:col-span-2" />
            <div className="h-40 rounded-[var(--radius-container,12px)] bg-[var(--color-background-surface)] animate-pulse" />
          </div>
        </div>
      ) : (
        <>
          {/* ── Continue studying + Standing ─────────────────────────── */}
          <div className="grid gap-10 lg:grid-cols-3 lg:gap-12">
            <R1Section
              label={t('dashboard.continueStudying')}
              className="lg:col-span-2"
              action={<Link href="/lessons" className="text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]">{t('dashboard.allLessons')}</Link>}
            >
              <div className="border-t-2 border-[var(--color-border-emphasized)] pt-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]">{hero.kicker}</p>
                <h3 className="r1-display mt-2 text-[22px] leading-snug text-[var(--color-text-primary)]">
                  {hero.title}
                </h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--color-text-secondary)]">{hero.subtitle}</p>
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
                  <span className="text-xs text-[var(--color-text-secondary)]">{hero.meta}</span>
                </div>
              </div>

              {/* Recent lessons — divider rows, not cards */}
              <div className="mt-8">
                <h4 className="r1-section-label text-[var(--color-text-secondary)]">{t('dashboard.recentLessons')}</h4>
                {lessons.length === 0 ? (
                  <div className="mt-3 border-t border-[var(--color-border)] py-6">
                    <p className="text-[13px] font-medium text-[var(--color-text-primary)]">{t('dashboard.noLessonsYet')}</p>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--color-text-secondary)]">{t('dashboard.generateFirstLessonBody')}</p>
                    <Link href="/lessons" className="mt-3 inline-flex">
                      <Button size="sm" variant="outline" className="text-xs">{t('dashboard.generateLesson')}</Button>
                    </Link>
                  </div>
                ) : (
                  <ol className="mt-1">
                    {lessons.slice(0, 3).map((l) => {
                      const pct = l.blueprint.length > 0 ? Math.min(100, Math.round((l.parts_ready / l.blueprint.length) * 100)) : 0;
                      return (
                        <li key={l.id} className="border-t border-[var(--color-border)] last:border-b">
                          <Link href={`/lessons/${l.id}`} className="group flex items-baseline gap-4 py-3.5">
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[14px] font-semibold text-[var(--color-text-primary)] group-hover:underline group-hover:underline-offset-4">
                                {l.title}
                              </span>
                              <span className="mt-0.5 block text-xs text-[var(--color-text-secondary)]">
                                {l.subject} · {l.stage} · {formatRelative(l.updated_at, t, intl)}
                              </span>
                            </span>
                            <span className="shrink-0 text-[11px] tabular-nums text-[var(--color-text-secondary)]">{pct}%</span>
                            <ArrowUpRight className="h-4 w-4 shrink-0 text-[var(--color-text-disabled)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--color-text-primary)]" aria-hidden="true" />
                          </Link>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            </R1Section>

{/* Standing — subordinate ledger */}
            <R1Section label={t('dashboard.standing')}>
              <div className="border-t-2 border-[var(--color-border-emphasized)] pt-5">
                {r1Configured && r1?.onboarded && r1.domain && r1.placement ? (
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]">
                      {r1.domain.name}
                    </p>
                    <p className="r1-display mt-1.5 text-[22px] leading-tight text-[var(--color-text-primary)]">
                      {t('common.stage')} {fmt(r1.placement.stage_number)} · {t('common.level')} {fmt(r1.placement.level_number)}
                    </p>
                    <p className="mt-1 text-xs text-[var(--color-text-secondary)]">{r1.stage?.title ?? t('dashboard.placedByR1')}</p>
                    <div className="mt-4">
                      <R1Meter value={r1.placement.mastery_pct} label={t('dashboard.stageMastery')} detail={`${fmt(r1.placement.mastery_pct)}%`} accentColor={r1.domain.color} />
                    </div>
                    {r1.path.length > 0 && (
                      <ol className="mt-5 space-y-2.5">
                        {r1.path.filter((p) => p.status !== 'mastered').slice(0, 3).map((p, i) => (
                          <li key={p.skill_code} className="flex items-baseline gap-3 text-[13px]">
                            <R1Index n={i + 1} />
                            <span className="min-w-0 flex-1 truncate text-[var(--color-text-primary)]">{p.name}</span>
                            <span className="shrink-0 text-[11px] tabular-nums text-[var(--color-text-secondary)]">{t('lessons.stageLevelCompact', { s: fmt(p.stage_number), l: fmt(p.level_number) })}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                    <div className="mt-5">
                      <Link href="/assessments" className="text-xs font-semibold text-[var(--color-text-accent)] underline-offset-4 hover:underline">
                        {t('dashboard.viewLearningPath')}
                      </Link>
                    </div>
                  </div>
                ) : !r1Configured || !r1?.onboarded ? (
                  <div>
                    <p className="text-[13px] font-medium text-[var(--color-text-primary)]">{t('dashboard.placementPending')}</p>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--color-text-secondary)]">{t('dashboard.placementPendingBody')}</p>
                    <Link href="/welcome" className="mt-3 inline-flex">
                      <Button size="sm" className="text-xs">{t('dashboard.startWelcome')}</Button>
                    </Link>
                  </div>
                ) : (
                  <p className="text-[13px] text-[var(--color-text-secondary)]">{t('dashboard.placementPendingAlt')}</p>
                )}
                {r1Error && <R1Note className="mt-3">{t('dashboard.placementUnavailable')}</R1Note>}
              </div>

              <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-[var(--color-border)] pt-4 text-center sm:text-start">
                {[
                  { v: fmt(lessons.length), l: t('dashboard.lessons') },
                  { v: fmt(projects.length), l: t('dashboard.projects') },
                  { v: `${fmt(levelStats.pct)}%`, l: t('dashboard.level', { level: fmt(levelStats.level) }) },
                ].map((s) => (
                  <div key={s.l}>
                    <dt className="mt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-secondary)]">{s.l}</dt>
                    <dd className="font-display text-[20px] tabular-nums text-[var(--color-text-primary)]">{s.v}</dd>
                  </div>
                ))}
              </dl>
              <R1Note className="mt-3">{t('dashboard.xpNote')}</R1Note>
            </R1Section>
          </div>

          {/* ── Focus areas ──────────────────────────────────────────── */}
          <R1Section
            label={t('dashboard.focusAreas')}
            hint={welcome?.assessment
              ? t('dashboard.welcomeAssessment', { pct: fmt(welcome.assessment.score.pct) })
              : r1?.profile ? t('dashboard.fromProfile') : undefined}
          >
            <div className="grid gap-10 lg:grid-cols-2 lg:gap-12">
              <div>
                {welcome?.assessment ? (
                  <div>
                    <p className="border-t border-[var(--color-border)] pt-4 text-[13px] leading-relaxed text-[var(--color-text-primary)]">
                      {welcome.assessment.recommendation}
                    </p>
                    <p className="mt-3 text-xs text-[var(--color-text-secondary)]">
                      {welcome.assessment.strongSubjects.slice(0, 3).map((s) => t('dashboard.strong', { subject: s })).join('    ')}
                      {welcome.assessment.strongSubjects.length > 0 && welcome.assessment.weakSubjects.length > 0 && <span className="mx-2 text-[var(--color-border-emphasized)]">·</span>}
                      {welcome.assessment.weakSubjects.slice(0, 3).map((s) => t('dashboard.toReview', { subject: s })).join('    ')}
                    </p>
                  </div>
                ) : r1?.profile && Object.keys(r1.profile).length > 0 ? (
                  <div className="border-t border-[var(--color-border)] pt-4">
                    <Link href="/assessments" className="text-xs font-semibold text-[var(--color-text-accent)] underline-offset-4 hover:underline">
                      {t('dashboard.viewFullProfile')}
                    </Link>
                  </div>
                ) : (
                  <div className="border-t border-[var(--color-border)] py-6">
                    <p className="text-[13px] font-medium text-[var(--color-text-primary)]">{t('dashboard.noFocusAreas')}</p>
                    <p className="mt-1 max-w-md text-xs leading-relaxed text-[var(--color-text-secondary)]">{t('dashboard.noFocusAreasBody')}</p>
                    <Link href="/welcome" className="mt-3 inline-flex">
                      <Button size="sm" variant="outline" className="text-xs">{t('dashboard.openWelcome')}</Button>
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
          <R1Section label={t('dashboard.recentActivity')} hint={t('dashboard.latestFive')}>
            {recentActivity.length === 0 ? (
              <div className="border-t border-[var(--color-border)] py-6">
                <p className="text-[13px] font-medium text-[var(--color-text-primary)]">{t('dashboard.noRecentActivity')}</p>
                <p className="mt-1 text-xs text-[var(--color-text-secondary)]">{t('dashboard.noRecentActivityBody')}</p>
              </div>
            ) : (
              <div className="r1-table-scroll overflow-x-auto">
                <table className="w-full min-w-[560px] border-collapse text-start">
                  <thead>
                    <tr className="border-t-2 border-[var(--color-border-emphasized)]">
                      <th scope="col" className="w-24 py-2.5 pe-4 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]">{t('dashboard.time')}</th>
                      <th scope="col" className="py-2.5 pe-4 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]">{t('dashboard.activity')}</th>
                      <th scope="col" className="w-32 py-2.5 pe-4 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]">{t('common.subject')}</th>
                      <th scope="col" className="w-28 py-2.5 text-end text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]">{t('dashboard.result')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentActivity.map((e) => (
                      <tr key={e.id} className="border-t border-[var(--color-border)]">
                        <td className="py-3 pe-4 text-xs tabular-nums text-[var(--color-text-secondary)]">{formatTime(e.at, t, intl)}</td>
                        <td className="max-w-0 truncate py-3 pe-4 text-[13px] font-medium text-[var(--color-text-primary)]" title={e.label}>{e.label}</td>
                        <td className="py-3 pe-4 text-xs text-[var(--color-text-secondary)]">{e.subject}</td>
                        <td className="py-3 text-end text-xs font-semibold tabular-nums text-[var(--color-text-primary)]">{e.result}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </R1Section>

          {/* ── Next actions ─────────────────────────────────────────── */}
          <R1Section label={t('dashboard.nextActions')}>
            <ol>
              {nextActions.map((a, i) => (
                <li key={a.href} className="border-t border-[var(--color-border)] last:border-b">
                  <Link href={a.href} className="group flex items-center gap-4 py-3.5">
                    <R1Index n={i + 1} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-semibold text-[var(--color-text-primary)] group-hover:underline group-hover:underline-offset-4">
                        {a.title}
                      </span>
                      <span className="mt-0.5 block text-xs text-[var(--color-text-secondary)]">{a.desc}</span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-[var(--color-text-disabled)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--color-text-primary)]" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ol>
          </R1Section>

          {/* ── Secondary: community + projects ──────────────────────── */}
          <div className="grid gap-10 border-t border-[var(--color-border)] pt-6 sm:grid-cols-2 lg:gap-12">
<div>
                <div className="flex items-baseline justify-between">
                  <h2 className="r1-section-label text-[var(--color-text-secondary)]">{t('dashboard.community')}</h2>
                  <Link href="/community" className="text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]">{t('dashboard.open')}</Link>
                </div>
                <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[13px]">
                  {leaderboard.me ? (
                    <>
                      <span className="font-display text-[20px] tabular-nums text-[var(--color-text-primary)]">#{fmt(leaderboard.me.global_rank)}</span>
                      <span className="text-xs text-[var(--color-text-secondary)]">{t('dashboard.yourStanding', { xp: fmt(leaderboard.me.xp_total) })}</span>
                    </>
                  ) : (
                    <R1Note>{t('dashboard.leaderboardWarming')}</R1Note>
                  )}
                </div>
                {leaderboard.top.length > 0 && (
                  <ol className="mt-3 space-y-1.5">
                    {leaderboard.top.slice(0, 3).map((e) => (
                      <li key={e.user_id} className="flex items-baseline gap-3 text-[13px]">
                        <span className="w-5 shrink-0 text-[11px] tabular-nums text-[var(--color-text-secondary)]">#{fmt(e.global_rank)}</span>
                        <span className="min-w-0 flex-1 truncate text-[var(--color-text-primary)]">{e.display_name}</span>
                        <span className="text-[11px] tabular-nums text-[var(--color-text-secondary)]">{fmt(e.xp_total)} XP</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
              <div>
                <div className="flex items-baseline justify-between">
                  <h2 className="r1-section-label text-[var(--color-text-secondary)]">{t('dashboard.projectsSection')}</h2>
                  {projects.length > 0 && <Link href="/community" className="text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]">{t('dashboard.all')}</Link>}
                </div>
                {projects.length === 0 ? (
                  <R1Note className="mt-3">{t('dashboard.noProjectsYet')}</R1Note>
                ) : (
                  <ol className="mt-3 space-y-1.5">
                    {projects.slice(0, 3).map((p) => (
                      <li key={p.id} className="flex items-baseline gap-3 text-[13px]">
                        <span className="min-w-0 flex-1 truncate text-[var(--color-text-primary)]">{p.title}</span>
                        <span className="shrink-0 text-[11px] capitalize text-[var(--color-text-secondary)]">{p.status.replace('_', ' ')} · {formatRelative(p.updated_at, t, intl)}</span>
                      </li>
                    ))}
                  </ol>
                )}
                <div className="mt-3 flex items-center gap-4 text-xs text-[var(--color-text-secondary)]">
                  <span className="inline-flex items-center gap-1.5"><BookOpen className="h-3.5 w-3.5" aria-hidden="true" />{t('dashboard.lessons')} · {fmt(lessons.length)}</span>
                  <span className="inline-flex items-center gap-1.5"><FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />{t('dashboard.projects')} · {fmt(projects.length)}</span>
                  <span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" aria-hidden="true" />{fmt(levelStats.xp)} XP</span>
                </div>
              </div>
          </div>
        </>
      )}
    </div>
  );
}
