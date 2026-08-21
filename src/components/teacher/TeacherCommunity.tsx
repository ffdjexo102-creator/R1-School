'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  FolderKanban,
  GraduationCap,
  HelpCircle,
  Loader2,
  Megaphone,
  MessageSquare,
  Newspaper,
  RotateCw,
  Send,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import {
  addComment,
  createAcademicPost,
  getTeacherCommunityStats,
  getUnansweredQuestions,
  type AcademicPostRow,
  type TeacherCommunityStats,
} from '@/lib/community/api';

const fieldCls =
  'w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary';

function Stat({
  icon: Icon,
  value,
  label,
}: {
  icon: React.ComponentType<{ className?: string }>;
  value: number;
  label: string;
}) {
  return (
    <div className="rounded-xl border border-slate-100 dark:border-slate-800 p-4 space-y-1">
      <Icon className="h-4 w-4 text-primary" aria-hidden />
      <p className="text-xl font-bold text-slate-900 dark:text-slate-100">{value}</p>
      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</p>
    </div>
  );
}

/**
 * Faculty Community control center: publish announcements & educational
 * posts, answer open student questions, and read real community analytics.
 */
export default function TeacherCommunity() {
  const { user } = useAuth();

  // Publish
  const [pubType, setPubType] = useState<'announcement' | 'discussion' | 'tutorial'>('announcement');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [publishMsg, setPublishMsg] = useState('');
  const [publishError, setPublishError] = useState('');

  // Questions
  const [questions, setQuestions] = useState<AcademicPostRow[]>([]);
  const [questionsLoading, setQuestionsLoading] = useState(true);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyError, setReplyError] = useState('');

  // Analytics
  const [stats, setStats] = useState<TeacherCommunityStats | null>(null);
  const [statsError, setStatsError] = useState('');

  const load = useCallback(async () => {
    setQuestionsLoading(true);
    try {
      setQuestions(await getUnansweredQuestions(15));
    } catch {
      /* questions stay empty — honest state below */
    } finally {
      setQuestionsLoading(false);
    }
    try {
      setStats(await getTeacherCommunityStats());
      setStatsError('');
    } catch {
      setStatsError('Could not load community statistics.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const publish = async () => {
    if (!user || !title.trim() || !body.trim()) return;
    setPublishing(true);
    setPublishError('');
    setPublishMsg('');
    try {
      await createAcademicPost(user.id, {
        postType: pubType,
        title: title.trim(),
        subject: '',
        topic: '',
        content: body.trim(),
      });
      setPublishMsg(`Your ${pubType} was published with Faculty attribution.`);
      setTitle('');
      setBody('');
    } catch (e) {
      setPublishError(e instanceof Error ? e.message : 'Could not publish.');
    } finally {
      setPublishing(false);
      window.setTimeout(() => setPublishMsg(''), 5000);
    }
  };

  const sendReply = async (q: AcademicPostRow) => {
    if (!user || !replyDraft.trim()) return;
    setReplyBusy(true);
    setReplyError('');
    try {
      await addComment(user.id, q.id, replyDraft.trim());
      setQuestions((prev) => prev.filter((x) => x.id !== q.id));
      setReplyTo(null);
      setReplyDraft('');
    } catch {
      setReplyError('Could not post your response.');
    } finally {
      setReplyBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Analytics */}
      <Card className="dark:bg-slate-900 dark:border-slate-800" >
        <CardHeader>
          <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100">Community Pulse</CardTitle>
          <CardDescription className="dark:text-slate-400">
            Live academic-activity numbers across R1 University.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {statsError ? (
            <p role="alert" className="flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
              <AlertCircle className="h-3.5 w-3.5" /> {statsError}
            </p>
          ) : !stats ? (
            <div className="flex items-center justify-center py-6 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading statistics…
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <Stat icon={GraduationCap} value={stats.activeAuthors7d} label="Active students (7 days)" />
                <Stat icon={HelpCircle} value={stats.questionsUnanswered} label="Unanswered questions" />
                <Stat icon={MessageSquare} value={stats.questionsTotal} label="Questions asked" />
                <Stat icon={BookOpen} value={stats.papersCount} label="Scientific papers" />
                <Stat icon={FolderKanban} value={stats.projectsCount} label="Projects shared" />
              </div>
              {stats.popularSubjects.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Most active subjects this week</p>
                  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {stats.popularSubjects.map((s) => (
                      <li key={s.subject}>
                        {s.subject} · <span className="font-bold">{s.count}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {stats.activeAuthors7d === 0 && (
                <p className="text-[11px] text-slate-400">
                  No community activity in the last 7 days yet — encourage your students to publish and ask.
                </p>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Publish */}
      <Card className="dark:bg-slate-900 dark:border-slate-800">
        <CardHeader>
          <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-primary" /> Publish to the community
          </CardTitle>
          <CardDescription className="dark:text-slate-400">
            Announcements reach everyone; your name appears with a restrained Faculty attribution.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div role="radiogroup" aria-label="Post type" className="flex flex-wrap gap-2">
            {(
              [
                ['announcement', 'Announcement', Megaphone],
                ['discussion', 'Educational discussion', Newspaper],
                ['tutorial', 'Tutorial', CheckCircle2],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={pubType === value}
                onClick={() => setPubType(value)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors',
                  pubType === value
                    ? 'border-primary bg-primary/5 text-primary'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300',
                )}
              >
                <Icon className="h-3 w-3" /> {label}
              </button>
            ))}
          </div>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={300}
            placeholder={
              pubType === 'announcement'
                ? 'e.g. Midterm week schedule for Stage 3'
                : pubType === 'tutorial'
                  ? 'e.g. How to structure a proof by induction'
                  : 'e.g. On the importance of dimensional analysis'
            }
            aria-label="Title"
          />
          <textarea
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={20000}
            placeholder="Write your message to students…"
            aria-label="Content"
            className={fieldCls}
          />
          {publishMsg && (
            <p role="status" className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">{publishMsg}</p>
          )}
          {publishError && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">{publishError}</p>
          )}
          <div className="flex justify-end">
            <Button size="sm" className="text-xs font-semibold gap-1.5" onClick={publish} disabled={publishing || !title.trim() || !body.trim()}>
              {publishing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Publish
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Open student questions */}
      <Card className="dark:bg-slate-900 dark:border-slate-800">
        <CardHeader>
          <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <HelpCircle className="h-5 w-5 text-amber-500" /> Student questions awaiting an answer
          </CardTitle>
          <CardDescription className="dark:text-slate-400">
            Respond directly in the community thread. Answers carry Faculty attribution.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {questionsLoading ? (
            <div className="flex items-center justify-center py-8 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading questions…
            </div>
          ) : questions.length === 0 ? (
            <p className="text-center py-8 text-xs italic text-slate-400">
              No unanswered questions right now.
            </p>
          ) : (
            questions.map((q) => (
              <article key={q.id} className="rounded-xl border border-slate-100 dark:border-slate-800 p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <Link href={`/community/${q.id}`} className="text-sm font-bold text-slate-900 dark:text-slate-100 hover:text-primary line-clamp-1">
                      {q.title || q.content.slice(0, 80)}
                    </Link>
                    <p className="text-[11px] text-slate-400">
                      {q.author_name} · {q.subject || 'General'}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" className="h-7 shrink-0 text-[11px] font-semibold" onClick={() => { setReplyTo(replyTo === q.id ? null : q.id); setReplyDraft(q.id === replyTo ? '' : replyDraft); }}>
                    Respond
                  </Button>
                </div>
                {!q.title && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">{q.content}</p>
                )}
                {replyTo === q.id && (
                  <div className="space-y-2 pt-1">
                    <label htmlFor={`teacher-reply-${q.id}`} className="sr-only">
                      Your response
                    </label>
                    <textarea
                      id={`teacher-reply-${q.id}`}
                      rows={3}
                      value={replyDraft}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      placeholder="Give a precise, encouraging answer…"
                      className={fieldCls}
                    />
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="ghost" className="text-xs" onClick={() => setReplyTo(null)}>
                        Cancel
                      </Button>
                      <Button size="sm" className="text-xs font-semibold" disabled={replyBusy || !replyDraft.trim()} onClick={() => sendReply(q)}>
                        {replyBusy && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />} Send response
                      </Button>
                    </div>
                  </div>
                )}
              </article>
            ))
          )}
          {replyError && (
            <p role="alert" className="flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
              <AlertCircle className="h-3.5 w-3.5" /> {replyError}{' '}
              <button type="button" onClick={load} className="inline-flex items-center gap-1 font-semibold underline"><RotateCw className="h-3 w-3" /> Retry</button>
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
