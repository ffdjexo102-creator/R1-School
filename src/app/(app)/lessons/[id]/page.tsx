'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Sparkles,
  Loader2,
  Bot,
  ListChecks,
  FileText,
  GraduationCap,
  BookMarked,
  AlertCircle,
  RotateCw,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import { LessonSectionRenderer } from '@/components/lessons/LessonSectionRenderer';
import { useAuth } from '@/context/AuthContext';
import {
  getLessonById,
  getLessonParts,
  requestLessonBlueprint,
  requestLessonPart,
} from '@/lib/supabase/lessons';
import { AiLesson, AiLessonPart } from '@/lib/lessons/types';

export default function LessonReaderPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const lessonId = params?.id ?? '';

  const [lesson, setLesson] = useState<AiLesson | null>(null);
  const [parts, setParts] = useState<AiLessonPart[]>([]);
  const [currentPart, setCurrentPart] = useState<AiLessonPart | null>(null);
  const [loading, setLoading] = useState(true);
  const [planning, setPlanning] = useState(false);
  const [planError, setPlanError] = useState('');
  const [generating, setGenerating] = useState<number | null>(null);
  const [genError, setGenError] = useState('');
  const [notFound, setNotFound] = useState(false);

  const totalParts = Array.isArray(lesson?.blueprint) ? lesson.blueprint.length : 0;
  const hasPlan = totalParts > 0;
  const progressPct = totalParts > 0 ? Math.round((parts.length / totalParts) * 100) : 0;

  // ── Plan the lesson blueprint (once) when the student opens the lesson ─────
  const planLesson = useCallback(async (les: AiLesson): Promise<AiLesson | null> => {
    setPlanning(true);
    setPlanError('');
    try {
      const { lesson: planned } = await requestLessonBlueprint(les.id);
      setLesson(planned);
      return planned;
    } catch (err: any) {
      console.error('[lessons:reader] planning failed', err);
      setPlanError(err?.message || 'Could not plan this lesson. Please try again.');
      return null;
    } finally {
      setPlanning(false);
    }
  }, []);

  // ── Initial load: lesson + already-generated parts ─────────────────────────
  useEffect(() => {
    if (!lessonId) return;
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    (async () => {
      try {
        const [les, ps] = await Promise.all([getLessonById(lessonId), getLessonParts(lessonId)]);
        if (cancelled) return;
        if (!les) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        setLesson(les);
        setParts(ps);
        setLoading(false);

        const hasPlan = Array.isArray(les.blueprint) && les.blueprint.length > 0;
        if (!hasPlan) {
          // First open — plan the outline first, then start Part 1.
          void planAndStart(les);
          return;
        }

        // Blueprint exists — jump to the requested part or resume where we left off.
        const jumpPart = Number(searchParams.get('part') || '');
        const targetIdx =
          Number.isInteger(jumpPart) && jumpPart >= 1
            ? ps.findIndex((p) => p.part_number === jumpPart)
            : ps.length - 1;
        if (targetIdx >= 0 && ps[targetIdx]) setCurrentPart(ps[targetIdx]);
        if (ps.length === 0) {
          void generatePart(1);
        }
      } catch (err) {
        console.error('[lessons:reader] load failed', err);
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonId]);

  // ── Load a part — cached from DB or generated (exactly one at a time) ──────
  const generatePart = useCallback(
    async (partNumber: number) => {
      if (!lessonId || generating !== null) return;
      setGenerating(partNumber);
      setGenError('');
      try {
        const { part } = await requestLessonPart(lessonId, partNumber);
        setParts((prev) => {
          const without = prev.filter((p) => p.part_number !== partNumber);
          return [...without, part].sort((a, b) => a.part_number - b.part_number);
        });
        setCurrentPart(part);
      } catch (err: any) {
        console.error('[lessons:reader] part generation failed', err);
        setGenError(err?.message || 'Could not prepare this part. Please try again.');
      } finally {
        setGenerating(null);
      }
    },
    [lessonId, generating],
  );

  const planAndStart = useCallback(
    async (les: AiLesson) => {
      const planned = await planLesson(les);
      if (!planned) return;
      const ps = await getLessonParts(planned.id).catch(() => []);
      setParts(ps);
      if (ps.length === 0) {
        void generatePart(1);
      } else {
        setCurrentPart(ps[ps.length - 1]);
      }
    },
    [planLesson, generatePart],
  );

  const goToPart = useCallback(
    (partNumber: number) => {
      const existing = parts.find((p) => p.part_number === partNumber);
      if (existing) {
        setCurrentPart(existing);
        return;
      }
      void generatePart(partNumber);
    },
    [parts, generatePart],
  );

  const goNext = () => {
    if (!currentPart) return;
    goToPart(currentPart.part_number + 1);
  };
  const goPrev = () => {
    if (!currentPart || currentPart.part_number <= 1) return;
    setCurrentPart(parts.find((p) => p.part_number === currentPart.part_number - 1) ?? null);
  };

  // ── Loading skeleton ────────────────────────────────────────────────────────
  if (loading || !lesson) {
    return (
      <div className="space-y-5 max-w-5xl mx-auto">
        <div className="h-5 w-40 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
        <div className="h-9 w-2/3 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
        <div className="h-4 w-1/3 bg-slate-100 dark:bg-slate-800 rounded animate-pulse mt-2" />
        <div className="h-24 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse mt-4" />
        <div className="h-64 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="max-w-2xl mx-auto text-center py-16 space-y-4">
        <FileText className="h-12 w-12 text-slate-300 dark:text-slate-600 mx-auto" />
        <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Lesson not found</h1>
        <p className="text-xs text-slate-500 max-w-sm mx-auto">
          This lesson may have been deleted. Search a topic to plan a new one.
        </p>
        <Button onClick={() => router.push('/lessons')} className="gap-1.5 text-xs font-semibold">
          <BookMarked className="h-3.5 w-3.5" /> Back to Lessons
        </Button>
      </div>
    );
  }

  const blueprint = Array.isArray(lesson.blueprint) ? lesson.blueprint : [];
  const isGeneratingThis = (n: number) => generating === n;

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      {/* Breadcrumb */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 shrink-0"
            onClick={() => router.push('/lessons')}
            title="Back to Lessons"
          >
            <ChevronLeft className="h-5 w-5" />
          </Button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant="secondary" className="text-[10px]">{lesson.subject}</Badge>
              <span className="text-[11px] text-slate-400 truncate">
                {lesson.stage} • Level {lesson.level}
              </span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 tracking-tight truncate">
              {lesson.title}
            </h1>
          </div>
        </div>
        <Link
          href={`/ai-tutor?lesson=${encodeURIComponent(lesson.title)}&part=${encodeURIComponent(
            currentPart?.title || '',
          )}`}
          className="shrink-0"
        >
          <Button variant="ai" size="sm" className="gap-1.5 text-[11px] font-semibold">
            <Bot className="h-3.5 w-3.5" /> Ask AI Tutor
          </Button>
        </Link>
      </div>

      {/* Progress */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex items-center justify-between text-[11px] text-slate-400 font-medium mb-2">
          <span className="flex items-center gap-1.5">
            <BookOpen className="h-3.5 w-3.5 text-primary" />
            {hasPlan
              ? `${parts.length} of ${totalParts} parts generated`
              : 'Planning the lesson outline…'}
          </span>
          <span>{hasPlan ? `${progressPct}%` : '—'}</span>
        </div>
        <Progress value={progressPct} className="h-1.5" indicatorClassName="bg-primary" />
      </div>

      {/* Body: outline + reader */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5 items-start">
        {/* Outline / navigation */}
        <aside className="lg:col-span-1 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 lg:sticky lg:top-6">
          <p className="px-2 py-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
            <ListChecks className="h-3 w-3" /> Lesson outline
          </p>
          {!hasPlan ? (
            <div className="px-2 py-3 text-[11px] text-slate-400 flex items-center gap-2">
              <Loader2 className="h-3 w-3 animate-spin" /> Planning the outline…
            </div>
          ) : (
          <div className="space-y-0.5 max-h-[400px] overflow-y-auto">
            {blueprint.map((bp, i) => {
              const n = i + 1;
              const isActive = currentPart?.part_number === n;
              const isReady = parts.some((p) => p.part_number === n);
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => goToPart(n)}
                  disabled={isGeneratingThis(n) && !isReady}
                  className={cn(
                    'w-full text-left px-2 py-2.5 rounded-lg text-[11px] transition-colors flex items-center gap-2',
                    isActive
                      ? 'bg-primary/10 text-primary font-semibold'
                      : isReady
                        ? 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        : 'text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800',
                  )}
                >
                  <span
                    className={cn(
                      'h-5 w-5 rounded-md text-[9px] font-bold flex items-center justify-center shrink-0',
                      isActive
                        ? 'bg-primary text-white'
                        : isReady
                          ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border border-slate-200 dark:border-slate-700',
                    )}
                  >
                    {isReady ? '✓' : n}
                  </span>
                  <span className="truncate">{bp.title}</span>
                  {isGeneratingThis(n) && (
                    <Sparkles className="h-3 w-3 text-primary animate-pulse ml-auto shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
          )}
        </aside>

        {/* Reader — the paper page */}
        <main className="lg:col-span-3 space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-card">
            {/* Reader header strip */}
            <div className="px-6 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <GraduationCap className="h-3.5 w-3.5 text-primary" />
                {planning
                  ? 'Planning your lesson…'
                  : currentPart
                    ? `Part ${currentPart.part_number} of ${totalParts || '…'} — ${currentPart.title}`
                    : generating
                      ? `Part ${generating} of ${totalParts || '…'}`
                      : hasPlan
                        ? `Part 1 of ${totalParts || '…'}`
                        : 'Planning your lesson…'}
              </div>
              {currentPart && (
                <Badge variant="outline" className="text-[10px]">
                  {currentPart.part_number}/{totalParts}
                </Badge>
              )}
            </div>

            {/* Content area — main already pads the shell on mobile; only
                widen the gutters from sm up so the text column breathes. */}
            <div className="px-4 py-6 sm:px-8">
              {planning && <PlanningState title={lesson.title} />}

              {planError && !planning && (
                <div className="rounded-2xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-4 flex items-start gap-3">
                  <AlertCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                      This lesson could not be planned
                    </p>
                    <p className="text-[11px] text-red-500/80 mt-0.5">{planError}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-[11px] gap-1.5"
                    onClick={() => void planAndStart(lesson)}
                  >
                    <RotateCw className="h-3 w-3" /> Retry
                  </Button>
                </div>
              )}

              {currentPart || generating ? (
                <>
                  {generating !== null && !currentPart && (
                    <GeneratingState partNumber={generating} total={totalParts} />
                  )}
                  {currentPart && (
                    <div className="space-y-1 mb-6">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-primary mb-2">
                        {lesson.title}
                      </p>
                      <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                        {currentPart.title}
                      </h2>
                      {currentPart.summary && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 italic mt-1">
                          {currentPart.summary}
                        </p>
                      )}
                    </div>
                  )}
                  {currentPart?.content?.sections?.map((section, i) => (
                    <LessonSectionRenderer key={i} section={section} />
                  ))}

                  {/* next-part generation stripping while keeping this part visible */}
                  {generating !== null && currentPart && (
                    <div className="rounded-2xl border border-blue-100 dark:border-blue-950 bg-blue-50/50 dark:bg-blue-950/30 p-4 flex items-center gap-3 mt-2">
                      <Loader2 className="h-4 w-4 text-primary animate-spin shrink-0" />
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Preparing Part {generating} of your lesson…
                      </p>
                    </div>
                  )}
                </>
              ) : null}

              {genError && (
                <div className="rounded-2xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-4 flex items-start gap-3">
                  <AlertCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                      This part could not be prepared
                    </p>
                    <p className="text-[11px] text-red-500/80 mt-0.5">{genError}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-[11px] gap-1.5"
                    onClick={() => generating !== null && goToPart(generating)}
                  >
                    <RotateCw className="h-3 w-3" /> Retry
                  </Button>
                </div>
              )}
            </div>
          </div>

          {/* Previous / Next */}
          <div className="flex items-center justify-between gap-3">
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs font-semibold"
              disabled={
                !currentPart ||
                currentPart.part_number <= 1 ||
                generating !== null ||
                planning
              }
              onClick={goPrev}
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Previous
            </Button>
            <span className="text-[10px] text-slate-400">
              {planning
                ? 'Planning…'
                : `Part ${currentPart?.part_number ?? '-'} of ${totalParts || '-'}`}
            </span>
            <Button
              size="sm"
              className="gap-1.5 text-xs font-semibold"
              disabled={!currentPart || generating !== null || planning}
              onClick={goNext}
            >
              {generating === (currentPart?.part_number ?? 0) + 1 ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                'Next'
              )}
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </main>
      </div>
    </div>
  );
}

/** Polished "planning the lesson" state — no raw technical messages. */
function PlanningState({ title }: { title: string }) {
  return (
    <div className="space-y-5 py-6">
      <div className="flex items-center gap-3.5">
        <div className="relative flex h-9 w-9 shrink-0">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary/30" />
          <span className="relative inline-flex rounded-full h-9 w-9 bg-primary/10 border border-primary/40 items-center justify-center">
            <Sparkles className="h-4 w-4 text-primary animate-pulse" />
          </span>
        </div>
        <div>
          <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Planning “{title}”…
          </p>
          <p className="text-xs text-slate-400 mt-0.5">
            Designing the outline of your lesson — the first page will be written right after.
          </p>
        </div>
      </div>
      <div className="space-y-2.5">
        <div className="h-4 w-3/4 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
        <div className="h-4 w-1/2 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
        <div className="h-4 w-2/3 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
      </div>
      <p className="text-[10px] text-slate-400 flex items-center gap-1.5">
        <BookOpen className="h-3 w-3" /> Your lesson is only planned once — never again.
      </p>
    </div>
  );
}

/** Polished "preparing the next page" state — never raw technical messages. */
function GeneratingState({
  partNumber,
  total,
}: {
  partNumber: number;
  total: number;
}) {
  return (
    <div className="space-y-5 py-6">
      <div className="flex items-center gap-3.5">
        <div className="relative flex h-9 w-9 shrink-0">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary/30" />
          <span className="relative inline-flex rounded-full h-9 w-9 bg-primary/10 border border-primary/40 items-center justify-center">
            <Sparkles className="h-4 w-4 text-primary animate-pulse" />
          </span>
        </div>
        <div>
          <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Writing Part {partNumber} of {total || '?'}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">
            The next page of your textbook is being prepared…
          </p>
        </div>
      </div>
      <div className="space-y-2.5">
        <div className="h-4 w-full bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
        <div className="h-4 w-5/6 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
        <div className="h-4 w-4/6 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
        <div className="h-24 bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900 rounded-xl animate-pulse mt-4" />
        <div className="h-4 w-full bg-slate-100 dark:bg-slate-800 rounded animate-pulse mt-2" />
      </div>
      <p className="text-[10px] text-slate-400 flex items-center gap-1.5">
        <BookOpen className="h-3 w-3" /> Already-written pages are never rewritten.
      </p>
    </div>
  );
}