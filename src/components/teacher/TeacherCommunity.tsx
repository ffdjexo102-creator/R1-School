'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Loader2,
  Send,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { R1Section, R1Empty, R1Loading, R1Error, R1Note, R1StatLedger } from '@/components/r1/R1';
import { R1Textarea } from '@/components/r1/R1Forms';
import { useAuth } from '@/context/AuthContext';
import {
  addComment,
  createAcademicPost,
  getTeacherCommunityStats,
  getUnansweredQuestions,
  type AcademicPostRow,
  type TeacherCommunityStats,
} from '@/lib/community/api';

function Stat({
  value,
  label,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  value: number;
  label: string;
}) {
  return (
    <div>
      <dt className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">{label}</dt>
      <dd className="font-display text-[20px] tabular-nums text-slate-900 dark:text-white">{value}</dd>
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
    <div className="space-y-10">
      {/* Analytics */}
      <R1Section label="Community pulse" hint="Live academic-activity numbers">
          {statsError ? (
            <R1Error message={statsError} />
          ) : !stats ? (
            <R1Loading label="Loading statistics" rows={2} />
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-4 border-t border-slate-200 pt-4 text-center dark:border-slate-800 sm:text-left lg:grid-cols-5">
                <Stat value={stats.activeAuthors7d} label="Active students (7 days)" />
                <Stat value={stats.questionsUnanswered} label="Unanswered questions" />
                <Stat value={stats.questionsTotal} label="Questions asked" />
                <Stat value={stats.papersCount} label="Scientific papers" />
                <Stat value={stats.projectsCount} label="Projects shared" />
              </dl>
              {stats.popularSubjects.length > 0 && (
                <div className="mt-4">
                  <p className="r1-section-label text-slate-400 dark:text-slate-500">Most active subjects this week</p>
                  <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {stats.popularSubjects.map((s) => (
                      <li key={s.subject} className="tabular-nums">
                        {s.subject} · <span className="font-semibold">{s.count}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {stats.activeAuthors7d === 0 && (
                <R1Note className="mt-3">
                  No community activity in the last 7 days yet — encourage your students to publish and ask.
                </R1Note>
              )}
            </>
          )}
      </R1Section>

      {/* Publish */}
      <R1Section label="Publish to the community" hint="Faculty attribution">
          <p className="mt-2 text-xs leading-relaxed text-slate-500">
            Announcements reach everyone; your name appears with a restrained Faculty attribution.
          </p>
          <div role="radiogroup" aria-label="Post type" className="mt-3 flex flex-wrap gap-1.5">
            {(
              [
                ['announcement', 'Announcement'],
                ['discussion', 'Educational discussion'],
                ['tutorial', 'Tutorial'],
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                type="button"
                size="sm"
                variant={pubType === value ? 'default' : 'outline'}
                onClick={() => setPubType(value)}
                aria-pressed={pubType === value}
                className="text-xs"
              >
                {label}
              </Button>
            ))}
          </div>
          <div className="mt-3 space-y-3">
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
          <R1Textarea
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={20000}
            placeholder="Write your message to students…"
            aria-label="Content"
          />
          {publishMsg && (
            <p role="status" className="border-t border-slate-200 pt-3 text-xs font-medium text-slate-700 dark:border-slate-800 dark:text-slate-300">{publishMsg}</p>
          )}
          {publishError && <R1Error message={publishError} />}
          <div className="flex justify-end">
            <Button size="sm" className="gap-1.5 text-xs font-semibold min-h-[44px]" onClick={publish} disabled={publishing || !title.trim() || !body.trim()}>
              {publishing ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />} Publish
            </Button>
          </div>
          </div>
      </R1Section>

      {/* Open student questions */}
      <R1Section label="Student questions" hint="Awaiting an answer">
          <p className="mt-2 text-xs leading-relaxed text-slate-500">
            Respond directly in the community thread. Answers carry Faculty attribution.
          </p>
          {questionsLoading ? (
            <R1Loading label="Loading questions" rows={2} />
          ) : questions.length === 0 ? (
            <R1Empty title="No unanswered questions right now." />
          ) : (
            <ol className="mt-1">
            {questions.map((q, i) => (
              <li key={q.id} className="border-t border-slate-200 py-4 last:border-b dark:border-slate-800">
                <div className="flex items-start gap-4">
                  <span className="w-7 shrink-0 font-display text-[13px] tabular-nums text-slate-300 dark:text-slate-600" aria-hidden="true">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/community/${q.id}`} className="block truncate text-[14px] font-semibold text-slate-900 hover:underline hover:underline-offset-4 dark:text-slate-100">
                      {q.title || q.content.slice(0, 80)}
                    </Link>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {q.author_name} · {q.subject || 'General'}
                    </p>
                    {!q.title && (
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{q.content}</p>
                    )}
                  </div>
                  <Button size="sm" variant="outline" className="h-8 shrink-0 text-xs min-h-[44px] w-full sm:w-auto" onClick={() => { setReplyTo(replyTo === q.id ? null : q.id); setReplyDraft(q.id === replyTo ? '' : replyDraft); }}>
                    Respond
                  </Button>
                </div>
                {replyTo === q.id && (
                  <div className="mt-3 space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                    <R1Textarea
                      id={`teacher-reply-${q.id}`}
                      rows={3}
                      value={replyDraft}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      placeholder="Give a precise, encouraging answer…"
                      aria-label="Your response"
                    />
                    <div className="flex justify-end gap-2 r1-form-actions">
                      <Button size="sm" variant="ghost" className="text-xs min-h-[44px]" onClick={() => setReplyTo(null)}>
                        Cancel
                      </Button>
                      <Button size="sm" className="text-xs font-semibold min-h-[44px]" disabled={replyBusy || !replyDraft.trim()} onClick={() => sendReply(q)}>
                        {replyBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />} Send response
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
            </ol>
          )}
          {replyError && <R1Error message={replyError} onRetry={load} />}
      </R1Section>
    </div>
  );
}
