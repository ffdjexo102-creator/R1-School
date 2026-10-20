'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Loader2,
  CheckCircle2,
  XCircle,
  Search,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { R1Masthead, R1Section, R1Meter, R1Note, R1Empty, R1Loading, R1Error, R1Index, R1StatLedger } from '@/components/r1/R1';
import { R1Textarea } from '@/components/r1/R1Forms';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import UserManagement from '@/components/admin/UserManagement';
import R1ReviewQueue from '@/components/review/R1ReviewQueue';
import AdminCommunityModeration from '@/components/admin/AdminCommunityModeration';
import AdminAIProviders from '@/components/admin/AdminAIProviders';
import AdminPromotions from '@/components/admin/AdminPromotions';
import AdminLaunchAccess from '@/components/admin/AdminLaunchAccess';
import AdminR1Tube from '@/components/admin/AdminR1Tube';
import { useAuth } from '@/context/AuthContext';
import { UserAvatar } from '@/components/ui/UserAvatar';
import {
  getUsersWithRoles, getAllProjectsAdmin, getPublicationQueue,
  markProjectUnderReview, reviewPublication,
  getAllProfiles, type ProjectRow,
  type AdminUserWithRoles, type SocialProfile,
} from '@/lib/supabase/social';
import {
  getTeacherCommunityStats, getOpenReportsCount,
  type TeacherCommunityStats,
} from '@/lib/community/api';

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

