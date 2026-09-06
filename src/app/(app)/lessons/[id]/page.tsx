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
import { detectContentDir, isRtlLanguage } from '@/lib/i18n/direction';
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
        <div className="h-24 bg-slate-100 dark:bg-slate-800 rounded-md animate-pulse mt-4" />
        <div className="h-64 bg-slate-100 dark:bg-slate-800 rounded-md animate-pulse" />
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
  const lessonDir = detectContentDir(`${lesson.title} ${lesson.subject}`, lesson.language);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Breadcrumb — minimal editorial */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0 rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
            onClick={() => router.push('/lessons')}
            aria-label="Back to lessons"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">{lesson.subject}</span>
              <span className="h-1 w-1 rounded-full bg-slate-300" aria-hidden />
              <span className="text-[11px] text-slate-500">
                {lesson.stage} · Level {lesson.level}
              </span>
            </div>
            <h1 dir={lessonDir} lang={lesson.language || undefined} className="text-[17px] sm:text-[19px] font-semibold text-slate-900 dark:text-slate-100 tracking-tight truncate break-words">
              {lesson.title}
            </h1>
          </div>
        </div>
        <Link
          href={`/ai-tutor?lesson=${encodeURIComponent(lesson.title)}&part=${encodeURIComponent(
            currentPart?.title || '',
          )}`}
          className="hidden sm:block shrink-0"
        >
          <Button variant="outline" size="sm" className="gap-1.5 text-xs font-medium">
            <Bot className="h-3.5 w-3.5" /> Ask tutor
          </Button>
        </Link>
      </div>

      {/* Progress — subtle, not card-heavy */}
      <div className="flex items-center gap-3 text-[11px] text-slate-500 font-medium">
        <span className="flex items-center gap-1.5 shrink-0">
          <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden />
          {hasPlan ? `${parts.length} of ${totalParts} parts` : 'Planning…'}
        </span>
        <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden max-w-[220px] ml-auto">
          <div className="h-full bg-slate-900 dark:bg-white transition-all" style={{ width: `${progressPct}%` }} />
        </div>
        <span className="tabular-nums">{progressPct}%</span>
      </div>

      {/* Body: outline + reader — editorial 1:3, outline as quiet index */}
      <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-6 lg:gap-8 items-start">
        {/* Outline / navigation — paper index */}
        <aside className="lg:sticky lg:top-6 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
          <p className="px-2 py-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 flex items-center gap-1.5">
            <ListChecks className="h-3 w-3" /> Contents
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
              const bpDir = detectContentDir(bp.title || '', lesson.language);
              return (
                <button
                  key={n}
                  type="button"
                  dir={bpDir}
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
                  <span dir={bpDir} className="truncate break-words">
                    {bp.title}
                  </span>
                  {isGeneratingThis(n) && (
                    <Sparkles className="h-3 w-3 text-primary animate-pulse ml-auto shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
          )}
        </aside>

        {/* Reader — the paper document */}
        <main className="min-w-0 space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
            <div className="h-[3px] w-full bg-slate-900 dark:bg-slate-100" />
            {/* Reader header — quiet, editorial */}
            <div className="px-6 sm:px-8 py-3 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[11px] font-medium tracking-wide text-slate-500">
                <span className="hidden sm:inline">Part</span>
                {planning
                  ? 'Planning…'
                  : currentPart
                    ? `${currentPart.part_number} of ${totalParts || '…'} · ${currentPart.title}`
                    : generating
                      ? `${generating} of ${totalParts || '…'}`
                      : hasPlan
                        ? `1 of ${totalParts || '…'}`
                        : 'Planning…'}
              </div>
              {currentPart && (
                <span className="text-[11px] font-medium tabular-nums text-slate-400">
                  {currentPart.part_number} / {totalParts}
                </span>
              )}
            </div>

            {/* Content — editorial measure, breathing */}
            <div className="px-5 py-7 sm:px-8 sm:py-8 lg:px-9">
              {planning && <PlanningState title={lesson.title} />}

              {planError && !planning && (
                <div className="rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-4 flex items-start gap-3">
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
                  {currentPart && (() => {
                    const partDir = detectContentDir(`${currentPart.title} ${currentPart.summary || ''}`, lesson.language);
                    return (
                      <div dir={partDir} lang={lesson.language || undefined} className="mb-7 space-y-2.5 max-w-[66ch]">
                        <p className="text-[11px] font-medium tracking-[0.12em] uppercase text-slate-400">
                          {lesson.subject} · {lesson.title}
                        </p>
                        <h2 className="text-[22px] sm:text-[24px] font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.2] break-words">
                          {currentPart.title}
                        </h2>
                        {currentPart.summary && (
                          <p className="text-[13px] leading-relaxed text-slate-600 dark:text-slate-400 border-s-2 border-slate-200 dark:border-slate-700 ps-3 break-words">
                            {currentPart.summary}
                          </p>
                        )}
                      </div>
                    );
                  })()}
                  {currentPart?.content?.sections?.map((section, i) => (
                    <LessonSectionRenderer key={i} section={section} language={lesson.language} />
                  ))}

                  {/* next-part generation stripping while keeping this part visible */}
                  {generating !== null && currentPart && (
                    <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-4 flex items-center gap-3 mt-2">
                      <Loader2 className="h-4 w-4 text-primary animate-spin shrink-0" />
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Preparing Part {generating} of your lesson…
                      </p>
                    </div>
                  )}
                </>
              ) : null}

              {genError && (
                <div className="rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-4 flex items-start gap-3">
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
        <div className="h-24 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-blue-900 rounded-md animate-pulse mt-4" />
        <div className="h-4 w-full bg-slate-100 dark:bg-slate-800 rounded animate-pulse mt-2" />
      </div>
      <p className="text-[10px] text-slate-400 flex items-center gap-1.5">
        <BookOpen className="h-3 w-3" /> Already-written pages are never rewritten.
      </p>
    </div>
  );
}