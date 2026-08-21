'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Sparkles, BookOpen, FolderPlus, FolderOpen, Trophy, Clock,
  Loader2, AlertCircle, RotateCw, Plus, PenLine, Trash2, Send, CheckCircle2,
  ListChecks, Users, MessageSquare, User as UserIcon,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { R1PlacementCard } from '@/components/r1/R1PlacementCard';
import { ProgressionCard } from '@/components/r1/ProgressionCard';
import {
  getMyProjects, createProject, updateProjectDraft, deleteProjectDraft,
  submitProject, getMyXpActivity, getLeaderboardPreview, getMyLessons,
  getProfileById, type ProjectRow, type ProjectStatus, type XpActivity,
  type LeaderboardEntry, type LessonProgressRow, type SocialProfile,
} from '@/lib/supabase/social';

const PROFILE_URL = '/profile';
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

export default function StudentDashboardPage() {
  const { user } = useAuth();

  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [xpActivity, setXpActivity] = useState<XpActivity[]>([]);
  const [leaderboard, setLeaderboard] = useState<{ top: LeaderboardEntry[]; me: LeaderboardEntry | null }>({ top: [], me: null });
  const [lessons, setLessons] = useState<LessonProgressRow[]>([]);
  const [dbProfile, setDbProfile] = useState<SocialProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectRow | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formBusy, setFormBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState('');

  const load = useCallback(async () => {
    if (!user) return;
    setError('');
    try {
      const [p, xp, lb, ls, prof] = await Promise.all([
        getMyProjects(user.id),
        getMyXpActivity(user.id, 8),
        getLeaderboardPreview(user.id),
        getMyLessons(user.id),
        getProfileById(user.id),
      ]);
      setProjects(p);
      setXpActivity(xp);
      setLeaderboard(lb);
      setLessons(ls);
      setDbProfile(prof);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load your dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  // ── XP / level math (Level = floor(sqrt(xp/100)) + 1) — DB profile is the
  //    source of truth for XP/level; JWT metadata only as fallback.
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

  // ── Learning overview ─────────────────────────────────────────────────────
  const lessonStats = useMemo(() => {
    const created = lessons.length;
    const inProgress = lessons.filter((l) => l.parts_ready > 0).length;
    const completed = lessons.filter(
      (l) => l.status === 'ready' && l.blueprint.length > 0 && l.parts_ready >= l.blueprint.length
    ).length;
    return { created, inProgress, completed };
  }, [lessons]);

  const projectStats = useMemo(() => {
    const total = projects.length;
    const published = projects.filter((p) => p.status === 'published').length;
    const inReview = projects.filter((p) => p.status === 'submitted' || p.status === 'under_review').length;
    return { total, published, inReview };
  }, [projects]);

  const recentActivity = useMemo(() => {
    const events: { id: string; at: string; kind: string; label: string }[] = [];
    xpActivity.forEach((a) =>
      events.push({
        id: `xp_${a.id}`,
        at: a.created_at,
        kind: 'xp',
        label: a.amount > 0 ? `+${a.amount} XP — ${a.description || a.source_type.replace(/_/g, ' ')}` : `${a.amount} XP — ${a.description || a.source_type.replace(/_/g, ' ')}`,
      })
    );
    projects.forEach((p) => {
      events.push({ id: `created_${p.id}`, at: p.created_at, kind: 'project', label: `Project created — ${p.title}` });
      if (p.submitted_at) events.push({ id: `submitted_${p.id}`, at: p.submitted_at, kind: 'project', label: `Project submitted for review — ${p.title}` });
      if (p.evaluated_at) events.push({ id: `evaluated_${p.id}`, at: p.evaluated_at, kind: 'eval', label: `Project evaluated (${p.evaluation_score}/100, +${p.xp_awarded} XP) — ${p.title}` });
      if (p.published_at) events.push({ id: `published_${p.id}`, at: p.published_at, kind: 'project', label: `Project published — ${p.title}` });
    });
    return events.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
  }, [xpActivity, projects]);

  // ── Project actions (all server-enforced via RLS + RPCs) ─────────────────
  const openCreate = () => {
    setEditingProject(null);
    setFormTitle('');
    setFormDesc('');
    setProjectFormOpen(true);
  };
  const openEdit = (p: ProjectRow) => {
    setEditingProject(p);
    setFormTitle(p.title);
    setFormDesc(p.description);
    setProjectFormOpen(true);
  };
  const saveProject = async () => {
    if (!user || !formTitle.trim()) return;
    setFormBusy(true);
    setError('');
    try {
      if (editingProject) {
        await updateProjectDraft(editingProject.id, formTitle.trim(), formDesc.trim());
      } else {
        await createProject(user.id, formTitle.trim(), formDesc.trim());
      }
      setProjectFormOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the project.');
    } finally {
      setFormBusy(false);
    }
  };
  const doDelete = async (p: ProjectRow) => {
    setActionBusy(`del_${p.id}`);
    setError('');
    try {
      await deleteProjectDraft(p.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the project.');
    } finally {
      setActionBusy('');
    }
  };
  const doSubmit = async (p: ProjectRow) => {
    setActionBusy(`sub_${p.id}`);
    setError('');
    try {
      const ok = await submitProject(p.id);
      if (!ok) throw new Error('Submission rejected — only your drafts can be submitted.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit the project.');
    } finally {
      setActionBusy('');
    }
  };

  if (!user) {
    return (
      <div className="p-8 text-center space-y-4">
        <p className="text-slate-500 dark:text-slate-400">Please sign in to view your dashboard.</p>
        <Link href="/auth/login"><Button>Sign In</Button></Link>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-8">
      {/* 1. Welcome / Student Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <UserAvatar
            src={user.avatarUrl}
            name={user.displayName}
            size="lg"
            className="border-2 border-slate-200 dark:border-slate-700 shadow-sm"
          />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Welcome, {user.displayName.split(' ')[0]}</h1>
              <Badge variant="default" className="text-[10px] capitalize">{(user.role || 'student')} Account</Badge>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Level {dbProfile?.current_level ?? user.level} • {(dbProfile?.xp_total ?? user.xp).toLocaleString()} XP • Joined {user.joinedAt}
            </p>
          </div>
        </div>
        <Link href={PROFILE_URL}><Button variant="outline" className="text-xs font-semibold">View Profile</Button></Link>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 dark:border-red-500/20 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-400">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          <button onClick={() => { setLoading(true); load(); }} className="ml-auto inline-flex items-center gap-1 font-semibold hover:underline"><RotateCw className="h-3 w-3" /> Retry</button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" /> Loading your dashboard…
        </div>
      ) : (
        <>
          {/* 2. XP & Level Progress */}
          <Card className="p-6 dark:bg-slate-900 dark:border-slate-800">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <Trophy className="h-4 w-4 text-amber-500" /> Level {levelStats.level}
                </div>
                <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{levelStats.xp.toLocaleString()} <span className="text-sm font-medium text-slate-500">XP</span></p>
                <p className="text-xs text-slate-500 mt-1">
                  {levelStats.into.toLocaleString()} XP into Level {levelStats.level} • {levelStats.needed.toLocaleString()} XP to Level {levelStats.level + 1}
                </p>
              </div>
              <div className="md:col-span-2">
                <div className="flex justify-between text-xs text-slate-500 mb-1.5">
                  <span>Level {levelStats.level}</span>
                  <span>{levelStats.pct}%</span>
                </div>
                <Progress value={levelStats.pct} className="h-2.5 bg-slate-100 dark:bg-slate-800" indicatorClassName="bg-primary" />
                <div className="flex justify-between text-xs text-slate-500 mt-1.5">
                  <span>Level progress</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">+{xpLast7.toLocaleString()} XP this week</span>
                </div>
              </div>
            </div>
          </Card>

          {/* 2b. R1 Placement (deterministic snapshot from /api/r1/me) */}
          <R1PlacementCard />

          {/* 2c. R1 Progression (unified stage/level + XP + assessments + milestone) */}
          <ProgressionCard />

          {/* 3. Learning Overview */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-5 space-y-1 dark:bg-slate-900 dark:border-slate-800">
              <BookOpen className="h-5 w-5 text-primary" />
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2">{lessonStats.completed}</p>
              <p className="text-xs text-slate-500 font-medium">Lessons completed</p>
            </Card>
            <Card className="p-5 space-y-1 dark:bg-slate-900 dark:border-slate-800">
              <ListChecks className="h-5 w-5 text-indigo-500" />
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2">{lessonStats.inProgress}</p>
              <p className="text-xs text-slate-500 font-medium">Lessons in progress</p>
            </Card>
            <Card className="p-5 space-y-1 dark:bg-slate-900 dark:border-slate-800">
              <FolderOpen className="h-5 w-5 text-amber-500" />
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2">{projectStats.total}</p>
              <p className="text-xs text-slate-500 font-medium">Projects created</p>
            </Card>
            <Card className="p-5 space-y-1 dark:bg-slate-900 dark:border-slate-800">
              <CheckCircle2 className="h-5 w-5 text-emerald-500" />
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2">{projectStats.published}</p>
              <p className="text-xs text-slate-500 font-medium">Projects published</p>
            </Card>
          </div>

          {/* 4. Continue Learning */}
          <Card className="dark:bg-slate-900 dark:border-slate-800">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <BookOpen className="h-5 w-5 text-primary" /> Continue Learning
                </CardTitle>
                <CardDescription className="dark:text-slate-400">Your recent AI-generated lessons.</CardDescription>
              </div>
              <Link href="/lessons"><Button variant="outline" size="sm" className="text-xs font-semibold">All Lessons</Button></Link>
            </CardHeader>
            <CardContent>
              {lessons.length === 0 ? (
                <div className="text-center py-10 space-y-3">
                  <BookOpen className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No lessons yet</p>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">Create your first AI-powered lesson and continue your learning journey.</p>
                  <Link href="/lessons"><Button size="sm" className="text-xs font-semibold gap-1.5"><Plus className="h-3.5 w-3.5" /> Start a Lesson</Button></Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {lessons.slice(0, 4).map((l) => {
                    const pct = l.blueprint.length > 0
                      ? Math.min(100, Math.round((l.parts_ready / l.blueprint.length) * 100))
                      : l.parts_ready > 0 ? 100 : 0;
                    return (
                      <div key={l.id} className="rounded-xl border border-slate-100 dark:border-slate-800 p-4 space-y-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold text-primary uppercase tracking-wider">{l.subject}</p>
                            <p className="font-semibold text-slate-900 dark:text-slate-100 text-sm mt-0.5">{l.title}</p>
                          </div>
                          <Badge variant={l.status === 'ready' ? 'success' : 'warning'} className="text-[10px]">{l.status === 'ready' ? 'Ready' : 'Preparing'}</Badge>
                        </div>
                        <div>
                          <div className="flex justify-between text-[10px] text-slate-500 mb-1">
                            <span>{l.parts_ready} parts ready</span><span>{pct}%</span>
                          </div>
                          <Progress value={pct} className="h-1.5 bg-slate-100 dark:bg-slate-800" />
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] text-slate-400">Last activity {formatRelative(l.updated_at)}</span>
                          <Link href={`/lessons/${l.id}`}><Button size="sm" variant="secondary" className="text-[11px] font-semibold">Continue</Button></Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* 5. My Projects */}
            <Card className="lg:col-span-2 dark:bg-slate-900 dark:border-slate-800">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <FolderOpen className="h-5 w-5 text-primary" /> My Projects
                  </CardTitle>
                  <CardDescription className="dark:text-slate-400">Create, refine and submit your projects.</CardDescription>
                </div>
                {!projectFormOpen && (
                  <Button size="sm" className="text-xs font-semibold gap-1.5" onClick={openCreate}>
                    <Plus className="h-3.5 w-3.5" /> New Project
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-4">
                {projectFormOpen && (
                  <div className="rounded-xl border border-primary/30 bg-primary/5 dark:bg-primary/10 p-4 space-y-3">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">{editingProject ? 'Edit Project' : 'Create a Project'}</p>
                    <Input
                      placeholder="Project title"
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      className="h-9 text-xs bg-white dark:bg-slate-800"
                    />
                    <textarea
                      placeholder="Describe your project…"
                      value={formDesc}
                      onChange={(e) => setFormDesc(e.target.value)}
                      rows={3}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                    <div className="flex gap-2">
                      <Button size="sm" className="text-xs font-semibold" disabled={formBusy || !formTitle.trim()} onClick={saveProject}>
                        {formBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PenLine className="h-3.5 w-3.5" />}
                        {editingProject ? 'Save Changes' : 'Create Draft'}
                      </Button>
                      <Button size="sm" variant="ghost" className="text-xs font-semibold" onClick={() => setProjectFormOpen(false)}>Cancel</Button>
                    </div>
                  </div>
                )}

                {projects.length === 0 && !projectFormOpen ? (
                  <div className="text-center py-10 space-y-3">
                    <FolderPlus className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
                    <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No projects yet</p>
                    <p className="text-xs text-slate-500 max-w-sm mx-auto">Create your first project, refine it as a draft, then submit it for review.</p>
                  </div>
                ) : (
                  projects.map((p) => (
                    <div key={p.id} className="rounded-xl border border-slate-100 dark:border-slate-800 p-4 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-slate-100 text-sm truncate">{p.title}</p>
                          {p.description && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">{p.description}</p>}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <Badge variant={STATUS_VARIANT[p.status]} className="text-[10px]">{STATUS_LABEL[p.status]}</Badge>
                          {p.rejection_reason && p.status === 'rejected' && (
                            <span className="text-[10px] text-red-500" title={p.rejection_reason}>Rejected</span>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-y-2 text-[11px] text-slate-400">
                        <span>Updated {formatRelative(p.updated_at)}</span>
                        <div className="flex items-center gap-1">
                          {p.status === 'draft' && (
                            <>
                              <Button variant="ghost" size="sm" className="h-8 px-2.5 text-[11px]" onClick={() => openEdit(p)}><PenLine className="h-3 w-3" /> Edit</Button>
                              <Button variant="ghost" size="sm" className="h-8 px-2.5 text-[11px] text-red-500" disabled={actionBusy === `del_${p.id}`} onClick={() => doDelete(p)}>
                                {actionBusy === `del_${p.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />} Delete
                              </Button>
                              <Button size="sm" className="h-8 px-2.5 text-[11px] font-semibold gap-1" disabled={actionBusy === `sub_${p.id}`} onClick={() => doSubmit(p)}>
                                {actionBusy === `sub_${p.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />} Submit
                              </Button>
                            </>
                          )}
                          {p.status === 'submitted' && <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">Waiting for admin review</span>}
                          {p.status === 'under_review' && <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400">Under review</span>}
                          {p.evaluated_at && p.status !== 'draft' && (
                            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">Evaluated {p.evaluation_score}/100 • +{p.xp_awarded} XP</span>
                          )}
                          {p.status === 'rejected' && p.rejection_reason && (
                            <span className="text-[11px] text-red-500 max-w-[220px] truncate" title={p.rejection_reason}>{p.rejection_reason}</span>
                          )}
                          {p.status === 'published' && (
                            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">+{p.xp_awarded} XP from evaluation</span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            {/* 6. Quick Actions */}
            <Card className="dark:bg-slate-900 dark:border-slate-800">
              <CardHeader>
                <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100">Quick Actions</CardTitle>
                <CardDescription className="dark:text-slate-400">Jump straight into learning.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {[
                  { href: '/ai-tutor', icon: Sparkles, label: 'AI Tutor', desc: 'Ask anything, any subject' },
                  { href: '/lessons', icon: BookOpen, label: 'Lessons', desc: 'Browse your lessons' },
                  { href: '/gamification', icon: Trophy, label: 'Gamification', desc: 'Leaderboard & rewards' },
                  { href: '/community', icon: Users, label: 'Community', desc: 'Posts, likes and comments' },
                  { href: '/chat', icon: MessageSquare, label: 'Messages', desc: 'Chat with friends' },
                  { href: PROFILE_URL, icon: UserIcon, label: 'Profile', desc: 'Your stats and settings' },
                ].map((a) => (
                  <Link key={a.href} href={a.href} className="flex items-center gap-3 rounded-xl border border-slate-100 dark:border-slate-800 p-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                    <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0"><a.icon className="h-4 w-4" /></div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{a.label}</p>
                      <p className="text-[11px] text-slate-500 truncate">{a.desc}</p>
                    </div>
                  </Link>
                ))}
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* 7. Recent Activity */}
            <Card className="lg:col-span-2 dark:bg-slate-900 dark:border-slate-800">
              <CardHeader>
                <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Clock className="h-5 w-5 text-primary" /> Recent Activity
                </CardTitle>
                <CardDescription className="dark:text-slate-400">Everything you did recently, straight from the database.</CardDescription>
              </CardHeader>
              <CardContent>
                {recentActivity.length === 0 ? (
                  <div className="text-center py-10">
                    <Clock className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
                    <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mt-2">No activity yet</p>
                    <p className="text-xs text-slate-500 mt-1">Your XP, lessons and projects will appear here.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {recentActivity.map((e) => (
                      <div key={e.id} className="flex items-center gap-3 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                        <div className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 ${e.kind === 'xp' ? 'bg-amber-500/10 text-amber-500' : e.kind === 'eval' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-primary/10 text-primary'}`}>
                          {e.kind === 'xp' ? <Sparkles className="h-3.5 w-3.5" /> : <FolderOpen className="h-3.5 w-3.5" />}
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-300 flex-1 min-w-0">{e.label}</p>
                        <span className="text-[10px] text-slate-400 shrink-0">{formatRelative(e.at)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* 8. Gamification Preview */}
            <Card className="dark:bg-slate-900 dark:border-slate-800">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Trophy className="h-5 w-5 text-amber-500" /> Rankings
                  </CardTitle>
                  <CardDescription className="dark:text-slate-400">Top students this platform.</CardDescription>
                </div>
                <Link href="/gamification"><Button variant="ghost" size="sm" className="text-xs font-semibold">Open</Button></Link>
              </CardHeader>
              <CardContent className="space-y-3">
                {leaderboard.me && (
                  <div className="rounded-xl bg-primary/5 dark:bg-primary/10 border border-primary/20 p-3 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100">Your rank</p>
                      <p className="text-[11px] text-slate-500">Level {leaderboard.me.current_level} • {leaderboard.me.xp_total.toLocaleString()} XP</p>
                    </div>
                    <Badge variant="ai" className="text-sm px-2.5 py-1">#{leaderboard.me.global_rank}</Badge>
                  </div>
                )}
                <div className="space-y-1.5">
                  {leaderboard.top.slice(0, 5).map((e, i) => (
                    <div key={e.user_id} className="flex items-center gap-3 p-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <span className={`w-6 text-center text-xs font-bold ${i === 0 ? 'text-amber-500' : i === 1 ? 'text-slate-400' : i === 2 ? 'text-amber-700 dark:text-amber-500' : 'text-slate-400'}`}>{i + 1}</span>
                      <div className="h-7 w-7 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-bold flex items-center justify-center text-slate-700 dark:text-slate-300 shrink-0">
                        {e.display_name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{e.display_name}</p>
                      </div>
                      <span className="text-[11px] font-semibold text-slate-500">{e.xp_total.toLocaleString()} XP</span>
                    </div>
                  ))}
                  {leaderboard.top.length === 0 && (
                    <p className="text-xs text-slate-400 text-center py-6">The leaderboard is waiting for its first XP.</p>
                  )}
                </div>
                {leaderboard.me && leaderboard.me.global_rank > 5 && (
                  <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400 pt-1">
                    <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" /> you're #{leaderboard.me.global_rank} <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}