export default function AdminDashboard() {
  const { user } = useAuth();
  const [tab, setTab] = useState('overview');

  const [users, setUsers] = useState<AdminUserWithRoles[]>([]);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [queue, setQueue] = useState<ProjectRow[]>([]);
  const [profiles, setProfiles] = useState<SocialProfile[]>([]);
  const [communityStats, setCommunityStats] = useState<TeacherCommunityStats | null>(null);
  const [openReports, setOpenReports] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [busy, setBusy] = useState('');
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [u, p, q, pr] = await Promise.all([
        getUsersWithRoles(),
        getAllProjectsAdmin(),
        getPublicationQueue(),
        getAllProfiles(),
      ]);
      setUsers(u);
      setProjects(p);
      setQueue(q);
      setProfiles(pr);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load the admin dashboard.');
    } finally {
      setLoading(false);
    }
    // Community numbers are supplementary — never block the dashboard.
    try {
      setCommunityStats(await getTeacherCommunityStats());
    } catch { /* honest empty state */ }
    try {
      setOpenReports(await getOpenReportsCount());
    } catch { /* honest zero */ }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const profileOf = useCallback(
    (id: string) => profiles.find((x) => x.id === id),
    [profiles]
  );

  const stats = useMemo(() => {
    const students = users.filter((u) => u.roles.includes('student'));
    const teachers = users.filter((u) => u.roles.includes('teacher'));
    const admins = users.filter((u) => u.roles.includes('admin'));
    const byStatus: Record<string, number> = {};
    projects.forEach((p) => {
      byStatus[p.status] = (byStatus[p.status] ?? 0) + 1;
    });
    return {
      totalUsers: users.length,
      students: students.length,
      teachers: teachers.length,
      admins: admins.length,
      totalProjects: projects.length,
      pendingPublications: queue.length,
      published: byStatus.published ?? 0,
      evaluated: projects.filter((p) => p.evaluated_at).length,
      rejected: byStatus.rejected ?? 0,
      drafts: byStatus.draft ?? 0,
      byStatus,
    };
  }, [users, projects, queue]);

  const platformActivity = useMemo(() => {
    const events: { id: string; at: string; kind: string; label: string }[] = [];
    projects.forEach((p) => {
      if (p.submitted_at) events.push({ id: `sub_${p.id}`, at: p.submitted_at, kind: 'submit', label: `${profileOf(p.student_id)?.display_name || 'Student'} submitted “${p.title}” for publication` });
      if (p.published_at) events.push({ id: `pub_${p.id}`, at: p.published_at, kind: 'pub', label: `“${p.title}” was published to Gamification` });
      if (p.evaluated_at) events.push({ id: `ev_${p.id}`, at: p.evaluated_at, kind: 'eval', label: `“${p.title}” evaluated ${p.evaluation_score}/100 (+${p.xp_awarded} XP)` });
    });
    return events.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10);
  }, [projects, profileOf]);

  const runAction = async (action: string, fn: () => Promise<unknown>, successText: string) => {
    setBusy(action);
    setError('');
    setSuccessMsg('');
    try {
      await fn();
      setSuccessMsg(successText);
      await load();
      window.setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy('');
    }
  };

  const doMarkReview = (id: string) =>
    runAction(`rev_${id}`, () => markProjectUnderReview(id), 'Project moved to under review.');

  const doApprove = (id: string) =>
    runAction(`app_${id}`, () => reviewPublication(id, true), 'Project published to Gamification.');

  const doReject = (id: string) => {
    if (!rejectReason.trim()) return;
    runAction(
      `rej_${id}`,
      () => reviewPublication(id, false, rejectReason.trim()),
      'Project rejected with reason.'
    ).then(() => {
      setRejectingId(null);
      setRejectReason('');
    });
  };

  const teacherRows = useMemo(
    () =>
      users
        .filter((u) => u.roles.includes('teacher'))
        .map((u) => {
          const evaluated = projects.filter((p) => p.evaluator_id === u.user_id && p.evaluated_at);
          return { ...u, evaluatedCount: evaluated.length, xpAwarded: evaluated.reduce((s, p) => s + p.xp_awarded, 0) };
        }),
    [users, projects]
  );

  const studentRows = useMemo(
    () =>
      users
        .filter((u) => u.roles.includes('student'))
        .map((u) => {
          const mine = projects.filter((p) => p.student_id === u.user_id);
          return {
            ...u,
            projectsCount: mine.length,
            publishedCount: mine.filter((p) => p.status === 'published').length,
            xpTotal: profileOf(u.user_id)?.xp_total ?? 0,
            level: profileOf(u.user_id)?.current_level ?? 1,
          };
        })
        .sort((a, b) => b.xpTotal - a.xpTotal),
    [users, projects, profileOf]
  );

  if (!user) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-24 text-center sm:px-6">
        <p className="r1-kicker text-slate-400">R1 University</p>
        <p className="r1-display mt-3 text-2xl text-slate-900 dark:text-white">Please sign in to view the admin dashboard.</p>
        <Link href="/auth/login" className="mt-6 inline-flex"><Button>Sign in</Button></Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <R1Masthead
        kicker="R1 University · Administration"
        title="Admin"
        lede="Platform administration and moderation center."
        meta={`${user.displayName} · Admin`}
        action={
          <span className="inline-flex items-center gap-2">
            <UserAvatar src={user.avatarUrl} name={user.displayName} size="sm" className="rounded-full border border-slate-200 dark:border-slate-700" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Admin</span>
          </span>
        }
      />

      {error && <R1Error message={error} onRetry={() => { setLoading(true); load(); }} />}
      {successMsg && (
        <div className="border-t border-slate-200 py-4 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">{successMsg}</p>
        </div>
      )}

      {loading ? (
        <R1Loading label="Loading platform data" rows={4} />
      ) : (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="flex-wrap h-auto r1-tab-scroll">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="users">Users</TabsTrigger>
            <TabsTrigger value="projects">Projects</TabsTrigger>
            <TabsTrigger value="publications">
              Publication requests{queue.length > 0 && <span className="ml-1.5 tabular-nums text-slate-400">· {queue.length}</span>}
            </TabsTrigger>
            <TabsTrigger value="community">
              Community{openReports > 0 && <span className="ml-1.5 tabular-nums text-slate-400">· {openReports}</span>}
            </TabsTrigger>
            <TabsTrigger value="teachers">Teachers</TabsTrigger>
            <TabsTrigger value="students">Students</TabsTrigger>
            <TabsTrigger value="diagnostics">R1 Diagnostics</TabsTrigger>
            <TabsTrigger value="ai-providers">AI Providers</TabsTrigger>
            <TabsTrigger value="promotions">Promotions</TabsTrigger>
            <TabsTrigger value="launch-access">Launch Access</TabsTrigger>
            <TabsTrigger value="r1tube">R1Tube</TabsTrigger>
          </TabsList>

          {/* ── Overview ─────────────────────────────────────────────────── */}
          <TabsContent value="overview" className="space-y-10">
            <R1Section label="Platform" hint={`${stats.totalUsers} users · ${stats.totalProjects} projects`}>
              <R1StatLedger
                stats={[
                  { v: String(stats.totalUsers), l: `${stats.students} students · ${stats.teachers} teachers` },
                  { v: String(stats.totalProjects), l: 'Total projects' },
                  { v: String(stats.pendingPublications), l: 'Pending publications' },
                ]}
              />
              <R1Note className="mt-3">
                {stats.published} published · {stats.evaluated} evaluated
                {communityStats && communityStats.questionsUnanswered > 0 && ` · ${communityStats.questionsUnanswered} unanswered questions`}.
              </R1Note>
            </R1Section>

            {/* Needs attention — the two queues that actually require a decision */}
            {(openReports > 0 || stats.pendingPublications > 0) && (
              <R1Section label="Needs attention" hint="Queues awaiting a decision">
                <ol className="mt-1">
                  {openReports > 0 && (
                    <li className="border-t border-slate-200 last:border-b dark:border-slate-800">
                      <button type="button" onClick={() => setTab('community')} className="group flex w-full items-center gap-4 py-3.5 text-left">
                        <R1Index n={1} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[14px] font-semibold text-slate-900 group-hover:underline group-hover:underline-offset-4 dark:text-slate-100">
                            {openReports} report{openReports !== 1 ? 's' : ''} need attention
                          </span>
                          <span className="mt-0.5 block text-xs text-slate-500">Review reported posts and comments in Community.</span>
                        </span>
                        <span className="shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" aria-hidden="true">→</span>
                      </button>
                    </li>
                  )}
                  {stats.pendingPublications > 0 && (
                    <li className="border-t border-slate-200 last:border-b dark:border-slate-800">
                      <button type="button" onClick={() => setTab('publications')} className="group flex w-full items-center gap-4 py-3.5 text-left">
                        <R1Index n={openReports > 0 ? 2 : 1} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[14px] font-semibold text-slate-900 group-hover:underline group-hover:underline-offset-4 dark:text-slate-100">
                            {stats.pendingPublications} publication request{stats.pendingPublications !== 1 ? 's' : ''} waiting
                          </span>
                          <span className="mt-0.5 block text-xs text-slate-500">Approve or reject student publication requests.</span>
                        </span>
                        <span className="shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" aria-hidden="true">→</span>
                      </button>
                    </li>
                  )}
                </ol>
              </R1Section>
            )}

            {/* Community health */}
            {communityStats && (
              <R1Section label="Academic community" hint="Live totals across all contributions">
                <R1StatLedger
                  stats={[
                    { v: String(communityStats.questionsTotal + communityStats.papersCount + communityStats.projectsCount + communityStats.discussionsCount + communityStats.tutorialsCount), l: 'Contributions' },
                    { v: String(communityStats.questionsUnanswered), l: 'Unanswered' },
                    { v: String(communityStats.activeAuthors7d), l: 'Active authors (7d)' },
                  ]}
                />
                <R1Note className="mt-3">
                  {communityStats.questionsTotal} questions · {communityStats.papersCount} papers · {communityStats.projectsCount} projects.
                </R1Note>
              </R1Section>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-10 lg:gap-12">
              <R1Section label="Platform activity" hint="Latest events" className="lg:col-span-2">
                <p className="mt-2 text-xs leading-relaxed text-slate-500">Recent submissions, publications and evaluations.</p>
                  {platformActivity.length === 0 ? (
                    <R1Empty title="No platform activity yet." />
                  ) : (
                    <ol className="mt-1">
                    {platformActivity.map((e, i) => (
                      <li key={e.id} className="border-t border-slate-200 last:border-b dark:border-slate-800">
                        <div className="flex items-baseline gap-4 py-3">
                          <R1Index n={i + 1} />
                          <p className="min-w-0 flex-1 truncate text-[13px] text-slate-700 dark:text-slate-300" title={e.label}>{e.label}</p>
                          <span className="shrink-0 text-[11px] tabular-nums text-slate-400">{formatRelative(e.at)}</span>
                        </div>
                      </li>
                    ))}
                    </ol>
                  )}
              </R1Section>

              <R1Section label="Project status" hint="Platform-wide distribution">
                  <div className="mt-3 space-y-3 border-t-2 border-slate-900 pt-5 dark:border-slate-100">
                  {(['draft', 'submitted', 'under_review', 'published', 'rejected'] as const).map((s) => (
                    <R1Meter key={s} value={Math.min(100, ((stats.byStatus[s] ?? 0) / Math.max(1, stats.totalProjects)) * 100)} label={s.replace('_', ' ')} detail={String(stats.byStatus[s] ?? 0)} />
                  ))}
                  </div>
              </R1Section>
            </div>
          </TabsContent>

          {/* ── Users ─────────────────────────────────────────────────────── */}
          <TabsContent value="users">
            <UserManagement />
          </TabsContent>

          {/* ── Projects ──────────────────────────────────────────────────── */}
          <TabsContent value="projects">
            <R1Section label="All projects" hint={`${projects.length} created`}>
              <p className="mt-2 text-xs leading-relaxed text-slate-500">Everything students have created.</p>
                {projects.length === 0 ? (
                  <R1Empty title="No projects yet." />
                ) : (
                  <>
                    {/* Mobile: stacked card rows */}
                    <ol className="md:hidden">
                      {projects.map((p) => (
                        <li key={p.id} className="border-t border-slate-200 py-4 first:border-t-2 first:border-slate-900 dark:border-slate-800 dark:first:border-slate-100">
                          <p className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">{p.title}</p>
                          {p.rejection_reason && p.status === 'rejected' && (
                            <p className="mt-0.5 text-[11px] text-red-600 dark:text-red-400">Reason: {p.rejection_reason}</p>
                          )}
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                            <span>{profileOf(p.student_id)?.display_name || '-'}</span>
                            <span className="capitalize">{p.status.replace('_', ' ')}</span>
                            {p.submitted_at && <span className="tabular-nums">{formatRelative(p.submitted_at)}</span>}
                          </div>
                          {p.evaluated_at && (
                            <p className="mt-1 text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                              Score: {p.evaluation_score}/100
                            </p>
                          )}
                        </li>
                      ))}
                    </ol>

                    {/* Desktop: wide table */}
                    <div className="hidden md:block overflow-x-auto r1-table-scroll">
                      <table className="w-full min-w-[560px] border-collapse text-left">
                        <thead>
                          <tr className="border-t-2 border-slate-900 dark:border-slate-100">
                            <th scope="col" className="py-2.5 pr-4 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Project</th>
                            <th scope="col" className="py-2.5 pr-4 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Student</th>
                            <th scope="col" className="py-2.5 pr-4 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Status</th>
                            <th scope="col" className="py-2.5 pr-4 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Submitted</th>
                            <th scope="col" className="py-2.5 text-right text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Evaluation</th>
                          </tr>
                        </thead>
                        <tbody>
                          {projects.map((p) => (
                            <tr key={p.id} className="border-t border-slate-200 dark:border-slate-800">
                              <td className="max-w-[240px] py-3 pr-4 text-[13px] font-medium text-slate-800 dark:text-slate-200">
                                <p className="truncate" title={p.title}>{p.title}</p>
                                {p.rejection_reason && p.status === 'rejected' && (
                                  <p className="truncate text-[11px] text-red-600 dark:text-red-400" title={p.rejection_reason}>Reason: {p.rejection_reason}</p>
                                )}
                              </td>
                              <td className="py-3 pr-4 text-xs text-slate-500">{profileOf(p.student_id)?.display_name || '-'}</td>
                              <td className="py-3 pr-4 text-xs capitalize text-slate-500">{p.status.replace('_', ' ')}</td>
                              <td className="py-3 pr-4 text-xs tabular-nums text-slate-400">{p.submitted_at ? formatRelative(p.submitted_at) : '-'}</td>
                              <td className="py-3 text-right text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">{p.evaluated_at ? `${p.evaluation_score}/100` : '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
            </R1Section>
          </TabsContent>

          {/* ── Publication Requests ──────────────────────────────────────── */}
          <TabsContent value="publications" className="space-y-4">
            <R1Section label="Publication requests" hint={`${queue.length} pending`}>
            {queue.length === 0 ? (
              <R1Empty
                title="No pending publication requests."
                body="Submitted projects appear here for approval or rejection."
              />
            ) : (
              <ol className="mt-1">
              {queue.map((p, i) => {
                const student = profileOf(p.student_id);
                return (
                  <li key={p.id} className="border-t border-slate-200 py-4 last:border-b dark:border-slate-800">
                      <div className="flex flex-wrap items-start gap-4">
                        <R1Index n={i + 1} />
                        <div className="min-w-0 flex-1">
                          <p className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">{p.title}</p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {student?.display_name || 'Student'}
                            {p.submitted_at && ` · submitted ${formatRelative(p.submitted_at)}`}
                            {' · '}{p.status.replace('_', ' ')}
                          </p>
                          {p.description && <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{p.description}</p>}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 r1-list-actions">
                          {p.status === 'submitted' && (
                            <Button size="sm" variant="outline" className="gap-1.5 text-xs font-semibold min-h-[44px]" disabled={busy === `rev_${p.id}`} onClick={() => doMarkReview(p.id)}>
                              {busy === `rev_${p.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Search className="h-3.5 w-3.5" aria-hidden="true" />} Review
                            </Button>
                          )}
                          <Button size="sm" className="gap-1.5 text-xs font-semibold min-h-[44px]" disabled={busy === `app_${p.id}`} onClick={() => doApprove(p.id)}>
                            {busy === `app_${p.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />} Approve
                          </Button>
                          <Button size="sm" variant="destructive" className="gap-1.5 text-xs font-semibold min-h-[44px]" disabled={busy === `rej_${p.id}`} onClick={() => setRejectingId(p.id)}>
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Reject
                          </Button>
                        </div>
                      </div>
                      {rejectingId === p.id && (
                        <div className="mt-3 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Reject “{p.title}”</p>
                          <R1Textarea
                            rows={2}
                            placeholder="Reason for rejection (shown to the student)…"
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            aria-label={`Rejection reason for ${p.title}`}
                            className="text-xs"
                          />
                          <div className="flex gap-2 r1-form-actions">
                            <Button size="sm" variant="destructive" className="gap-1.5 text-xs font-semibold min-h-[44px]" disabled={!rejectReason.trim() || busy === `rej_${p.id}`} onClick={() => doReject(p.id)}>
                              {busy === `rej_${p.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <XCircle className="h-3.5 w-3.5" aria-hidden="true" />} Confirm rejection
                            </Button>
                            <Button size="sm" variant="ghost" className="text-xs font-semibold min-h-[44px]" onClick={() => { setRejectingId(null); setRejectReason(''); }}>Cancel</Button>
                          </div>
                        </div>
                      )}
                  </li>
                );
              })}
              </ol>
            )}
            </R1Section>
          </TabsContent>

          {/* ── Community moderation ─────────────────────────────────────── */}
          <TabsContent value="community" className="space-y-6">
            <AdminCommunityModeration />
          </TabsContent>

          {/* ── Teachers ──────────────────────────────────────────────────── */}
          <TabsContent value="teachers">
            <R1Section label="Teachers" hint={`${teacherRows.length} faculty`}>
              <p className="mt-2 text-xs leading-relaxed text-slate-500">Teachers and their evaluation activity.</p>
                {teacherRows.length === 0 ? (
                  <R1Empty
                    title="No teachers yet."
                    body="Assign the Teacher role from the Users tab."
                  />
                ) : (
                  <ol className="mt-1">
                    {teacherRows.map((t, i) => (
                      <li key={t.user_id} className="border-t border-slate-200 py-3 last:border-b dark:border-slate-800">
                        <div className="flex items-baseline gap-4">
                          <R1Index n={i + 1} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[14px] font-semibold text-slate-900 dark:text-slate-100">{t.display_name}</p>
                            <p className="mt-0.5 truncate text-xs text-slate-500">{t.email}</p>
                          </div>
                          <span className="shrink-0 text-[11px] tabular-nums text-slate-500">
                            {t.evaluatedCount} evaluations · +{t.xpAwarded} XP
                          </span>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
            </R1Section>
          </TabsContent>

          {/* ── Students ──────────────────────────────────────────────────── */}
          <TabsContent value="students">
            <R1Section label="Students" hint={`${studentRows.length} learners`}>
              <p className="mt-2 text-xs leading-relaxed text-slate-500">Students ranked by XP, with project activity.</p>
                {studentRows.length === 0 ? (
                  <R1Empty title="No students yet." />
                ) : (
                  <>
                    {/* Mobile: stacked card rows */}
                    <ol className="md:hidden">
                      {studentRows.map((s) => (
                        <li key={s.user_id} className="border-t border-slate-200 py-4 first:border-t-2 first:border-slate-900 dark:border-slate-800 dark:first:border-slate-100">
                          <p className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">{s.display_name}</p>
                          <p className="truncate text-[11px] text-slate-400">{s.email}</p>
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                            <span>Level {s.level}</span>
                            <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-300">{s.xpTotal.toLocaleString()} XP</span>
                            <span className="tabular-nums">{s.projectsCount} projects</span>
                            <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-300">{s.publishedCount} published</span>
                          </div>
                        </li>
                      ))}
                    </ol>

                    {/* Desktop: wide table */}
                    <div className="hidden md:block overflow-x-auto r1-table-scroll">
                      <table className="w-full min-w-[560px] border-collapse text-left">
                        <thead>
                          <tr className="border-t-2 border-slate-900 dark:border-slate-100">
                            <th scope="col" className="py-2.5 pr-4 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Student</th>
                            <th scope="col" className="py-2.5 pr-4 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Level</th>
                            <th scope="col" className="py-2.5 pr-4 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">XP</th>
                            <th scope="col" className="py-2.5 pr-4 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Projects</th>
                            <th scope="col" className="py-2.5 text-right text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Published</th>
                          </tr>
                        </thead>
                        <tbody>
                          {studentRows.map((s) => (
                            <tr key={s.user_id} className="border-t border-slate-200 dark:border-slate-800">
                              <td className="max-w-0 py-3 pr-4">
                                <p className="truncate text-[13px] font-medium text-slate-800 dark:text-slate-200" title={s.display_name}>{s.display_name}</p>
                                <p className="truncate text-[11px] text-slate-400">{s.email}</p>
                              </td>
                              <td className="py-3 pr-4 text-xs text-slate-500">Level {s.level}</td>
                              <td className="py-3 pr-4 text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">{s.xpTotal.toLocaleString()}</td>
                              <td className="py-3 pr-4 text-xs tabular-nums text-slate-500">{s.projectsCount}</td>
                              <td className="py-3 text-right text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">{s.publishedCount}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
            </R1Section>
          </TabsContent>

          {/* ── R1 Diagnostics review ────────────────────────────────────── */}
          <TabsContent value="diagnostics" className="space-y-6">
            <R1Section label="R1 Diagnostics" hint="Review queue">
              <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                <R1ReviewQueue />
              </div>
            </R1Section>
          </TabsContent>

          {/* ── AI Providers (admin-only) ────────────────────────────────── */}
          <TabsContent value="ai-providers" className="space-y-6">
            <AdminAIProviders />
          </TabsContent>

          {/* ── Promotions (admin-only) ──────────────────────────────────── */}
          {/* No dashboard-level data loading and no stats participation: the
              panel owns its own fetch, exactly like the AI Providers tab.
              Authorization lives in the API routes (requireAdmin + is_admin
              RLS), not in this tab's visibility. */}
          <TabsContent value="promotions" className="space-y-6">
            <AdminPromotions />
          </TabsContent>

          {/* Launch Access — same self-owned pattern as Promotions: the panel
              fetches /api/admin/launch-access, which enforces requireAdmin()
              plus the is_admin() RLS policies on the config and audit rows. */}
          <TabsContent value="launch-access" className="space-y-6">
            <AdminLaunchAccess />
          </TabsContent>

          {/* R1Tube — video moderation, creator reward policy, payout ledger.
              All three panels talk to /api/admin/r1tube/* (requireAdmin +
              is_admin() RLS); status changes run through SECURITY DEFINER
              functions so the audit trail cannot be bypassed. */}
          <TabsContent value="r1tube" className="space-y-6">
            <AdminR1Tube />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}