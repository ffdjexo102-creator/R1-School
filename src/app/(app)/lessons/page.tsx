'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Search,
  ArrowRight,
  ArrowUpRight,
  Loader2,
  AlertCircle,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/context/AuthContext';
import {
  getMyLessons,
  createLesson,
  deleteLesson,
} from '@/lib/supabase/lessons';
import { AiLesson } from '@/lib/lessons/types';
import type { R1Me } from '@/lib/r1/types';
import { getSpecialization } from '@/lib/r1/education';
import { R1Index, R1Masthead, R1Note, R1Section } from '@/components/r1/R1';

const SUBJECT_OPTIONS = [
  'Any subject',
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Computer Science',
  'English',
  'History',
  'Geography',
  'General Studies',
];

const STAGE_OPTIONS = ['Stage 1', 'Stage 2', 'Stage 3', 'Stage 4'];

const LANG_OPTIONS = [
  { value: 'en', label: 'English' },
  { value: 'ar', label: 'العربية (Arabic)' },
  { value: 'fr', label: 'Français (French)' },
];

function lessonState(lesson: AiLesson): { label: string; ready: boolean } {
  const parts = Array.isArray(lesson.blueprint) ? lesson.blueprint : [];
  if (lesson.status === 'planning' || parts.length === 0) {
    return { label: 'Not planned yet', ready: false };
  }
  return { label: `${parts.length} part${parts.length === 1 ? '' : 's'}`, ready: true };
}

function LessonRow({ lesson, index, onDeleted }: { lesson: AiLesson; index: number; onDeleted: () => void }) {
  const [deleting, setDeleting] = useState(false);
  const state = lessonState(lesson);

  const handleDelete = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm(`Delete "${lesson.title}"? Generated parts will be removed.`)) return;
    setDeleting(true);
    try {
      await deleteLesson(lesson.id);
      onDeleted();
    } catch {
      setDeleting(false);
    }
  };

  return (
    <li className="border-t border-slate-200 last:border-b dark:border-slate-800">
      <div className="group flex items-center gap-4 py-4">
        <R1Index n={index + 1} />
        <Link
          href={`/lessons/${lesson.id}`}
          className="min-w-0 flex-1"
          aria-label={`${lesson.title} — ${state.label}`}
        >
          <span className="block truncate text-[14px] font-semibold text-slate-900 group-hover:underline group-hover:underline-offset-4 dark:text-slate-100">
            {lesson.title}
          </span>
          <span className="mt-0.5 block truncate text-xs text-slate-500">
            {lesson.subject} · {lesson.stage} · Level {lesson.level} · {state.label}
            {' · '}
            {new Date(lesson.created_at).toLocaleDateString([], { month: 'short', day: 'numeric' })}
          </span>
        </Link>
        <button
          type="button"
          onClick={handleDelete}
          disabled={deleting}
          className="flex h-8 w-8 shrink-0 items-center justify-center text-slate-300 transition-colors hover:text-red-500 disabled:opacity-50"
          title="Delete lesson"
          aria-label={`Delete ${lesson.title}`}
        >
          {deleting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Trash2 className="h-3.5 w-3.5" />
          )}
        </button>
        <Link
          href={`/lessons/${lesson.id}`}
          className="hidden shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500 sm:block"
          aria-hidden="true"
          tabIndex={-1}
        >
          <ArrowUpRight className="h-4 w-4" />
        </Link>
      </div>
    </li>
  );
}

