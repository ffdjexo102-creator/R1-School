'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Users, Shield, Activity, CheckCircle2, FolderOpen,
  ClipboardCheck, Loader2, AlertCircle, RotateCw, GraduationCap, Star,
  XCircle, Send, Search, PartyPopper, BookOpen, Flag, MessageSquare, Sparkles,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import UserManagement from '@/components/admin/UserManagement';
import R1ReviewQueue from '@/components/review/R1ReviewQueue';
import { AdminTowerConsole } from '@/components/admin/AdminTowerConsole';
import AdminCommunityModeration from '@/components/admin/AdminCommunityModeration';
import AdminAIProviders from '@/components/admin/AdminAIProviders';
import { useAuth } from '@/context/AuthContext';
import { UserAvatar } from '@/components/ui/UserAvatar';
import {
  getUsersWithRoles, getAllProjectsAdmin, getPublicationQueue,
  markProjectUnderReview, reviewPublication,
  getAllProfiles, type ProjectRow, type ProjectStatus,
  type AdminUserWithRoles, type SocialProfile,
} from '@/lib/supabase/social';
import {
  getTeacherCommunityStats, getOpenReportsCount,
  type TeacherCommunityStats,
} from '@/lib/community/api';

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
      <div className="p-8 text-center space-y-4">
        <p className="text-slate-500 dark:text-slate-400">Please sign in to view the admin dashboard.</p>
        <Link href="/auth/login"><Button>Sign In</Button></Link>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 tracking-tight">Admin Control Panel</h1>
          <p className="text-sm text-slate-500 mt-1">Platform administration & moderation center.</p>
        </div>
        <div className="flex items-center gap-2">
          <UserAvatar
            src={user.avatarUrl}
            name={user.displayName}
            size="sm"
            className="rounded-full border"
          />
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100">{user.displayName}</p>
            <Badge variant="ai" className="text-[9px] capitalize">Admin</Badge>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 dark:border-red-500/20 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-400">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          <button onClick={() => { setLoading(true); load(); }} className="ml-auto inline-flex items-center gap-1 font-semibold hover:underline"><RotateCw className="h-3 w-3" /> Retry</button>
        </div>
      )}
      {successMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-500/20 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {successMsg}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" /> Loading platform data…
        </div>
      ) : (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="users">Users</TabsTrigger>
            <TabsTrigger value="projects">Projects</TabsTrigger>
            <TabsTrigger value="publications">Publication Requests {queue.length > 0 && <span className="ml-1.5 rounded-full bg-red-500 text-white text-[9px] px-1.5 py-0.5 font-bold">{queue.length}</span>}</TabsTrigger>
            <TabsTrigger value="community" className="gap-1.5">
              <MessageSquare className="h-3 w-3" /> Community
              {openReports > 0 && <span className="ml-1 rounded-full bg-red-500 text-white text-[9px] px-1.5 py-0.5 font-bold">{openReports}</span>}
            </TabsTrigger>
            <TabsTrigger value="teachers">Teachers</TabsTrigger>
            <TabsTrigger value="students">Students</TabsTrigger>
            <TabsTrigger value="diagnostics">R1 Diagnostics</TabsTrigger>
            <TabsTrigger value="tower">Infinite Tower</TabsTrigger>
            <TabsTrigger value="ai-providers" className="gap-1.5">
              <Sparkles className="h-3 w-3" /> AI Providers
            </TabsTrigger>
          </TabsList>

          {/* ── Overview ─────────────────────────────────────────────────── */}
          <TabsContent value="overview" className="space-y-8">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Card className="p-5 space-y-1 dark:bg-slate-900 dark:border-slate-800">
                <Users className="h-5 w-5 text-primary" />
                <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2">{stats.totalUsers}</p>
                <p className="text-xs text-slate-500 font-medium">Total users</p>
                <p className="text-[11px] text-slate-400">{stats.students} students • {stats.teachers} teachers • {stats.admins} admins</p>
              </Card>
              <Card className="p-5 space-y-1 dark:bg-slate-900 dark:border-slate-800">
                <FolderOpen className="h-5 w-5 text-amber-500" />
                <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2">{stats.totalProjects}</p>
                <p className="text-xs text-slate-500 font-medium">Total projects</p>
              </Card>
              <Card className="p-5 space-y-1 dark:bg-slate-900 dark:border-slate-800">
                <ClipboardCheck className="h-5 w-5 text-amber-500" />
                <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2">{stats.pendingPublications}</p>
                <p className="text-xs text-slate-500 font-medium">Pending publication requests</p>
              </Card>
              <Card className={communityStats && communityStats.questionsUnanswered > 0 ? 'p-5 space-y-1 border-amber-300/60' : 'p-5 space-y-1 dark:bg-slate-900 dark:border-slate-800'}>
                <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2">{stats.published}</p>
                <p className="text-xs text-slate-500 font-medium">Published projects</p>
                <p className="text-[11px] text-slate-400">{stats.evaluated} evaluated</p>
              </Card>
            </div>

            {/* Needs attention — the two queues that actually require a decision */}
            {(openReports > 0 || stats.pendingPublications > 0) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {openReports > 0 && (
                  <button type="button" onClick={() => setTab('community')} className="text-left rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/30 p-4 flex items-center gap-3 hover:border-amber-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                    <Flag className="h-5 w-5 text-amber-600 shrink-0" aria-hidden />
                    <span>
                      <span className="block text-sm font-bold text-slate-900 dark:text-slate-100">{openReports} report{openReports !== 1 ? 's' : ''} need attention</span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">Review reported posts and comments in Community.</span>
                    </span>
                  </button>
                )}
                {stats.pendingPublications > 0 && (
                  <button type="button" onClick={() => setTab('publications')} className="text-left rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 flex items-center gap-3 hover:border-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                    <ClipboardCheck className="h-5 w-5 text-amber-600 shrink-0" aria-hidden />
                    <span>
                      <span className="block text-sm font-bold text-slate-900 dark:text-slate-100">{stats.pendingPublications} publication request{stats.pendingPublications !== 1 ? 's' : ''} waiting</span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">Approve or reject student publication requests.</span>
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* Community health */}
            {communityStats && (
              <Card className="dark:bg-slate-900 dark:border-slate-800">
                <CardHeader>
                  <CardTitle className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <MessageSquare className="h-4.5 w-4.5 text-primary" /> Academic Community
                  </CardTitle>
                  <CardDescription className="dark:text-slate-400">Live totals across all contributions.</CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-center">
                  {[
                    ['Contributions', communityStats.questionsTotal + communityStats.papersCount + communityStats.projectsCount + communityStats.discussionsCount + communityStats.tutorialsCount],
                    ['Questions', communityStats.questionsTotal],
                    ['Unanswered', communityStats.questionsUnanswered],
                    ['Papers', communityStats.papersCount],
                    ['Projects', communityStats.projectsCount],
                    ['Active authors (7d)', communityStats.activeAuthors7d],
                  ].map(([label, value]) => (
                    <div key={String(label)} className="rounded-xl border border-slate-100 dark:border-slate-800 py-3 px-2">
                      <p className="text-lg font-bold text-slate-900 dark:text-slate-100">{value as number}</p>
                      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">{label as string}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <Card className="lg:col-span-2 dark:bg-slate-900 dark:border-slate-800">
                <CardHeader>
                  <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Activity className="h-5 w-5 text-primary" /> Platform Activity
                  </CardTitle>
                  <CardDescription className="dark:text-slate-400">Recent submissions, publications and evaluations.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {platformActivity.length === 0 ? (
                    <div className="text-center py-10">
                      <Activity className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
                      <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mt-2">No platform activity yet</p>
                    </div>
                  ) : (
                    platformActivity.map((e) => (
                      <div key={e.id} className="flex items-center gap-3 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                        <div className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 ${e.kind === 'pub' ? 'bg-emerald-500/10 text-emerald-500' : e.kind === 'eval' ? 'bg-primary/10 text-primary' : 'bg-amber-500/10 text-amber-500'}`}>
                          {e.kind === 'pub' ? <PartyPopper className="h-3.5 w-3.5" /> : e.kind === 'eval' ? <Star className="h-3.5 w-3.5" /> : <Send className="h-3.5 w-3.5" />}
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-300 flex-1 min-w-0">{e.label}</p>
                        <span className="text-[10px] text-slate-400 shrink-0">{formatRelative(e.at)}</span>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card className="dark:bg-slate-900 dark:border-slate-800">
                <CardHeader>
                  <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100">Project Status</CardTitle>
                  <CardDescription className="dark:text-slate-400">Platform-wide distribution.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {(['draft', 'submitted', 'under_review', 'published', 'rejected'] as const).map((s) => (
                    <div key={s} className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-600 dark:text-slate-300 capitalize">{s.replace('_', ' ')}</span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{stats.byStatus[s] ?? 0}</span>
                      </div>
                      <Progress value={Math.min(100, ((stats.byStatus[s] ?? 0) / Math.max(1, stats.totalProjects)) * 100)} className="h-1.5 bg-slate-100 dark:bg-slate-800" indicatorClassName={s === 'published' ? 'bg-emerald-500' : s === 'rejected' ? 'bg-red-500' : 'bg-primary'} />
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ── Users ─────────────────────────────────────────────────────── */}
          <TabsContent value="users">
            <UserManagement />
          </TabsContent>

          {/* ── Projects ──────────────────────────────────────────────────── */}
          <TabsContent value="projects">
            <Card className="dark:bg-slate-900 dark:border-slate-800">
              <CardHeader>
                <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <FolderOpen className="h-5 w-5 text-primary" /> All Projects
                </CardTitle>
                <CardDescription className="dark:text-slate-400">Everything students have created.</CardDescription>
              </CardHeader>
              <CardContent>
                {projects.length === 0 ? (
                  <div className="text-center py-10">
                    <FolderOpen className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
                    <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mt-2">No projects yet</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-slate-600 min-w-[560px]">
                      <thead className="bg-slate-50 dark:bg-slate-800/70 uppercase text-[10px] text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="px-4 py-3">Project</th>
                          <th className="px-4 py-3">Student</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3">Submitted</th>
                          <th className="px-4 py-3">Evaluation</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {projects.map((p) => (
                          <tr key={p.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                            <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100 max-w-[240px]">
                              <p className="truncate">{p.title}</p>
                              {p.rejection_reason && p.status === 'rejected' && (
                                <p className="text-[10px] text-red-500 truncate" title={p.rejection_reason}>Reason: {p.rejection_reason}</p>
                              )}
                            </td>
                            <td className="px-4 py-3">{profileOf(p.student_id)?.display_name || '—'}</td>
                            <td className="px-4 py-3"><Badge variant={STATUS_VARIANT[p.status]} className="text-[10px] capitalize">{p.status.replace('_', ' ')}</Badge></td>
                            <td className="px-4 py-3">{p.submitted_at ? formatRelative(p.submitted_at) : '—'}</td>
                            <td className="px-4 py-3">{p.evaluated_at ? `${p.evaluation_score}/100 • +${p.xp_awarded} XP` : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── Publication Requests ──────────────────────────────────────── */}
          <TabsContent value="publications" className="space-y-4">
            {queue.length === 0 ? (
              <Card className="dark:bg-slate-900 dark:border-slate-800">
                <CardContent className="py-12 text-center space-y-2">
                  <CheckCircle2 className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No pending publication requests</p>
                  <p className="text-xs text-slate-500">Submitted projects appear here for approval or rejection.</p>
                </CardContent>
              </Card>
            ) : (
              queue.map((p) => {
                const student = profileOf(p.student_id);
                return (
                  <Card key={p.id} className="dark:bg-slate-900 dark:border-slate-800">
                    <CardContent className="p-5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2.5">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-semibold text-slate-900 dark:text-slate-100 text-sm">{p.title}</p>
                            <Badge variant={STATUS_VARIANT[p.status]} className="text-[10px] capitalize">{p.status.replace('_', ' ')}</Badge>
                          </div>
                          {p.description && <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{p.description}</p>}
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-[11px] text-slate-500">
                            <span className="flex items-center gap-1"><GraduationCap className="h-3 w-3" /> {student?.display_name || 'Student'}</span>
                            {p.submitted_at && <span>Submitted {formatRelative(p.submitted_at)}</span>}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {p.status === 'submitted' && (
                            <Button size="sm" variant="outline" className="text-xs font-semibold" disabled={busy === `rev_${p.id}`} onClick={() => doMarkReview(p.id)}>
                              {busy === `rev_${p.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />} Review
                            </Button>
                          )}
                          <Button size="sm" className="text-xs font-semibold gap-1.5" disabled={busy === `app_${p.id}`} onClick={() => doApprove(p.id)}>
                            {busy === `app_${p.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Approve
                          </Button>
                          <Button size="sm" variant="destructive" className="text-xs font-semibold gap-1.5" disabled={busy === `rej_${p.id}`} onClick={() => setRejectingId(p.id)}>
                            <XCircle className="h-3.5 w-3.5" /> Reject
                          </Button>
                        </div>
                      </div>
                      {rejectingId === p.id && (
                        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 space-y-3">
                          <p className="text-xs font-bold text-slate-900 dark:text-slate-100">Reject “{p.title}”</p>
                          <textarea
                            rows={2}
                            placeholder="Reason for rejection (shown to the student)…"
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                          <div className="flex gap-2">
                            <Button size="sm" variant="destructive" className="text-xs font-semibold" disabled={!rejectReason.trim() || busy === `rej_${p.id}`} onClick={() => doReject(p.id)}>
                              {busy === `rej_${p.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <XCircle className="h-3.5 w-3.5" />} Confirm Rejection
                            </Button>
                            <Button size="sm" variant="ghost" className="text-xs font-semibold" onClick={() => { setRejectingId(null); setRejectReason(''); }}>Cancel</Button>
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })
            )}
          </TabsContent>

          {/* ── Community moderation ─────────────────────────────────────── */}
          <TabsContent value="community" className="space-y-6">
            <AdminCommunityModeration />
          </TabsContent>

          {/* ── Teachers ──────────────────────────────────────────────────── */}
          <TabsContent value="teachers">
            <Card className="dark:bg-slate-900 dark:border-slate-800">
              <CardHeader>
                <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Shield className="h-5 w-5 text-primary" /> Teachers
                </CardTitle>
                <CardDescription className="dark:text-slate-400">Teachers and their evaluation activity.</CardDescription>
              </CardHeader>
              <CardContent>
                {teacherRows.length === 0 ? (
                  <div className="text-center py-10">
                    <Shield className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
                    <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mt-2">No teachers yet</p>
                    <p className="text-xs text-slate-500 mt-1">Assign the Teacher role from the Users tab.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {teacherRows.map((t) => (
                      <div key={t.user_id} className="flex items-center gap-3 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                        <div className="h-9 w-9 rounded-full bg-slate-100 dark:bg-slate-800 font-bold text-xs flex items-center justify-center text-slate-700 dark:text-slate-300 shrink-0">
                          {t.display_name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{t.display_name}</p>
                          <p className="text-[11px] text-slate-500 truncate">{t.email}</p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{t.evaluatedCount}</p>
                          <p className="text-[11px] text-slate-500">evaluations</p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">+{t.xpAwarded}</p>
                          <p className="text-[11px] text-slate-500">XP awarded</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── Students ──────────────────────────────────────────────────── */}
          <TabsContent value="students">
            <Card className="dark:bg-slate-900 dark:border-slate-800">
              <CardHeader>
                <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <GraduationCap className="h-5 w-5 text-primary" /> Students
                </CardTitle>
                <CardDescription className="dark:text-slate-400">Students ranked by XP, with project activity.</CardDescription>
              </CardHeader>
              <CardContent>
                {studentRows.length === 0 ? (
                  <div className="text-center py-10">
                    <GraduationCap className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
                    <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mt-2">No students yet</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-slate-600 min-w-[560px]">
                      <thead className="bg-slate-50 dark:bg-slate-800/70 uppercase text-[10px] text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="px-4 py-3">Student</th>
                          <th className="px-4 py-3">Level</th>
                          <th className="px-4 py-3">XP</th>
                          <th className="px-4 py-3">Projects</th>
                          <th className="px-4 py-3">Published</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {studentRows.map((s) => (
                          <tr key={s.user_id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <div className="h-7 w-7 rounded-full bg-slate-100 dark:bg-slate-800 font-bold text-[10px] flex items-center justify-center text-slate-700 dark:text-slate-300 shrink-0">
                                  {s.display_name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()}
                                </div>
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">{s.display_name}</p>
                                  <p className="text-[10px] text-slate-400 truncate">{s.email}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3">Level {s.level}</td>
                            <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">{s.xpTotal.toLocaleString()}</td>
                            <td className="px-4 py-3">{s.projectsCount}</td>
                            <td className="px-4 py-3"><Badge variant={s.publishedCount > 0 ? 'success' : 'secondary'} className="text-[10px]">{s.publishedCount}</Badge></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── R1 Diagnostics review ────────────────────────────────────── */}
          <TabsContent value="diagnostics" className="space-y-6">
            <Card className="p-5 dark:bg-slate-900 dark:border-slate-800">
              <R1ReviewQueue />
            </Card>
          </TabsContent>

          {/* ── Infinite Tower console ───────────────────────────────────── */}
          <TabsContent value="tower" className="space-y-6">
            <AdminTowerConsole />
          </TabsContent>

          {/* ── AI Providers (admin-only) ────────────────────────────────── */}
          <TabsContent value="ai-providers" className="space-y-6">
            <AdminAIProviders />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}