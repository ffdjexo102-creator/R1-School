'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Clapperboard,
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
import { useI18n, type TranslateFn } from '@/lib/i18n/provider';

/** The same separator the catalogue strings use, kept as one constant so a
 *  composed row can never disagree with a translated one. */
const SEP = ' \u00b7 ';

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

export default function TeacherDashboard() {
  const { user } = useAuth();
  const { t, intl, formatNumber } = useI18n();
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
      setError(err instanceof Error ? err.message : t('teacher.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [user, t]);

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
      if (!res.success) throw new Error(t('teacher.evalRejected'));
      setLevelUp(res);
      setEvaluatingId(null);
      setFeedback('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('teacher.evalFailed'));
    } finally {
      setEvalBusy(false);
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-24 text-center sm:px-6">
        <p className="r1-kicker text-slate-400">{t('app.name')}</p>
        <p className="r1-display mt-3 text-2xl text-slate-900 dark:text-white">{t('teacher.signInPrompt')}</p>
        <Link href="/auth/login" className="mt-6 inline-flex"><Button>{t('dashboard.signIn')}</Button></Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <R1Masthead
        kicker={t('teacher.kicker')}
        title={user.displayName}
        lede={t('teacher.lede')}
        meta={t('teacher.accountType')}
        action={
          <Link href="/profile">
            <Button variant="outline" size="sm" className="text-xs font-medium">{t('dashboard.viewProfile')}</Button>
          </Link>
        }
      />

      {error && <R1Error message={error} onRetry={() => { setLoading(true); load(); }} />}

      {levelUp && (
        <div className="border-t border-slate-200 py-4 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {t('teacher.evalSuccess', {
              xp: formatNumber(levelUp.new_xp),
              level: formatNumber(levelUp.new_level),
              name: '',
            }).trim()}
          </p>
        </div>
      )}

      {loading ? (
        <R1Loading label={t('r1.loading')} rows={4} />
      ) : (
        <Tabs value={tab} onValueChange={setTab} className="space-y-6">
          <TabsList className="flex-wrap h-auto w-full sm:w-auto r1-tab-scroll">
            <TabsTrigger value="overview">{t('teacher.overview')}</TabsTrigger>
            <TabsTrigger value="students">{t('teacher.students')}</TabsTrigger>
            <TabsTrigger value="community" className="gap-1.5">
              <MessageSquare className="h-3.5 w-3.5" /> {t('teacher.community')}
            </TabsTrigger>
            <TabsTrigger value="studio" className="gap-1.5">
              <Clapperboard className="h-3.5 w-3.5" /> {t('nav.r1tubeStudio')}
            </TabsTrigger>
          </TabsList>

          {/* ══════ OVERVIEW ══════ */}
          <TabsContent value="overview" className="space-y-10 mt-6">
            <R1Section
              label={t('progress.standing')}
              hint={`${formatNumber(stats.pending)} ${t('teacher.awaiting').toLowerCase()} ${SEP} ${formatNumber(stats.evaluatedCount)} ${t('teacher.evaluated').toLowerCase()}`}
            >
              <R1StatLedger
                stats={[
                  { v: formatNumber(stats.pending), l: t('teacher.awaiting') },
                  { v: formatNumber(stats.evaluatedCount), l: t('teacher.evaluated') },
                  { v: `+${formatNumber(stats.totalXpAwarded)}`, l: t('teacher.xp') },
                ]}
              />
              <R1Note className="mt-3">
                {t('teacher.activeStudents', { count: formatNumber(stats.activeStudents) })} {SEP}{' '}
                {t('teacher.liveNumbers')}
              </R1Note>
            </R1Section>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-10 lg:gap-12">
              {/* Evaluation Queue */}
              <R1Section
                label={t('teacher.evaluationQueue')}
                hint={t('teacher.submittedCount', { count: formatNumber(queue.length) })}
                className="lg:col-span-2"
              >
                <p className="mt-2 text-xs leading-relaxed text-slate-500">
                  {t('teacher.queueBlurb')}
                </p>
                  {queue.length === 0 ? (
                    <R1Empty
                      title={t('teacher.queueClear')}
                      body={t('teacher.queueClearBody')}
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
                                {student?.display_name || t('teacher.student')}
                                {p.submitted_at && ` ${SEP} ${t('teacher.submittedOn', { date: formatRelative(p.submitted_at, t, intl) })}`}
                                {` ${SEP} `}
                                <span className="capitalize">{p.status.replace('_', ' ')}</span>
                              </p>
                              {p.description && <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{p.description}</p>}
                            </div>
                            {evaluatingId !== p.id && (
                              <Button size="sm" className="shrink-0 text-xs font-semibold min-h-[44px] w-full sm:w-auto" onClick={() => setEvaluatingId(p.id)}>
                                {t('teacher.evaluate')}
                              </Button>
                            )}
                          </div>

                          {evaluatingId === p.id && (
                            <div className="mt-3 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                                {t('teacher.evaluate')} {SEP} {p.title}
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <R1Field label={t('teacher.scoreLabel')} htmlFor={`eval-score-${p.id}`} hint={t('teacher.scoreHint')}>
                                  <R1NumberInput id={`eval-score-${p.id}`} min={0} max={100} value={score} onChange={(e) => handleScoreChange(e.target.value)} className="h-8 text-xs" />
                                </R1Field>
                                <R1Field label={t('teacher.xpAwardedLabel')} hint={t('teacher.xpAwardedHint')}>
                                  <p className="flex h-8 items-center text-[13px] font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                                    +{formatNumber(computedXp)} XP
                                  </p>
                                </R1Field>
                              </div>
                              <R1Field label={t('teacher.feedbackLabel')} htmlFor={`eval-feedback-${p.id}`}>
                                <R1Textarea
                                  id={`eval-feedback-${p.id}`}
                                  rows={3}
                                  placeholder={t('teacher.feedbackPlaceholder')}
                                  value={feedback}
                                  onChange={(e) => setFeedback(e.target.value)}
                                  className="text-xs"
                                />
                              </R1Field>
                              <div className="flex gap-2 r1-form-actions">
                                <Button size="sm" className="gap-1.5 text-xs font-semibold min-h-[44px]" disabled={evalBusy} onClick={() => doEvaluate(p)}>
                                  {evalBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                                  {evalBusy ? t('teacher.evaluating') : t('teacher.saveEvaluation')}
                                </Button>
                                <Button size="sm" variant="ghost" className="text-xs font-semibold min-h-[44px]" disabled={evalBusy} onClick={() => setEvaluatingId(null)}>
                                  {t('common.cancel')}
                                </Button>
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
              <R1Section label={t('teacher.impact')} hint={t('teacher.liveNumbers')}>
                  <div className="border-t-2 border-slate-900 pt-5 dark:border-slate-100">
                    <p className="r1-display text-[22px] leading-tight tabular-nums text-slate-900 dark:text-white">
                      +{formatNumber(stats.totalXpAwarded)} XP
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {t('teacher.awardedAcross', { count: formatNumber(stats.evaluatedCount) })}
                    </p>
                    <div className="mt-4 space-y-3">
                      <p className="r1-section-label text-slate-400 dark:text-slate-500">{t('teacher.statusDistribution')}</p>
                      {Object.entries(statusDistribution).length === 0 ? (
                        <R1Empty title={t('teacher.noActivity')} />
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
                label={t('teacher.evaluatedProjects')}
                hint={t('teacher.completedCount', { count: formatNumber(evaluated.length) })}
                className="lg:col-span-2"
              >
                <p className="mt-2 text-xs leading-relaxed text-slate-500">{t('teacher.historyBlurb')}</p>
                  {evaluated.length === 0 ? (
                    <R1Empty
                      title={t('teacher.noHistory')}
                      body={t('teacher.noHistoryBody')}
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
                                  {student?.display_name || t('teacher.student')}
                                  {p.evaluated_at ? ` ${SEP} ${formatRelative(p.evaluated_at, t, intl)}` : ''}
                                </p>
                              </div>
                              <span className="shrink-0 text-end text-[11px] tabular-nums text-slate-500">
                                {p.evaluation_score ?? '—'}/100 {SEP} +{formatNumber(p.xp_awarded)} XP
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  )}
              </R1Section>

              {/* R1 Diagnostic review queue */}
              <R1Section label={t('teacher.reviewQueue')} hint={t('teacher.diagnostics')}>
                <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                  <R1ReviewQueue />
                </div>
              </R1Section>
            </div>
          </TabsContent>

          {/* ══════ STUDENTS ══════ */}
          <TabsContent value="students" className="mt-6">
            <R1Section
              label={t('teacher.students')}
              hint={t('teacher.underSupervision', { count: formatNumber(students.length) })}
            >
              <p className="mt-2 text-xs leading-relaxed text-slate-500">{t('teacher.studentsBlurb')}</p>
                  {students.length === 0 ? (
                    <R1Empty
                      title={t('teacher.noStudents')}
                      body={t('teacher.noStudentsBody')}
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
                              <p className="mt-0.5 text-xs text-slate-500">
                                {t('lessons.levelOf', { level: formatNumber(level) })} {SEP}{' '}
                                {formatNumber(xp)} XP {SEP} {t('progress.projects', { count: '' }).trim()}{' '}
                                {formatNumber(sProjects.length)}
                              </p>
                            </div>
                            <Link href={`/teacher/progression?userId=${profile!.id}`} className="ms-auto w-full sm:w-auto">
                              <Button variant="outline" size="sm" className="text-xs min-h-[44px] w-full sm:w-auto">
                                {t('teacher.progression')}
                              </Button>
                            </Link>
                          </div>
                          <div className="mt-3 max-w-md">
                            <R1Meter
                              value={pct}
                              label={t('progress.levelProgress', { level: formatNumber(profile!.current_level) })}
                              detail={`${formatNumber(pct)}%`}
                            />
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

          {/* ══════ STUDIO ══════ */}
          {/* Integration D — R1Tube Studio lives INSIDE the Teacher Dashboard
              tab strip; it keeps a single implementation at /teacher/r1tube
              and this tab is its desktop entry surface (no sidebar row). */}
          <TabsContent value="studio" className="mt-6">
            <R1Section label={t('nav.r1tubeStudio')} hint={t('r1studio.dash.lede')}>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link href="/teacher/r1tube">
                  <Button size="sm" className="gap-1.5">
                    <Clapperboard className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('teacher.openStudio')}
                  </Button>
                </Link>
                <Link href="/teacher/r1tube/upload">
                  <Button size="sm" variant="outline" className="gap-1.5">
                    {t('r1studio.dash.create')}
                  </Button>
                </Link>
              </div>
              {/* The Studio's own sections, one tap deeper than the CTA. */}
              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  { href: '/teacher/r1tube/content', label: t('r1studio.nav.content') },
                  { href: '/teacher/r1tube/playlists', label: t('r1studio.nav.playlists') },
                  { href: '/teacher/r1tube/comments', label: t('r1studio.nav.comments') },
                  { href: '/teacher/r1tube/analytics', label: t('r1studio.nav.analytics') },
                  { href: '/teacher/r1tube/channel', label: t('r1studio.nav.customization') },
                  { href: '/teacher/r1tube/settings', label: t('r1studio.nav.settings') },
                ].map((s) => (
                  <Link
                    key={s.href}
                    href={s.href}
                    className="group flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3 text-[13px] font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-200 dark:hover:border-slate-700 dark:hover:bg-slate-900"
                  >
                    <span className="truncate">{s.label}</span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-colors group-hover:text-slate-600 dark:group-hover:text-slate-300" aria-hidden="true" />
                  </Link>
                ))}
              </div>
            </R1Section>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