export default function LessonsPage() {
  const { user } = useAuth();
  const router = useRouter();

  const [topic, setTopic] = useState('');
  const [subject, setSubject] = useState('Any subject');
  const [stage, setStage] = useState(user?.stage || 'Stage 1');
  const [level, setLevel] = useState(user?.level ?? 1);
  const [language, setLanguage] = useState('en');
  const [r1, setR1] = useState<R1Me | null>(null);
  const [welcomeInfo, setWelcomeInfo] = useState<{ educationLevel: string | null; specialization: string | null; academicYear: string | null } | null>(null);
  const [myLessons, setMyLessons] = useState<AiLesson[]>([]);
  const [loadingLessons, setLoadingLessons] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [result, setResult] = useState<AiLesson | null>(null);

  useEffect(() => {
    if (user?.stage) setStage(user.stage);
  }, [user?.stage]);

  // The R1 placement is the authority for Stage/Level whenever the chosen
  // subject matches a domain the learner has been placed in (Mathematics,
  // Physics, Chemistry …). No LLM decision: the placement is computed by the
  // deterministic R1 engine.
  const r1Snapshot =
    r1 && r1.onboarded && r1.domain && r1.placement
      ? { domain: r1.domain, placement: r1.placement }
      : null;
  const r1MatchesSubject =
    r1Snapshot !== null &&
    subject !== 'Any subject' &&
    r1Snapshot.domain.name.toLowerCase() === subject.toLowerCase();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/r1/me');
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setR1(data.r1 ?? data);
      } catch {
        // R1 tables may not be provisioned yet — lessons work without them.
      }
      try {
        const wRes = await fetch('/api/r1/welcome/status');
        if (wRes.ok) {
          const wData = await wRes.json();
          if (!cancelled && wData?.welcome) {
            setWelcomeInfo({
              educationLevel: wData.welcome.educationLevel ?? null,
              specialization: wData.welcome.specialization ?? null,
              academicYear: wData.welcome.academicYear ?? null,
            });
          }
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // When the subject matches an R1 domain, default the lesson Stage/Level to
  // the learner's placement (re-applied whenever the subject changes).
  useEffect(() => {
    if (!r1 || !r1.onboarded || !r1.domain || !r1.placement) return;
    if (subject !== 'Any subject' && r1.domain.name.toLowerCase() === subject.toLowerCase()) {
      setStage(`Stage ${r1.placement.stage_number}`);
      setLevel(r1.placement.level_number);
    }
  }, [r1, subject]);

  const refreshLessons = useCallback(async () => {
    setLoadingLessons(true);
    try {
      setMyLessons(await getMyLessons());
    } catch (err) {
      console.error('[lessons:list]', err);
    } finally {
      setLoadingLessons(false);
    }
  }, []);

  useEffect(() => {
    if (user?.id) void refreshLessons();
  }, [user?.id, refreshLessons]);

  const handleSearch = async () => {
    const q = topic.trim();
    if (!q || creating) return;
    setCreating(true);
    setCreateError('');
    setResult(null);
    try {
      const { lesson } = await createLesson(q, {
        subject: subject === 'Any subject' ? undefined : subject,
        stage,
        level,
        language,
        educationLevel: welcomeInfo?.educationLevel ?? undefined,
        specialization: welcomeInfo?.specialization ?? undefined,
        academicYear: welcomeInfo?.academicYear ?? undefined,
      });
      setResult(lesson);
      void refreshLessons();
    } catch (err: any) {
      setCreateError(err?.message || 'Could not create the lesson. Please try again.');
    } finally {
      setCreating(false);
    }
  };

  const specName = welcomeInfo?.specialization
    ? (getSpecialization(welcomeInfo.specialization)?.name ?? welcomeInfo.specialization)
    : null;

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <R1Masthead
        kicker="R1 University · Study library"
        title="Lessons"
        lede="A structured course on any topic — planned to your education level, stage and language. Enter a topic below; R1 writes it as a textbook you can read part by part."
        meta={
          specName
            ? `${specName}${welcomeInfo?.educationLevel ? ` · ${welcomeInfo.educationLevel}` : ''} · ${stage} · Level ${level}`
            : `${stage} · Level ${level}`
        }
      />

      {/* ── New lesson — the single primary action, flat register entry ── */}
      <R1Section label="New lesson">
        <div className="border-t-2 border-slate-900 pt-5 dark:border-slate-100">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <Input
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                placeholder="What do you want to learn — e.g. “Complex Numbers”"
                aria-label="Lesson topic"
                className="h-12 bg-white pl-10 text-[13.5px] placeholder:text-slate-400 dark:bg-slate-900"
              />
            </div>
            <Button
              onClick={handleSearch}
              disabled={!topic.trim() || creating}
              className="h-11 shrink-0 justify-center px-6 text-[13px] font-semibold sm:h-12 sm:w-auto"
            >
              {creating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : null}
              {creating ? 'Creating…' : 'Create lesson'}
            </Button>
          </div>

          {/* Academic context — quiet control row on a hairline */}
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
              Context
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <Select
                size="sm"
                className="min-w-[128px]"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                aria-label="Subject"
              >
                {SUBJECT_OPTIONS.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
              <Select
                size="sm"
                className="min-w-[104px]"
                value={stage}
                onChange={(e) => setStage(e.target.value)}
                aria-label="Stage"
              >
                {STAGE_OPTIONS.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
              <Select
                size="sm"
                className="min-w-[124px]"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                aria-label="Language"
              >
                {LANG_OPTIONS.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </Select>
            </div>
            <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              {r1MatchesSubject && r1Snapshot ? (
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  R1 placement: {r1Snapshot.domain.name} — Stage {r1Snapshot.placement.stage_number} · Level {r1Snapshot.placement.level_number}
                </span>
              ) : (
                <>Level {level} · {stage}</>
              )}
            </span>
          </div>

          {createError && (
            <div className="mt-4 flex items-start gap-2 border-t border-slate-200 pt-4 text-[13px] text-red-700 dark:border-slate-800 dark:text-red-300" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p className="flex-1">{createError}</p>
              <button onClick={handleSearch} className="shrink-0 text-xs font-semibold underline underline-offset-4 hover:no-underline">
                Retry
              </button>
            </div>
          )}

          {result && (
            <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="flex items-center gap-4">
                <R1Index n={myLessons.length + 1} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold text-slate-900 dark:text-slate-100">
                    {result.title}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {result.subject} · {result.stage} · Level {result.level} — planned when you open it.
                  </p>
                </div>
                <Button
                  onClick={() => router.push(`/lessons/${result.id}`)}
                  size="sm"
                  className="shrink-0 gap-1.5 text-xs"
                >
                  Open <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </div>
      </R1Section>

      {/* ── My lessons — register ledger, not a card grid ── */}
      <R1Section
        label="My lessons"
        hint={loadingLessons ? undefined : `${myLessons.length} lesson${myLessons.length === 1 ? '' : 's'}`}
      >
        {loadingLessons ? (
          <ol className="mt-1" aria-live="polite" aria-label="Loading lessons">
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex items-center gap-4 border-t border-slate-200 py-4 last:border-b dark:border-slate-800">
                <span className="h-3 w-7 bg-slate-100 dark:bg-slate-800" aria-hidden="true" />
                <span className="flex-1 space-y-2" aria-hidden="true">
                  <span className="block h-3.5 w-2/3 bg-slate-100 dark:bg-slate-800" />
                  <span className="block h-2.5 w-1/3 bg-slate-100 dark:bg-slate-800" />
                </span>
              </li>
            ))}
          </ol>
        ) : myLessons.length === 0 ? (
          <div className="border-t border-slate-200 py-8 dark:border-slate-800">
            <p className="text-[13px] font-medium text-slate-700 dark:text-slate-300">No lessons yet.</p>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500">
              Search a topic above and R1 will write your first lesson, set to your stage and level.
            </p>
          </div>
        ) : (
          <ol className="mt-1">
            {myLessons.map((lesson, i) => (
              <LessonRow key={lesson.id} lesson={lesson} index={i} onDeleted={refreshLessons} />
            ))}
          </ol>
        )}
        {myLessons.length > 0 && (
          <R1Note className="mt-3">
            Lessons are planned once and written part by part — opening a lesson resumes where you left off.
          </R1Note>
        )}
      </R1Section>
    </div>
  );
}
