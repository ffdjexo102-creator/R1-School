'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Search,
  BookOpenCheck,
  BookOpen,
  ChevronRight,
  Loader2,
  Clock,
  GraduationCap,
  AlertCircle,
  Trash2,
  FileText,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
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

function LessonPreview({ lesson, onDeleted }: { lesson: AiLesson; onDeleted: () => void }) {
  const [deleting, setDeleting] = useState(false);
  const parts = Array.isArray(lesson.blueprint) ? lesson.blueprint : [];
  const isPlanning = lesson.status === 'planning' || parts.length === 0;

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
    <Link href={`/lessons/${lesson.id}`} className="block group">
      <Card className="p-5 h-full flex flex-col gap-3.5 rounded-xl border-slate-200/70 dark:border-slate-800 hover:shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-all">
        <div className="flex items-start justify-between gap-3">
          <div className="h-8 w-8 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 flex items-center justify-center shrink-0 text-[11px] font-bold">
            {lesson.subject.charAt(0).toUpperCase()}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-500">{lesson.stage} · Level {lesson.level}</span>
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="h-7 w-7 rounded-md flex items-center justify-center text-slate-300 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
              title="Delete lesson"
              aria-label="Delete lesson"
            >
              {deleting ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Trash2 className="h-3 w-3" />
              )}
            </button>
          </div>
        </div>

        <div className="min-w-0 space-y-1">
          <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-[15px] leading-tight line-clamp-2 group-hover:text-slate-700 dark:group-hover:text-slate-200 transition-colors">
            {lesson.title}
          </h3>
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{lesson.subject}</p>
        </div>

        <div className="mt-auto flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
            {isPlanning ? (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Not planned yet
              </>
            ) : (
              <>
                <BookOpen className="h-3 w-3 text-slate-400" /> {parts.length} parts
              </>
            )}
          </span>
          <span className="text-[11px] text-slate-400 flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {new Date(lesson.created_at).toLocaleDateString([], {
              month: 'short',
              day: 'numeric',
            })}
          </span>
        </div>
      </Card>
    </Link>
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
            // Auto-suggest subject from specialization if user hasn't picked one
            if (wData.welcome.specialization && subject === 'Any subject') {
              const specName = getSpecialization(wData.welcome.specialization)?.name;
              if (specName && SUBJECT_OPTIONS.includes(specName)) {
                // keep 'Any subject' to avoid surprise, but hint via placeholder
              }
            }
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

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Hero / Course Generator — premium editorial, single clear action */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
        <div className="h-[3px] w-full bg-slate-900 dark:bg-slate-100" />
        <div className="p-7 sm:p-8 lg:p-9">
        <div className="flex items-center gap-2 mb-4">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-slate-900 text-white dark:bg-white dark:text-slate-900 shrink-0">
            <BookOpenCheck className="h-3.5 w-3.5" />
          </span>
          <span className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
            R1 Course Generator
          </span>
          {welcomeInfo?.specialization && (
            <Badge variant="secondary" className="ml-auto text-[10px] hidden sm:inline-flex font-medium rounded-full">
              {getSpecialization(welcomeInfo.specialization)?.name ?? welcomeInfo.specialization}
              {welcomeInfo.educationLevel ? ` • ${welcomeInfo.educationLevel}` : ''}
            </Badge>
          )}
        </div>
        <h1 className="text-[22px] sm:text-[26px] font-bold text-slate-900 dark:text-slate-100 tracking-[-0.02em] leading-[1.15] mb-3 max-w-[22ch]">
          Create a structured course — <span className="font-normal text-slate-400 dark:text-slate-400">tailored to you</span>
        </h1>
        <p className="text-[13px] leading-[1.6] text-slate-500 dark:text-slate-400 mb-7 max-w-[58ch]">
          Enter a topic or learning objective. R1 builds a coherent digital textbook — sections, examples, tables and practice — shaped by your education level and stage.
        </p>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 sm:items-center">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" aria-hidden="true" />
              <Input
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                placeholder="What do you want to learn — e.g. “Complex Numbers”"
                className="pl-10 h-[46px] sm:h-12 bg-white dark:bg-slate-900 text-[13.5px] font-[450] placeholder:text-slate-400 placeholder:font-normal border-slate-200 dark:border-slate-700 shadow-sm focus-visible:ring-2 focus-visible:ring-slate-900/10 focus-visible:border-slate-300 dark:focus-visible:ring-white/10 dark:focus-visible:border-slate-600 transition-[border-color,box-shadow]"
              />
            </div>
            <Button
              onClick={handleSearch}
              disabled={!topic.trim() || creating}
              className="h-11 sm:h-12 px-6 font-semibold text-[13px] gap-2 shadow-sm shrink-0 w-full sm:w-auto justify-center disabled:bg-slate-100 disabled:text-slate-400 disabled:border disabled:border-slate-200 disabled:shadow-none disabled:opacity-100 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 dark:disabled:border-slate-700"
            >
              {creating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <BookOpenCheck className="h-3.5 w-3.5" />
              )}
              {creating ? 'Creating…' : 'Create course'}
            </Button>
          </div>

          {/* Academic context — compact editorial control group */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500 shrink-0">Context</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <Select
                size="sm"
                className="min-w-[128px] sm:min-w-[136px]"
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
                className="min-w-[104px] sm:min-w-[112px]"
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
                className="min-w-[124px] sm:min-w-[132px]"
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
            <span className="hidden sm:inline-flex ml-auto items-center gap-2 pl-3 border-l border-slate-200 dark:border-slate-700 text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
              {r1MatchesSubject && r1Snapshot ? (
                <span className="inline-flex items-center gap-1.5 text-primary dark:text-blue-400 font-semibold">
                  <BookOpenCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                  R1 placement: {r1Snapshot.domain.name} — Stage {r1Snapshot.placement.stage_number}
                  <span className="h-1 w-1 rounded-full bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
                  Level {r1Snapshot.placement.level_number}
                </span>
              ) : (
                <>
                  Level {level}
                  <span className="h-1 w-1 rounded-full bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
                  {stage}
                </>
              )}
            </span>
            <span className="inline-flex sm:hidden w-full items-center gap-1.5 text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400 pt-1">
              {r1MatchesSubject && r1Snapshot ? (
                <span className="inline-flex items-center gap-1.5 text-primary dark:text-blue-400 font-semibold">
                  <BookOpenCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                  R1 placement: {r1Snapshot.domain.name} — Stage {r1Snapshot.placement.stage_number} • Level {r1Snapshot.placement.level_number}
                </span>
              ) : (
                <>
                  Level {level} <span className="h-1 w-1 rounded-full bg-slate-300 dark:bg-slate-600" aria-hidden="true" /> {stage}
                </>
              )}
            </span>
          </div>
        </div>

        {createError && (
          <div className="mt-5 rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-4 flex items-start gap-3">
            <AlertCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="text-xs font-semibold text-red-600 dark:text-red-400">Lesson creation failed</p>
              <p className="text-[11px] text-red-500/80 mt-0.5">{createError}</p>
            </div>
            <Button size="sm" variant="outline" className="text-[11px]" onClick={handleSearch}>
              Retry
            </Button>
          </div>
        )}

        {result && (
          <div className="mt-5 rounded-md border border-primary/20 bg-primary/5 dark:bg-primary/10 p-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="h-11 w-11 rounded-md bg-primary text-white flex items-center justify-center shrink-0 shadow-sm">
                <BookOpen className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-bold text-slate-900 dark:text-slate-100 text-base">
                    {result.title}
                  </h3>
                  <Badge className="text-[10px]">{result.subject}</Badge>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {result.stage} • Level {result.level} • R1 University will plan this lesson and start
                  writing Part 1 when you open it.
                </p>
              </div>
              <Button
                onClick={() => router.push(`/lessons/${result.id}`)}
                className="gap-1.5 font-semibold text-xs shrink-0"
              >
                Open Lesson <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
        </div>
      </div>

      {/* My lessons */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <GraduationCap className="h-4 w-4 text-primary" /> My Lessons
          </h2>
          <span className="text-[11px] text-slate-400">{myLessons.length} lesson(s)</span>
        </div>

        {loadingLessons ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[0, 1, 2].map((i) => (
              <Card key={i} className="p-4 h-32 animate-pulse">
                <div className="h-9 w-9 rounded-md bg-slate-100 dark:bg-slate-800" />
                <div className="h-3.5 w-3/4 bg-slate-100 dark:bg-slate-800 rounded mt-3" />
                <div className="h-2.5 w-1/2 bg-slate-100 dark:bg-slate-800 rounded mt-2" />
              </Card>
            ))}
          </div>
        ) : myLessons.length === 0 ? (
          <div className="rounded-md border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
            <FileText className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
            <p className="text-xs text-slate-400">
              No lessons yet. Search a topic above and R1 University will write your first lesson.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {myLessons.map((lesson) => (
              <LessonPreview
                key={lesson.id}
                lesson={lesson}
                onDeleted={refreshLessons}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}