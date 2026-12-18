'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { R1Masthead, R1Section, R1Meter, R1Note, R1Index, R1Empty, R1Loading, R1Error, R1StatLedger } from '@/components/r1/R1';
import { R1NumberInput } from '@/components/r1/R1Forms';

import { useAuth } from '@/context/AuthContext';
import { useChat } from '@/context/ChatContext';
import { UserAvatar } from '@/components/ui/UserAvatar';
import {
  getGlobalLeaderboard,
  getMyLeaderboardEntry,
  getLeaderboardCount,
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
import { displayRank, isRankedEntry, LEADERBOARD_TOP_N, takeTopRanked } from '@/lib/leaderboard';
import { useI18n, type TranslateFn, type MessageKey } from '@/lib/i18n/provider';

/** Project status → catalogue key. `ProjectStatus` itself is never translated. */
const STATUS_LABEL_KEY: Record<ProjectStatus, MessageKey> = {
  draft: 'progress.draft',
  submitted: 'progress.submitted',
  under_review: 'progress.underReview',
  published: 'progress.published',
  rejected: 'progress.rejected',
};

function formatRelative(iso: string, t: TranslateFn, intl: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  const n = (v: number) => {
    try {
      return new Intl.NumberFormat(intl).format(v);
    } catch {
      return String(v);
    }
  };
  if (mins < 1) return t('time.justNow');
  if (mins < 60) return t('time.minutesAgo', { n: n(mins) });
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return t('time.hoursAgo', { n: n(hrs) });
  const days = Math.floor(hrs / 24);
  if (days < 7) return t('time.daysAgo', { n: n(days) });
  return new Date(iso).toLocaleDateString(intl, { month: 'short', day: 'numeric' });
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
  const { t, intl, formatNumber } = useI18n();

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myEntry, setMyEntry] = useState<LeaderboardEntry | null>(null);
  const [learnerCount, setLearnerCount] = useState(0);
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
      // The visible board is the top 5 only (small, cheap query). The
      // learner's own row and the total count arrive separately so "Rank #x
      // of N" stays truthful even outside the top 5.
      const [proj, lb, mine, total, prof, xp] = await Promise.allSettled([
        isTeacher ? getTeacherProjects() : getMyProjects(user.id),
        getGlobalLeaderboard(LEADERBOARD_TOP_N),
        getMyLeaderboardEntry(user.id),
        getLeaderboardCount(),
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
      if (lb.status === 'fulfilled') setLeaderboard(takeTopRanked(lb.value));
      if (mine.status === 'fulfilled') setMyEntry(mine.value);
      if (total.status === 'fulfilled') setLearnerCount(total.value);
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

  // Visible board is the top 5 only. The learner's own row (`myEntry`,
  // fetched separately) carries the truthful dense rank wherever they sit;
  // the board row is a fallback for the moment before it loads.
  const boardEntry = user ? (leaderboard.find((e) => e.user_id === user.id) ?? null) : null;
  const effectiveEntry = myEntry ?? boardEntry;
  // Ranked-ness (not board membership) drives every "Rank #x" display: a
  // 0-XP learner shares the bottom dense rank without having earned it, so
  // they render as unranked everywhere instead of flashing a numeric rank
  // next to "not yet ranked".
  const rankedEntry = isRankedEntry(effectiveEntry) ? effectiveEntry : null;
  const myRank = rankedEntry ? `#${rankedEntry.global_rank}` : '—';
  const totalLearners = learnerCount > 0 ? learnerCount : leaderboard.length;

  const saveGrade = async (p: TeacherProjectRow) => {
    const raw = gradeDrafts[p.id];
    const score = Number(raw);
    if (!Number.isInteger(score) || score < 0 || score > 100) {
      setGradeNotice(t('progress.gradeNoticeEnter'));
      return;
    }
    setGradingBusy(p.id);
    setGradeNotice('');
    try {
      const res = await evaluateProject(p.id, score, '', 0);
      if (!res.success) {
        setGradeNotice(t('progress.gradeNoticeAlready'));
      } else {
        setGradeNotice(
          t('progress.gradeNoticeSaved', {
            score: formatNumber(score),
            xp: formatNumber(res.new_xp),
            leveled: res.leveled_up ? t('progress.leveledUp', { level: formatNumber(res.new_level) }) : '',
          }),
        );
        setGradeDrafts((prev) => ({ ...prev, [p.id]: undefined }));
      }
      await load();
    } catch (err) {
      setGradeNotice(err instanceof Error ? err.message : t('progress.gradeNoticeFailed'));
    } finally {
      setGradingBusy(null);
    }
  };

  const pendingProjects = projects.filter((p) => !p.evaluated_at);
  const gradedProjects = projects.filter((p) => !!p.evaluated_at);
  const publishedCount = projects.filter((p) => p.status === 'published').length;

  if (!user) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-24 text-center sm:px-6">
        <p className="r1-kicker text-[var(--color-text-secondary)]">{t('app.name')}</p>
        <p className="r1-display mt-3 text-2xl text-[var(--color-text-primary)]">{t('progress.signInPrompt')}</p>
        <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[var(--color-text-secondary)]">{t('progress.signInBody')}</p>
        <Link href="/auth/login" className="mt-6 inline-flex">
          <Button>{t('dashboard.signIn')}</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <R1Masthead
        kicker={t('progress.kicker')}
        title={t('progress.title')}
        lede={t('progress.lede')}
        meta={
          !loading ? (
            <span>
              {t('progress.levelReached', { level: formatNumber(levelStats.level) })} ·{' '}
              {formatNumber(levelStats.xp)} XP · {t('progress.rankOf', { rank: myRank, total: formatNumber(totalLearners) })} ·{' '}
              {t('progress.projects')} {formatNumber(projects.length)} ·{' '}
              {formatNumber(publishedCount)} {t('progress.published').toLowerCase()}
            </span>
          ) : undefined
        }
        action={
          <Button
            variant="outline"
            size="sm"
            className="hidden text-xs font-medium sm:inline-flex"
            onClick={() => { setLoading(true); load(); }}
            aria-label={t('progress.refreshProgress')}
          >
            {t('progress.refresh')}
          </Button>
        }
      />

      {error && <R1Error message={error} onRetry={() => { setLoading(true); load(); }} />}

      {!realMode && (
        <div className="border-t border-[var(--color-border)] py-4">
          <p className="text-xs text-[var(--color-text-secondary)]">
            {t('progress.localPreview')}{' '}
            <Link href="/auth/login" className="font-semibold text-[var(--color-text-accent)] underline-offset-4 hover:underline">{t('progress.signInLink')}</Link>
          </p>
        </div>
      )}

      {/* Overview — Dashboard "Standing" subordinate ledger */}
      <R1Section
        label={t('progress.standing')}
        hint={t('progress.xpRankProjects', {
          xp: formatNumber(levelStats.xp),
          rank: myRank,
          projects: formatNumber(projects.length),
        })}
      >
        {loading ? (
          <R1Loading label={t('r1.loading')} rows={3} />
        ) : (
          <div className="border-t-2 border-[var(--color-border-emphasized)] pt-5">
            <div className="grid gap-10 lg:grid-cols-2 lg:gap-12">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]">{t('progress.levelReached', { level: formatNumber(levelStats.level) })}</p>
                <p className="r1-display mt-1.5 text-[22px] leading-tight text-[var(--color-text-primary)]">
                  {t('progress.xpTotal', { xp: formatNumber(levelStats.xp) })}
                </p>
                <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
                  {rankedEntry
                    ? t('progress.rankOf', { rank: formatNumber(rankedEntry.global_rank), total: formatNumber(totalLearners) })
                    : t('progress.notRanked')}
                </p>
                <div className="mt-4 max-w-md">
                  <R1Meter
                    value={levelStats.pct}
                    label={t('progress.levelProgress', { level: formatNumber(levelStats.level) })}
                    detail={`${formatNumber(levelStats.pct)}%`}
                  />
                </div>
                <p className="mt-2 text-[11px] text-[var(--color-text-secondary)]">
                  {t('progress.xpToNext', {
                    needed: formatNumber(levelStats.needed),
                    level: formatNumber(levelStats.level + 1),
                    into: formatNumber(levelStats.into),
                  })}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]">
                  {isTeacher ? t('progress.toGrade') : t('progress.projects')}
                </p>
                <p className="r1-display mt-1.5 text-[22px] leading-tight text-[var(--color-text-primary)]">
                  {formatNumber(isTeacher ? pendingProjects.length : projects.length)}{' '}
                  <span className="text-sm font-normal text-[var(--color-text-secondary)]">
                    {isTeacher ? t('progress.pending') : t('progress.total')}
                  </span>
                </p>
                <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
                  {isTeacher
                    ? t('progress.gradedInScope', {
                        graded: formatNumber(gradedProjects.length),
                        total: formatNumber(projects.length),
                      })
                    : t('progress.publishedInProgress', {
                        published: formatNumber(publishedCount),
                        total: formatNumber(projects.length - publishedCount),
                      })}
                </p>
                <div className="mt-4 max-w-md">
                  <R1Meter
                    value={projects.length > 0 ? Math.round((publishedCount / projects.length) * 100) : 0}
                    label={t('progress.publishedShare')}
                    detail={projects.length > 0 ? `${formatNumber(publishedCount)}/${formatNumber(projects.length)}` : '—'}
                  />
                </div>
                <p className="mt-2 text-[11px] text-[var(--color-text-secondary)]">
                  {t('progress.xpLast7', {
                    xp: formatNumber(xpLast7),
                    count: formatNumber(xpActivity.length),
                  })}
                </p>
              </div>
            </div>
            <R1StatLedger
              stats={[
                { v: t('progress.levelReached', { level: formatNumber(levelStats.level) }), l: `${formatNumber(levelStats.xp)} XP` },
                { v: myRank, l: totalLearners > 0 ? t('progress.learners', { count: formatNumber(totalLearners) }) : t('progress.standing') },
                { v: formatNumber(isTeacher ? pendingProjects.length : projects.length), l: isTeacher ? t('progress.toGrade') : t('progress.projects') },
              ]}
            />
            <R1Note className="mt-3">
              {rankedEntry
                ? t('progress.holdXp', {
                    xp: formatNumber(rankedEntry.xp_total),
                    level: formatNumber(rankedEntry.current_level),
                  })
                : t('progress.earnXp')}
            </R1Note>
          </div>
        )}
      </R1Section>

      {/* Main: Leaderboard + Projects */}
      <div className="grid gap-10 lg:grid-cols-5 lg:gap-12">
        {/* Leaderboard — primary (visible board: top 5 only) */}
        <R1Section
          label={t('progress.leaderboard')}
          hint={t('progress.topFiveHint')}
          className="lg:col-span-3"
          action={
            <Button
              variant="ghost"
              size="sm"
              className="hidden text-xs font-medium sm:inline-flex"
              onClick={() => { setLoading(true); load(); }}
              aria-label={t('progress.refreshLeaderboard')}
            >
              {t('progress.refresh')}
            </Button>
          }
        >
          <div className="border-t border-[var(--color-border)] pt-4">
            <R1Note>{t('progress.leaderboardNote')}</R1Note>
            <div className="mt-3">
            {loading ? (
              <R1Loading label={t('r1.loading')} rows={5} />
            ) : leaderboard.length === 0 ? (
              <R1Empty title={t('progress.noLearners')} body={t('progress.noLearnersBody')} />
            ) : (
              <ol className="mt-1" aria-label={t('progress.leaderboard')}>
                {leaderboard.map((player) => {
                  // Dense rank from the view: tied learners share one number.
                  const rank = displayRank(player);
                  const isMe = user ? player.user_id === user.id : false;
                  return (
                    <li key={player.user_id} className="border-t border-[var(--color-border)] last:border-b">
                      <div className="flex items-center gap-4 py-3.5">
                        <R1Index n={rank} />
                        <UserAvatar
                          src={player.avatar_url}
                          name={player.display_name}
                          size="sm"
                          className="h-8 w-8 shrink-0 rounded-full border border-[var(--color-border)]"
                          fallbackClassName={isMe ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)]' : 'bg-[var(--color-background-surface)] text-[var(--color-text-secondary)]'}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-semibold text-[var(--color-text-primary)]">
                            {player.display_name}{isMe ? t('progress.youSuffix') : ''}
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-[var(--color-text-secondary)]">
                            {t('progress.levelReached', { level: formatNumber(player.current_level) })} · @{player.username}
                          </span>
                        </span>
                        <span className="shrink-0 text-end">
                          <span className="block text-[13px] font-semibold tabular-nums text-[var(--color-text-primary)]">{formatNumber(player.xp_total)} XP</span>
                          <span className="mt-0.5 block text-[11px] tabular-nums text-[var(--color-text-secondary)]">
                            {t('progress.levelReached', { level: formatNumber(player.current_level) })}
                          </span>
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            {!loading && !rankedEntry && leaderboard.length > 0 && (
              <R1Note className="mt-3">{t('progress.notRankedNote', { xp: formatNumber(levelStats.xp) })}</R1Note>
            )}
            </div>
          </div>
        </R1Section>

        {/* Projects — R1 ledger */}
        <R1Section
          label={isTeacher ? t('progress.grading') : t('progress.projects')}
          hint={t('progress.inScope', { count: formatNumber(projects.length) })}
          className="lg:col-span-2"
        >
          <div className="border-t-2 border-[var(--color-border-emphasized)] pt-5">
            <p className="text-[13px] leading-relaxed text-[var(--color-text-secondary)]">
              {isTeacher ? t('progress.submissionsToReview') : t('progress.yourSubmissions')}
            </p>
            {gradeNotice && (
              <p className="mt-3 border-t border-[var(--color-border)] pt-3 text-xs font-medium text-[var(--color-text-primary)]" role="status">
                {gradeNotice}
              </p>
            )}

            {loading ? (
              <R1Loading label={t('r1.loading')} rows={3} />
            ) : (
              <>
                {isTeacher && (
                  <section aria-label={t('progress.toGrade')} className="mt-5">
                    <h3 className="r1-section-label text-[var(--color-text-secondary)]">
                      {t('progress.awaitingGrade', { count: formatNumber(pendingProjects.length) })}
                    </h3>
                    {pendingProjects.length === 0 ? (
                      <R1Empty title={t('progress.allCaughtUp')} body={t('progress.allCaughtUpBody')} />
                    ) : (
                      <ol className="mt-1">
                        {pendingProjects.map((p) => (
                          <li key={p.id} className="border-t border-[var(--color-border)] py-4 last:border-b">
                            <div className="flex items-baseline gap-3">
                              <p className="min-w-0 flex-1 truncate text-[14px] font-semibold text-[var(--color-text-primary)]">{p.title}</p>
                              <span className="shrink-0 text-[11px] capitalize text-[var(--color-text-secondary)]">{t(STATUS_LABEL_KEY[p.status])}</span>
                            </div>
                            <p className="mt-0.5 truncate text-xs text-[var(--color-text-secondary)]">
                              {p.student?.display_name || t('community.student')} ·{' '}
                              {t('progress.submittedOn', { date: formatRelative(p.submitted_at || p.created_at, t, intl) })}
                            </p>
                            {p.description && <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--color-text-secondary)]">{p.description}</p>}
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              <label htmlFor={`grade-${p.id}`} className="text-xs font-semibold text-[var(--color-text-primary)]">{t('progress.grade')}</label>
                              <R1NumberInput
                                id={`grade-${p.id}`}
                                min={0}
                                max={100}
                                inputMode="numeric"
                                value={gradeDrafts[p.id] ?? ''}
                                onChange={(e) => setGradeDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))}
                                placeholder={t('progress.gradeRange')}
                                className="h-8 w-24 text-xs"
                                aria-label={t('progress.gradeFor', { title: p.title })}
                              />
                              <span className="text-xs tabular-nums text-[var(--color-text-secondary)]">{t('progress.perHundred')}</span>
                              <Button
                                size="sm"
                                className="ms-auto text-xs font-semibold"
                                disabled={gradingBusy === p.id}
                                onClick={() => saveGrade(p)}
                                aria-label={t('progress.saveGradeFor', { title: p.title })}
                              >
                                {gradingBusy === p.id
                                  ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                                  : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />}
                                {gradingBusy === p.id ? t('progress.saving') : t('progress.saveGrade')}
                              </Button>
                            </div>
                            <R1Note className="mt-2">{t('progress.xpAuto')}</R1Note>
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                )}

                <section aria-label={isTeacher ? t('progress.graded') : t('progress.submissions')} className="mt-6">
                  <h3 className="r1-section-label text-[var(--color-text-secondary)]">
                    {isTeacher
                      ? t('progress.graded', { count: formatNumber(gradedProjects.length) })
                      : t('progress.submissions', { count: formatNumber(projects.length) })}
                  </h3>
                  {projects.length === 0 ? (
                    <R1Empty
                      title={isTeacher ? t('progress.noGraded') : t('progress.noProjects')}
                      body={isTeacher ? t('progress.noGradedBody') : t('progress.noProjectsBody')}
                      action={!isTeacher ? (
                        <Link href="/dashboard" className="inline-flex">
                          <Button size="sm" variant="outline" className="text-xs">{t('progress.goToDashboard')}</Button>
                        </Link>
                      ) : undefined}
                    />
                  ) : isTeacher ? (
                    <ol className="mt-1">
                      {gradedProjects.slice(0, 6).map((p) => (
                        <li key={p.id} className="border-t border-[var(--color-border)] py-3 last:border-b">
                          <div className="flex items-baseline gap-3">
                            <p className="min-w-0 flex-1 truncate text-[14px] font-semibold text-[var(--color-text-primary)]">{p.title}</p>
                            <span className="shrink-0 text-[11px] tabular-nums text-[var(--color-text-secondary)]">
                              {p.evaluation_score ?? '—'}{t('progress.perHundred')} · +{formatNumber(p.xp_awarded)} XP
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-xs text-[var(--color-text-secondary)]">
                            {p.student?.display_name || t('community.student')} ·{' '}
                            {t('progress.gradedOn', { date: formatRelative(p.evaluated_at || p.created_at, t, intl) })}
                          </p>
                          {p.evaluation_feedback && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--color-text-secondary)]">{p.evaluation_feedback}</p>}
                        </li>
                      ))}
                      {gradedProjects.length === 0 && <R1Empty title={t('progress.noGradedItems')} />}
                    </ol>
                  ) : (
                    <ol className="mt-1">
                      {projects.slice(0, 6).map((p) => (
                        <li key={p.id} className="border-t border-[var(--color-border)] py-3 last:border-b">
                          <div className="flex items-baseline gap-3">
                            <p className="min-w-0 flex-1 truncate text-[14px] font-semibold text-[var(--color-text-primary)]">{p.title}</p>
                            <span className="shrink-0 text-[11px] capitalize text-[var(--color-text-secondary)]">{t(STATUS_LABEL_KEY[p.status])}</span>
                          </div>
                          {p.description && <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[var(--color-text-secondary)]">{p.description}</p>}
                          <p className="mt-1 text-[11px] tabular-nums text-[var(--color-text-secondary)]">
                            {p.evaluated_at ? (
                              <>
                                {p.evaluation_score ?? '—'}{t('progress.perHundred')} · +{formatNumber(p.xp_awarded)} XP ·{' '}
                                {t('progress.gradedOn', { date: formatRelative(p.evaluated_at, t, intl) })}
                              </>
                            ) : p.submitted_at ? (
                              <>{t('progress.submittedOn', { date: formatRelative(p.submitted_at, t, intl) })}</>
                            ) : (
                              <>{t('progress.draftNotSubmitted')}</>
                            )}
                          </p>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              </>
            )}
          </div>
        </R1Section>
      </div>

      {/* Milestones / Recent activity — Dashboard ledger language */}
      <R1Section
        label={t('progress.milestones')}
        hint={t('progress.milestonesHint')}
      >
        {loading ? (
          <R1Loading label={t('r1.loading')} rows={3} />
        ) : (
          <div className="border-t-2 border-[var(--color-border-emphasized)] pt-5">
            <div className="grid gap-10 lg:grid-cols-3 lg:gap-12">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]">{t('progress.levelReached', { level: formatNumber(levelStats.level) })}</p>
                <p className="mt-1 text-[14px] font-semibold text-[var(--color-text-primary)]">{t('progress.levelReached', { level: formatNumber(levelStats.level) })}</p>
                <div className="mt-3 max-w-xs">
                  <R1Meter
                    value={levelStats.pct}
                    label={t('progress.levelMilestone')}
                    detail={`${formatNumber(levelStats.pct)}%`}
                  />
                </div>
                <p className="mt-2 text-[11px] text-[var(--color-text-secondary)]">
                  {t('progress.intoLevel', {
                    pct: formatNumber(levelStats.pct),
                    needed: formatNumber(levelStats.needed),
                  })}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]">{t('progress.publishedWork')}</p>
                <p className="mt-1 text-[14px] font-semibold text-[var(--color-text-primary)]">
                  {formatNumber(publishedCount)}{' '}
                  {t('progress.projects').toLowerCase()}
                </p>
                <div className="mt-3 max-w-xs">
                  <R1Meter
                    value={Math.min(100, publishedCount * 20)}
                    label={t('progress.publicationRecord')}
                    detail={publishedCount > 0 ? t('progress.publishedCount', { count: formatNumber(publishedCount) }) : '—'}
                  />
                </div>
                <p className="mt-2 text-[11px] text-[var(--color-text-secondary)]">
                  {publishedCount > 0 ? t('progress.publishedNote') : t('progress.publishFirst')}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]">{t('progress.consistency')}</p>
                <p className="mt-1 text-[14px] font-semibold text-[var(--color-text-primary)]">
                  {xpLast7 > 0 ? `${formatNumber(xpLast7)} XP` : t('progress.buildingHabit')}
                </p>
                <p className="mt-2 text-[11px] text-[var(--color-text-secondary)]">
                  {xpActivity.length > 0
                    ? t('progress.lastActivity', {
                        date: formatRelative(xpActivity[0].created_at, t, intl),
                        count: formatNumber(xpActivity.length),
                      })
                    : t('progress.recentActivityNote')}
                </p>
                <p className="mt-1 text-[11px] text-[var(--color-text-secondary)]">
                  {totalLearners > 0
                    ? t('progress.learners', { count: formatNumber(totalLearners) })
                    : t('progress.leaderboardGrowing')}
                </p>
              </div>
            </div>
          </div>
        )}
        {!loading && xpActivity.length > 0 && (
          <div className="mt-8">
            <h4 className="r1-section-label text-[var(--color-text-secondary)]">{t('progress.recentActivity')}</h4>
            <ol className="mt-1" aria-label={t('progress.recentXp')}>
              {xpActivity.slice(0, 5).map((a, i) => (
                <li key={a.id} className="border-t border-[var(--color-border)] last:border-b">
                  <div className="flex items-baseline gap-4 py-3">
                    <R1Index n={i + 1} />
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--color-text-primary)]">{a.description || a.source_type.replace(/_/g, ' ')}</span>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-[var(--color-text-primary)]">+{formatNumber(a.amount)} XP</span>
                    <span className="hidden w-20 shrink-0 text-end text-[11px] tabular-nums text-[var(--color-text-secondary)] sm:block">{formatRelative(a.created_at, t, intl)}</span>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}
      </R1Section>

      <R1Note className="text-center">
        {t('progress.progressNote')}
      </R1Note>
    </div>
  );
}
