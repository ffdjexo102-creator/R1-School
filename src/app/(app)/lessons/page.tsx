'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Search,
  Sparkles,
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
      <Card className="p-4 h-full flex flex-col gap-3 hover:shadow-elevated hover:border-blue-200 dark:hover:border-blue-900 transition-all">
        <div className="flex items-start justify-between gap-2">
          <div className="h-9 w-9 rounded-xl bg-blue-50 dark:bg-blue-950 text-primary dark:text-blue-400 border border-blue-100 dark:border-blue-900 flex items-center justify-center shrink-0">
            <FileText className="h-4 w-4" />
          </div>
          <div className="flex items-center gap-1">
            <Badge variant="secondary" className="text-[10px]">
              {lesson.stage} • Level {lesson.level}
            </Badge>
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="h-8 w-8 rounded-md flex items-center justify-center text-slate-300 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors"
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

        <div className="min-w-0">
          <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm truncate group-hover:text-primary transition-colors">
            {lesson.title}
          </h3>
          <p className="text-[10px] text-slate-400 mt-0.5">{lesson.subject}</p>
        </div>

        <div className="mt-auto flex items-center justify-between text-[10px] text-slate-400">
          {isPlanning ? (
            <span className="flex items-center gap-1">
              <Sparkles className="h-3 w-3 text-primary" /> Not planned yet
            </span>
          ) : (
            <span className="flex items-center gap-1">
              <BookOpen className="h-3 w-3" /> {parts.length} parts
            </span>
          )}
          <span className="flex items-center gap-1">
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
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Hero / Search */}
      <div className="rounded-3xl border border-blue-100 dark:border-blue-950 bg-gradient-to-br from-blue-50/80 via-white to-white dark:from-blue-950/40 dark:via-slate-900 dark:to-slate-900 p-6 sm:p-8 shadow-card">
        <div className="flex items-center gap-2 mb-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <span className="text-[10px] font-bold uppercase tracking-widest text-primary dark:text-blue-400">
            AI-generated lessons
          </span>
        </div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight mb-1">
          Search any topic. Get a real lesson.
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
          Type a topic such as “Complex Numbers” — R1 University creates the lesson instantly, then
          plans and writes it one part at a time as you study, like a digital textbook.
        </p>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                placeholder="Search a topic — e.g. “Complex Numbers”"
                className="pl-9 h-11 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <Button
              onClick={handleSearch}
              disabled={!topic.trim() || creating}
              className="h-11 px-5 font-semibold text-xs gap-2 shadow-sm"
            >
              {creating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {creating ? 'Creating…' : 'Create Lesson'}
            </Button>
          </div>

          {/* Academic context */}
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="text-slate-400 font-medium">Context:</span>
            <Select
              size="sm"
              className="w-auto"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            >
              {SUBJECT_OPTIONS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
            <Select
              size="sm"
              className="w-auto"
              value={stage}
              onChange={(e) => setStage(e.target.value)}
            >
              {STAGE_OPTIONS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
            <Select
              size="sm"
              className="w-auto"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
            >
              {LANG_OPTIONS.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </Select>
            <span className="text-slate-400 ml-auto hidden sm:inline">
              {r1MatchesSubject && r1Snapshot ? (
                <span className="inline-flex items-center gap-1 text-primary dark:text-blue-400 font-semibold">
                  <Sparkles className="h-3 w-3" />
                  R1 placement: {r1Snapshot.domain.name} — Stage {r1Snapshot.placement.stage_number}{' '}
                  • Level {r1Snapshot.placement.level_number}
                </span>
              ) : (
                <>Level {level} • {stage}</>
              )}
            </span>
          </div>
        </div>

        {createError && (
          <div className="mt-5 rounded-2xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-4 flex items-start gap-3">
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
          <div className="mt-5 rounded-2xl border border-primary/30 bg-gradient-to-br from-blue-50 to-white dark:from-blue-950/50 dark:to-slate-900 p-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="h-11 w-11 rounded-2xl bg-primary text-white flex items-center justify-center shrink-0 shadow-sm">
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
                <div className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800" />
                <div className="h-3.5 w-3/4 bg-slate-100 dark:bg-slate-800 rounded mt-3" />
                <div className="h-2.5 w-1/2 bg-slate-100 dark:bg-slate-800 rounded mt-2" />
              </Card>
            ))}
          </div>
        ) : myLessons.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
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