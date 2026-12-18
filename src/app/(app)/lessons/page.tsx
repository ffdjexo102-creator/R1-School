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
import { fetchR1Me } from '@/lib/r1/me-client';
import { getSpecialization } from '@/lib/r1/education';
import { R1Index, R1Masthead, R1Note, R1Section } from '@/components/r1/R1';
import { ConfirmDialog, useConfirm } from '@/components/ui/useConfirm';
import { useI18n, type MessageKey, type TranslateFn } from '@/lib/i18n/provider';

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

// The subject list is sent to the API verbatim (it is matched against the R1
// domain name), so the *value* must stay the stable English key. Only the
// visible label is localized — hence a separate table rather than translating
// the constant in place.
const SUBJECT_LABEL_KEYS: Record<string, MessageKey> = {
  'Any subject': 'lessons.anySubject',
  Mathematics: 'lessons.subject.mathematics',
  Physics: 'lessons.subject.physics',
  Chemistry: 'lessons.subject.chemistry',
  Biology: 'lessons.subject.biology',
  'Computer Science': 'lessons.subject.computerScience',
  English: 'lessons.subject.english',
  History: 'lessons.subject.history',
  Geography: 'lessons.subject.geography',
  'General Studies': 'lessons.subject.generalStudies',
};

const STAGE_LABEL_KEYS: Record<string, MessageKey> = {
  'Stage 1': 'courses.stage1',
  'Stage 2': 'courses.stage2',
  'Stage 3': 'courses.stage3',
  'Stage 4': 'courses.stage4',
};

function lessonState(lesson: AiLesson, t: TranslateFn): { label: string; ready: boolean } {
  const parts = Array.isArray(lesson.blueprint) ? lesson.blueprint : [];
  if (lesson.status === 'planning' || parts.length === 0) {
    return { label: t('lessons.notPlanned'), ready: false };
  }
  return {
    label: parts.length === 1 ? t('lessons.part', { count: parts.length }) : t('lessons.parts', { count: parts.length }),
    ready: true,
  };
}

function LessonRow({ lesson, index, onDeleted }: { lesson: AiLesson; index: number; onDeleted: () => void }) {
  const [deleting, setDeleting] = useState(false);
  const { t, formatNumber } = useI18n();
  const { open, dialogProps, confirm, close } = useConfirm();
  const state = lessonState(lesson, t);

  const handleDelete = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    confirm({
      title: t('nav.lessons'),
      message: t('lessons.deleteConfirm', { title: lesson.title }),
      confirmLabel: t('common.delete'),
      destructive: true,
      onConfirm: async () => {
        setDeleting(true);
        try {
          await deleteLesson(lesson.id);
          onDeleted();
        } catch {
          setDeleting(false);
        }
      },
    });
  };

  return (
    <li className="border-t border-[var(--color-border)] last:border-b">
      <div className="group flex items-center gap-4 py-4">
        <R1Index n={index + 1} />
        <Link
          href={`/lessons/${lesson.id}`}
          className="min-w-0 flex-1"
          aria-label={`${lesson.title} — ${state.label}`}
        >
          <span className="block truncate text-[14px] font-semibold text-[var(--color-text-primary)] group-hover:underline group-hover:underline-offset-4">
            {lesson.title}
          </span>
          <span className="mt-0.5 block truncate text-xs text-[var(--color-text-secondary)]">
            {lesson.subject} · {lesson.stage} · {t('lessons.levelOf', { level: formatNumber(lesson.level) })} · {state.label}
            {' · '}
            {new Date(lesson.created_at).toLocaleDateString([], { month: 'short', day: 'numeric' })}
          </span>
        </Link>
        <button
          type="button"
          onClick={handleDelete}
          disabled={deleting}
          className="flex h-8 w-8 shrink-0 items-center justify-center text-[var(--color-text-disabled)] transition-colors hover:text-[var(--color-text-error)] disabled:opacity-50"
          title={t('lessons.deleteLesson')}
          aria-label={t('lessons.deleteLessonAria', { title: lesson.title })}
        >
          {deleting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Trash2 className="h-3.5 w-3.5" />
          )}
        </button>
        <Link
          href={`/lessons/${lesson.id}`}
          className="hidden shrink-0 text-[var(--color-text-disabled)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--color-text-primary)] sm:block"
          aria-hidden="true"
          tabIndex={-1}
        >
          <ArrowUpRight className="h-4 w-4" />
        </Link>
      </div>
      <ConfirmDialog {...dialogProps} open={open} onCancel={close} />
    </li>
  );
}

