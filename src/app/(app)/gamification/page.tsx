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
      <div className="mx-auto max-w-6xl px-4 py-24 text-center sm:px-6">
        <p className="r1-kicker text-slate-400">R1 University</p>
        <p className="r1-display mt-3 text-2xl text-slate-900 dark:text-white">Sign in to view your progress.</p>
        <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-slate-500">Your academic standing, projects, and momentum live here.</p>
        <Link href="/auth/login" className="mt-6 inline-flex">
          <Button>Sign in</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <R1Masthead
        kicker="R1 University · Academic standing"
        title="Progress"
        lede="Track your learning, projects, and academic momentum — a clear view of where you stand and what to focus on next."
        meta={
          !loading ? (
            <span>
              Level {levelStats.level} · {levelStats.xp.toLocaleString()} XP · Rank {myRank} · {leaderboard.length} peers · {projects.length} projects · {publishedCount} published
            </span>
          ) : undefined
        }
        action={
          <Button variant="outline" size="sm" className="hidden text-xs font-medium sm:inline-flex" onClick={() => { setLoading(true); load(); }} aria-label="Refresh progress">
            Refresh
          </Button>
        }
      />

      {error && <R1Error message={error} onRetry={() => { setLoading(true); load(); }} />}

      {!realMode && (
        <div className="border-t border-slate-200 py-4 dark:border-slate-800">
          <p className="text-xs text-slate-500">
            You are viewing a local preview — sign in to sync your progress and appear on the leaderboard.{' '}
            <Link href="/auth/login" className="font-semibold text-slate-900 underline-offset-4 hover:underline dark:text-slate-100">Sign in</Link>
          </p>
        </div>
      )}

      {/* Overview — Dashboard "Standing" subordinate ledger */}
      <R1Section label="Standing" hint={`${levelStats.xp.toLocaleString()} XP · Rank ${myRank} · ${projects.length} projects`}>
        {loading ? (
          <R1Loading label="Loading standing" rows={3} />
        ) : (
          <div className="border-t-2 border-slate-900 pt-5 dark:border-slate-100">
            <div className="grid gap-10 lg:grid-cols-2 lg:gap-12">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Level {levelStats.level}</p>
                <p className="r1-display mt-1.5 text-[22px] leading-tight text-slate-900 dark:text-white">
                  {levelStats.xp.toLocaleString()} XP total
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {myRankIndex >= 0 ? `Rank ${myRankIndex + 1} of ${leaderboard.length}` : 'Not ranked yet'} · {myRank}
                </p>
                <div className="mt-4 max-w-md">
                  <R1Meter value={levelStats.pct} label={`Level ${levelStats.level} progress`} detail={`${levelStats.pct}%`} />
                </div>
                <p className="mt-2 text-[11px] text-slate-500">{levelStats.needed.toLocaleString()} XP to Level {levelStats.level + 1} · {levelStats.into.toLocaleString()} XP in level</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                  {isTeacher ? 'To grade' : 'Projects'}
                </p>
                <p className="r1-display mt-1.5 text-[22px] leading-tight text-slate-900 dark:text-white">
                  {isTeacher ? pendingProjects.length : projects.length}{' '}
                  <span className="text-sm font-normal text-slate-500">{isTeacher ? 'pending' : 'total'}</span>
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {isTeacher ? `${gradedProjects.length} graded · ${projects.length} in scope` : `${publishedCount} published · ${projects.length - publishedCount} in progress`}
                </p>
                <div className="mt-4 max-w-md">
                  <R1Meter
                    value={projects.length > 0 ? Math.round((publishedCount / projects.length) * 100) : 0}
                    label="Published share"
                    detail={projects.length > 0 ? `${publishedCount}/${projects.length}` : '—'}
                  />
                </div>
                <p className="mt-2 text-[11px] text-slate-500">
                  +{xpLast7.toLocaleString()} XP last 7 days · {xpActivity.length} recent events
                </p>
              </div>
            </div>
            <R1StatLedger
              stats={[
                { v: `Level ${levelStats.level}`, l: `${levelStats.xp.toLocaleString()} XP` },
                { v: myRank, l: leaderboard.length > 0 ? `${leaderboard.length} learners` : 'Standing' },
                { v: String(isTeacher ? pendingProjects.length : projects.length), l: isTeacher ? 'To grade' : 'Projects' },
              ]}
            />
            <R1Note className="mt-3">
              {myEntry
                ? `You hold ${myEntry.xp_total.toLocaleString()} XP at Level ${myEntry.current_level}.`
                : 'Earn XP through lessons and projects to appear on the leaderboard.'}
            </R1Note>
          </div>
        )}
      </R1Section>

      {/* Main: Leaderboard + Projects */}
      <div className="grid gap-10 lg:grid-cols-5 lg:gap-12">
        {/* Leaderboard — primary */}
        <R1Section label="Leaderboard" hint="Ranked by earned XP" className="lg:col-span-3" action={<Button variant="ghost" size="sm" className="hidden text-xs font-medium sm:inline-flex" onClick={() => { setLoading(true); load(); }} aria-label="Refresh leaderboard">Refresh</Button>}>
          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <R1Note>Healthy academic competition — every learner ranked by earned XP. Teachers and admins are excluded.</R1Note>
            <div className="mt-3">
            {loading ? (
              <R1Loading label="Loading leaderboard" rows={5} />
            ) : leaderboard.length === 0 ? (
              <R1Empty title="No learners ranked yet." body="Complete lessons, quizzes, and projects to earn XP. Your progress will place you on this board." />
            ) : (
              <ol className="mt-1" aria-label="Leaderboard">
                {leaderboard.map((player, index) => {
                  const rank = index + 1;
                  const isMe = user ? player.user_id === user.id : false;
                  return (
                    <li key={player.user_id} className="border-t border-slate-200 last:border-b dark:border-slate-800">
                      <div className="flex items-center gap-4 py-3.5">
                        <R1Index n={rank} />
                        <UserAvatar
                          src={player.avatar_url}
                          name={player.display_name}
                          size="sm"
                          className="h-8 w-8 shrink-0 rounded-full border border-slate-200 dark:border-slate-700"
                          fallbackClassName={isMe ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-semibold text-slate-900 dark:text-slate-100">
                            {player.display_name}{isMe ? ' · You' : ''}
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-slate-500">Level {player.current_level} · @{player.username}</span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-[13px] font-semibold tabular-nums text-slate-900 dark:text-slate-100">{player.xp_total.toLocaleString()} XP</span>
                          <span className="mt-0.5 block text-[11px] tabular-nums text-slate-400">Level {player.current_level}</span>
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            {!loading && myRankIndex === -1 && leaderboard.length > 0 && (
              <R1Note className="mt-3">You are not yet ranked. Your current XP is {levelStats.xp.toLocaleString()}.</R1Note>
            )}
            </div>
          </div>
        </R1Section>

        {/* Projects — R1 ledger */}
        <R1Section
          label={isTeacher ? 'Grading' : 'Projects'}
          hint={`${projects.length} in scope`}
          className="lg:col-span-2"
        >
          <div className="border-t-2 border-slate-900 pt-5 dark:border-slate-100">
            <p className="text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
              {isTeacher ? 'Submissions to review and your grading history.' : 'Your submissions, their status, and feedback from evaluators.'}
            </p>
            {gradeNotice && (
              <p className="mt-3 border-t border-slate-200 pt-3 text-xs font-medium text-slate-700 dark:border-slate-800 dark:text-slate-300" role="status">
                {gradeNotice}
              </p>
            )}

            {loading ? (
              <R1Loading label="Loading projects" rows={3} />
            ) : (
              <>
                {isTeacher && (
                  <section aria-label="Awaiting grade" className="mt-5">
                    <h3 className="r1-section-label text-slate-400 dark:text-slate-500">Awaiting grade · {pendingProjects.length}</h3>
                    {pendingProjects.length === 0 ? (
                      <R1Empty title="All caught up." body="New student submissions will appear here. You will be notified when a project needs review." />
                    ) : (
                      <ol className="mt-1">
                        {pendingProjects.map((p) => (
                          <li key={p.id} className="border-t border-slate-200 py-4 last:border-b dark:border-slate-800">
                            <div className="flex items-baseline gap-3">
                              <p className="min-w-0 flex-1 truncate text-[14px] font-semibold text-slate-900 dark:text-slate-100">{p.title}</p>
                              <span className="shrink-0 text-[11px] capitalize text-slate-400">{STATUS_LABEL[p.status]}</span>
                            </div>
                            <p className="mt-0.5 truncate text-xs text-slate-500">
                              {p.student?.display_name || 'Student'} · submitted {formatRelative(p.submitted_at || p.created_at)}
                            </p>
                            {p.description && <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{p.description}</p>}
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              <label htmlFor={`grade-${p.id}`} className="text-xs font-semibold text-slate-700 dark:text-slate-300">Grade</label>
                              <R1NumberInput
                                id={`grade-${p.id}`}
                                min={0}
                                max={100}
                                inputMode="numeric"
                                value={gradeDrafts[p.id] ?? ''}
                                onChange={(e) => setGradeDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))}
                                placeholder="0–100"
                                className="h-8 w-24 text-xs"
                                aria-label={`Grade for ${p.title}`}
                              />
                              <span className="text-xs tabular-nums text-slate-500">/ 100</span>
                              <Button size="sm" className="ml-auto text-xs font-semibold" disabled={gradingBusy === p.id} onClick={() => saveGrade(p)} aria-label={`Save grade for ${p.title}`}>
                                {gradingBusy === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />}
                                {gradingBusy === p.id ? 'Saving…' : 'Save grade'}
                              </Button>
                            </div>
                            <R1Note className="mt-2">XP is awarded automatically: 1 XP per 10 points (e.g. 50 → 5 XP).</R1Note>
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                )}

                <section aria-label={isTeacher ? 'Graded' : 'My submissions'} className="mt-6">
                  <h3 className="r1-section-label text-slate-400 dark:text-slate-500">
                    {isTeacher ? `Graded · ${gradedProjects.length}` : `Submissions · ${projects.length}`}
                  </h3>
                  {projects.length === 0 ? (
                    <R1Empty
                      title={isTeacher ? 'No graded projects yet.' : 'No projects yet.'}
                      body={isTeacher ? 'Projects you grade will appear here with score and XP.' : 'Create and submit a project to begin your academic record.'}
                      action={!isTeacher ? (
                        <Link href="/dashboard" className="inline-flex">
                          <Button size="sm" variant="outline" className="text-xs">Go to dashboard</Button>
                        </Link>
                      ) : undefined}
                    />
                  ) : isTeacher ? (
                    <ol className="mt-1">
                      {gradedProjects.slice(0, 6).map((p) => (
                        <li key={p.id} className="border-t border-slate-200 py-3 last:border-b dark:border-slate-800">
                          <div className="flex items-baseline gap-3">
                            <p className="min-w-0 flex-1 truncate text-[14px] font-semibold text-slate-900 dark:text-slate-100">{p.title}</p>
                            <span className="shrink-0 text-[11px] tabular-nums text-slate-400">{p.evaluation_score ?? '—'}/100 · +{p.xp_awarded} XP</span>
                          </div>
                          <p className="mt-0.5 truncate text-xs text-slate-500">{p.student?.display_name || 'Student'} · graded {formatRelative(p.evaluated_at || p.created_at)}</p>
                          {p.evaluation_feedback && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{p.evaluation_feedback}</p>}
                        </li>
                      ))}
                      {gradedProjects.length === 0 && <R1Empty title="No graded items to show." />}
                    </ol>
                  ) : (
                    <ol className="mt-1">
                      {projects.slice(0, 6).map((p) => (
                        <li key={p.id} className="border-t border-slate-200 py-3 last:border-b dark:border-slate-800">
                          <div className="flex items-baseline gap-3">
                            <p className="min-w-0 flex-1 truncate text-[14px] font-semibold text-slate-900 dark:text-slate-100">{p.title}</p>
                            <span className="shrink-0 text-[11px] capitalize text-slate-400">{STATUS_LABEL[p.status]}</span>
                          </div>
                          {p.description && <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{p.description}</p>}
                          <p className="mt-1 text-[11px] tabular-nums text-slate-500">
                            {p.evaluated_at ? (
                              <>{p.evaluation_score ?? '—'}/100 · +{p.xp_awarded} XP · graded {formatRelative(p.evaluated_at)}</>
                            ) : p.submitted_at ? (
                              <>Submitted {formatRelative(p.submitted_at)}</>
                            ) : (
                              <>Draft — not submitted</>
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
        label="Academic milestones"
        hint="Derived from your actual activity"
      >
        {loading ? (
          <R1Loading label="Loading milestones" rows={3} />
        ) : (
          <div className="border-t-2 border-slate-900 pt-5 dark:border-slate-100">
            <div className="grid gap-10 lg:grid-cols-3 lg:gap-12">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Level reached</p>
                <p className="mt-1 text-[14px] font-semibold text-slate-900 dark:text-slate-100">Level {levelStats.level}</p>
                <div className="mt-3 max-w-xs">
                  <R1Meter value={levelStats.pct} label="Level milestone" detail={`${levelStats.pct}%`} />
                </div>
                <p className="mt-2 text-[11px] text-slate-500">{levelStats.pct}% into this level · {levelStats.needed.toLocaleString()} XP to next</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Published work</p>
                <p className="mt-1 text-[14px] font-semibold text-slate-900 dark:text-slate-100">{publishedCount} {publishedCount === 1 ? 'project' : 'projects'}</p>
                <div className="mt-3 max-w-xs">
                  <R1Meter
                    value={Math.min(100, publishedCount * 20)}
                    label="Publication record"
                    detail={publishedCount > 0 ? `${publishedCount} published` : '—'}
                  />
                </div>
                <p className="mt-2 text-[11px] text-slate-500">
                  {publishedCount > 0 ? 'Your published projects count toward academic standing.' : 'Publish a project to earn your first academic milestone.'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Consistency</p>
                <p className="mt-1 text-[14px] font-semibold text-slate-900 dark:text-slate-100">{xpLast7 > 0 ? `${xpLast7.toLocaleString()} XP` : 'Building habit'}</p>
                <p className="mt-2 text-[11px] text-slate-500">
                  {xpActivity.length > 0 ? `Last activity ${formatRelative(xpActivity[0].created_at)} · ${xpActivity.length} events` : 'Recent activity will appear here as you learn.'}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">{leaderboard.length > 0 ? `Among ${leaderboard.length} learners` : 'Leaderboard growing'}</p>
              </div>
            </div>
          </div>
        )}
        {!loading && xpActivity.length > 0 && (
          <div className="mt-8">
            <h4 className="r1-section-label text-slate-400 dark:text-slate-500">Recent activity</h4>
            <ol className="mt-1" aria-label="Recent XP activity">
              {xpActivity.slice(0, 5).map((a, i) => (
                <li key={a.id} className="border-t border-slate-200 last:border-b dark:border-slate-800">
                  <div className="flex items-baseline gap-4 py-3">
                    <R1Index n={i + 1} />
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-slate-800 dark:text-slate-200">{a.description || a.source_type.replace(/_/g, ' ')}</span>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">+{a.amount} XP</span>
                    <span className="hidden w-20 shrink-0 text-right text-[11px] tabular-nums text-slate-400 sm:block">{formatRelative(a.created_at)}</span>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}
      </R1Section>

      <R1Note className="text-center">
        Progress reflects real academic work — lessons, projects, and evaluations. No automation or AI ranking is advertised here.
      </R1Note>
    </div>
  );
}