export default function LessonsPage() {
  const { user } = useAuth();
  const router = useRouter();
  const { t, formatNumber } = useI18n();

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
        // Shared single-flight client with the gate fetches.
        const res = await fetchR1Me();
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
      setCreateError(err?.message || t('lessons.createFailed'));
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
        kicker={t('lessons.kicker')}
        title={t('nav.lessons')}
        lede={t('lessons.lede')}
        meta={
          specName
            ? `${specName}${welcomeInfo?.educationLevel ? ` · ${welcomeInfo.educationLevel}` : ''} · ${stage} · ${t('lessons.levelOf', { level: formatNumber(level) })}`
            : `${stage} · ${t('lessons.levelOf', { level: formatNumber(level) })}`
        }
        action={
          // The Course Generator has no sidebar row (spec: seven entries), so
          // Lessons is its entry point on every viewport — the two features
          // already hand off to each other via the lesson blueprint.
          <Link href="/courses" className="inline-flex">
            <Button variant="outline" size="sm" className="text-xs font-medium">{t('lessons.openCourses')}</Button>
          </Link>
        }
      />

      {/* ── New lesson — the single primary action, flat register entry ── */}
      <R1Section label={t('lessons.newLesson')}>
        <div className="border-t-2 border-[var(--color-border-emphasized)] pt-5">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-secondary)]" aria-hidden="true" />
              <Input
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                placeholder={t('lessons.topicPlaceholder')}
                aria-label={t('lessons.topicLabel')}
                className="h-12 ps-10 text-[13.5px]"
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
              {creating ? t('lessons.creating') : t('lessons.createLesson')}
            </Button>
          </div>

          {/* Academic context — quiet control row on a hairline */}
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[var(--color-border)] pt-4">
            <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]">
              {t('lessons.context')}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <Select
                size="sm"
                className="min-w-[128px]"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                aria-label={t('common.subject')}
              >
                {SUBJECT_OPTIONS.map((s) => (
                  <option key={s} value={s}>{t(SUBJECT_LABEL_KEYS[s] ?? 'common.subject')}</option>
                ))}
              </Select>
              <Select
                size="sm"
                className="min-w-[104px]"
                value={stage}
                onChange={(e) => setStage(e.target.value)}
                aria-label={t('common.stage')}
              >
                {STAGE_OPTIONS.map((s) => (
                  <option key={s} value={s}>{t(STAGE_LABEL_KEYS[s] ?? 'common.stage')}</option>
                ))}
              </Select>
              <Select
                size="sm"
                className="min-w-[124px]"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                aria-label={t('common.language')}
              >
                {LANG_OPTIONS.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </Select>
            </div>
            <span className="text-[11px] tabular-nums text-[var(--color-text-secondary)]">
              {r1MatchesSubject && r1Snapshot ? (
                <span className="font-semibold text-[var(--color-text-primary)]">
                  {t('lessons.r1Placement', {
                    domain: r1Snapshot.domain.name,
                    stage: formatNumber(r1Snapshot.placement.stage_number),
                    level: formatNumber(r1Snapshot.placement.level_number),
                  })}
                </span>
              ) : (
                <>{t('lessons.levelLabel', { level: formatNumber(level), stage })}</>
              )}
            </span>
          </div>

          {createError && (
            <div className="mt-4 flex items-start gap-2 border-t border-[var(--color-border-error)] bg-[var(--color-error-muted)] rounded-[var(--radius-element,8px)] p-3 text-[13px] text-[var(--color-on-error-muted)]" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p className="flex-1">{createError}</p>
              <button onClick={handleSearch} className="shrink-0 text-xs font-semibold underline underline-offset-4 hover:no-underline">
                {t('common.retry')}
              </button>
            </div>
          )}

          {result && (
            <div className="mt-4 border-t border-[var(--color-border)] pt-4">
              <div className="flex items-center gap-4">
                <R1Index n={myLessons.length + 1} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold text-[var(--color-text-primary)]">
                    {result.title}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
                    {t('lessons.plannedWhenOpen', {
                      subject: result.subject,
                      stage: result.stage,
                      level: formatNumber(result.level),
                    })}
                  </p>
                </div>
                <Button
                  onClick={() => router.push(`/lessons/${result.id}`)}
                  size="sm"
                  className="shrink-0 gap-1.5 text-xs"
                >
                  {t('lessons.open')} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </div>
      </R1Section>

      {/* ── My lessons — register ledger, not a card grid ── */}
      <R1Section
        label={t('lessons.myLessons')}
        hint={loadingLessons ? undefined : (myLessons.length === 1 ? t('lessons.part', { count: formatNumber(1) }) : t('lessons.parts', { count: formatNumber(myLessons.length) }))}
      >
        {loadingLessons ? (
          <ol className="mt-1" aria-live="polite" aria-label={t('lessons.loadingLessons')}>
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex items-center gap-4 border-t border-[var(--color-border)] py-4 last:border-b">
                <span className="h-3 w-7 rounded bg-[var(--color-background-surface)] animate-pulse" aria-hidden="true" />
                <span className="flex-1 space-y-2" aria-hidden="true">
                  <span className="block h-3.5 w-2/3 rounded bg-[var(--color-background-surface)] animate-pulse" />
                  <span className="block h-2.5 w-1/3 rounded bg-[var(--color-background-surface)] animate-pulse" />
                </span>
              </li>
            ))}
          </ol>
        ) : myLessons.length === 0 ? (
          <div className="border-t border-[var(--color-border)] py-8">
            <p className="text-[13px] font-medium text-[var(--color-text-primary)]">{t('lessons.noLessons')}</p>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-[var(--color-text-secondary)]">
              {t('lessons.noLessonsBody')}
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
            {t('lessons.lessonsPlannedNote')}
          </R1Note>
        )}
      </R1Section>
    </div>
  );
}
