// ─── R1 Course Generator: shared form + mode forms ───────────────────────────
// The generation form for each mode. Every form posts to its own route and
// receives a canonical HTML document, which goes straight into the shared
// store — so the editing model, the canvas and the history are identical no
// matter which mode produced the content.
//
// Two rules that were broken before and are now load-bearing:
//
//   1. Every visible string comes from the catalogue. The option lists, the
//      validation messages, the step labels and the history labels were all
//      English literals, so the forms stayed in English inside an Arabic UI.
//   2. Spacing uses logical properties (ps/pe/start/end). The forms live inside
//      the document direction, so physical `left`/`right` would put the search
//      icon and the file button on the wrong side in Arabic.

'use client';

import React, { useRef, useState } from 'react';
import { Select as CustomSelect } from '@/components/ui/select';
import {
  BookOpen,
  MessagesSquare,
  FileQuestion,
  Clapperboard,
  Upload,
  X,
  Check,
  Circle,
} from 'lucide-react';
import { DOCUMENT_LIMITS, type CourseMode, type DialogueParticipant } from '@/lib/courses/document';
import { OTHER_CHOICE_LABEL } from '@/lib/courses/prompts';
import { DEFAULT_LANGUAGE, DEFAULT_LEVEL, DEFAULT_STAGE, GENERATOR_STAGES } from '@/lib/courses/options';
import { useCourse } from './store';
import { useI18n } from '@/lib/i18n/provider';
import { cn } from '@/lib/utils';
import {
  Field,
  FIELD_INPUT,
  FIELD_LABEL,
  LanguageAndLevel,
} from './Fields';

const PURPOSE_KEYS = ['teach', 'assess', 'revise', 'debate', 'practice'] as const;

// ─── shared bits ────────────────────────────────────────────────────────────

/**
 * The frame every mode form sits in: icon + title + blurb, the fields, an
 * inline error slot and the primary action. The action spans the full column
 * width so all four modes land their button in the same place, and the busy
 * state swaps the label for a spinner without shifting the layout.
 */
function FormShell({
  icon,
  title,
  blurb,
  children,
  onSubmit,
  busy,
  submitLabel,
  testId,
}: {
  icon: React.ReactNode;
  title: string;
  blurb: string;
  children: React.ReactNode;
  onSubmit: () => void;
  busy: boolean;
  submitLabel: string;
  testId: string;
}) {
  const { state } = useCourse();
  const { t } = useI18n();
  // `error` carries text the caller already localized with `t()`; `errorKey`
  // carries a message the reducer could not translate itself. Prefer whichever
  // is set, so neither channel can be silently dropped.
  const errorText = state.error || (state.errorKey ? t(state.errorKey) : '');
  return (
    // No scroll container here: the workspace column is the single scroller,
    // so the form and the canvas never nest scroll areas.
    <div className="min-h-0 flex-1 p-4 sm:p-5" data-testid={testId}>
      <div className="mx-auto max-w-[62ch]">
        <div className="mb-5 flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-element,8px)] border border-[var(--color-border)] text-[var(--color-text-secondary)]">
            {icon}
          </span>
          <div className="min-w-0">
            <h2 className="r1-display text-[17px] leading-snug text-[var(--color-text-primary)]">{title}</h2>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-[var(--color-text-secondary)]">{blurb}</p>
          </div>
        </div>
        <div className="space-y-4">{children}</div>
        {errorText && (
          <p
            role="alert"
            data-testid="course-form-error"
            className="mt-4 rounded-[var(--radius-element,8px)] border border-[var(--color-border-error)] bg-[var(--color-error-muted)] px-2.5 py-2 text-[12px] leading-relaxed text-[var(--color-on-error-muted)]"
          >
            {errorText}
          </p>
        )}
        <button
          type="button"
          onClick={onSubmit}
          disabled={busy}
          aria-busy={busy}
          data-testid="course-generate"
          className="mt-5 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-[var(--radius-element,8px)] bg-[var(--color-accent)] px-3.5 text-[13px] font-semibold text-[var(--color-on-accent)] transition-all hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy && (
            <span
              aria-hidden
              className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent opacity-60 motion-reduce:animate-none"
            />
          )}
          {busy ? t('courses.working') : submitLabel}
        </button>
      </div>
    </div>
  );
}

/**
 * POSTs JSON and normalizes the failure into an Error carrying the server's
 * own message. The fallback is localized by the caller, not here: `postJson` is
 * also exported for use outside a React tree.
 */
async function postJson<T>(url: string, body: unknown, fallbackError: string): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(String(data?.error ?? fallbackError));
  return data as T;
}

// ─── Dialogue mode ──────────────────────────────────────────────────────────

export function DialogueForm() {
  const { save, setGenerating, setError, state, mode } = useCourse();
  const { t, formatNumber } = useI18n();
  const [topic, setTopic] = useState('');
  const [language, setLanguage] = useState(DEFAULT_LANGUAGE);
  const [level, setLevel] = useState(DEFAULT_LEVEL);
  const [purpose, setPurpose] = useState('teach');
  const [participants, setParticipants] = useState<DialogueParticipant[]>([
    { name: 'Tutor', role: 'Teacher' },
    { name: 'Learner', role: 'Student' },
  ]);

  const updateParticipant = (i: number, patch: Partial<DialogueParticipant>) =>
    setParticipants((prev) => prev.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));

  const submit = async () => {
    const named = participants.filter((p) => p.name.trim().length > 0);
    if (!topic.trim()) return setError(t('courses.dialogue.needTopic'));
    if (named.length < 2) return setError(t('courses.dialogue.needParticipants'));
    setGenerating(mode, true);
    setError('');
    try {
      const data = await postJson<{ document: { title: string; html: string; participants: DialogueParticipant[] } }>(
        '/api/courses/dialogue',
        { topic, language, level, purpose, participants: named },
        t('courses.dialogueFailed'),
      );
      save(
        {
          id: crypto.randomUUID(),
          mode: 'dialogue',
          title: data.document.title,
          html: data.document.html,
          documentVersion: 1,
          meta: { language, level, topic, participants: data.document.participants },
        },
        t('courses.generateDialogue'),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : t('courses.dialogueFailed'));
    } finally {
      setGenerating(mode, false);
    }
  };

  return (
    <FormShell
      testId="course-form-dialogue"
      icon={<MessagesSquare className="h-4 w-4" strokeWidth={1.75} />}
      title={t('courses.dialogue.title')}
      blurb={t('courses.dialogue.blurb')}
      busy={state.generating.dialogue}
      submitLabel={t('courses.dialogue.submit')}
      onSubmit={submit}
    >
      <Field label={t('common.topic')}>
        <input
          className={FIELD_INPUT}
          data-testid="dialogue-topic"
          value={topic}
          maxLength={DOCUMENT_LIMITS.topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder={t('courses.dialogue.topicPlaceholder')}
        />
      </Field>
      <LanguageAndLevel
        language={language}
        onLanguage={setLanguage}
        level={level}
        onLevel={setLevel}
        languageTestId="dialogue-language"
        levelTestId="dialogue-level"
      />
      <Field label={t('courses.dialogue.purpose')}>
        <CustomSelect
          className="w-full"
          value={purpose}
          aria-label={t('courses.dialogue.purpose')}
          onChange={(e) => setPurpose(e.target.value)}
        >
          {PURPOSE_KEYS.map((p) => (
            <option key={p} value={p}>{t(`courses.dialogue.purpose.${p}` as const)}</option>
          ))}
        </CustomSelect>
      </Field>
      <div>
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className={cn(FIELD_LABEL, 'mb-0')}>{t('courses.dialogue.participants')}</span>
          <button
            type="button"
            data-testid="dialogue-add-participant"
            onClick={() =>
              setParticipants((prev) => [
                ...prev,
                {
                  name: t('courses.speaker', { n: formatNumber(prev.length + 1) }),
                  role: t('courses.participant'),
                },
              ].slice(0, DOCUMENT_LIMITS.participants))
            }
            className="shrink-0 rounded text-[11px] font-semibold text-[var(--color-text-accent)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
          >
            {t('courses.dialogue.addParticipant')}
          </button>
        </div>
        <div className="space-y-1.5">
          {participants.map((p, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <input
                className={FIELD_INPUT}
                data-testid={`dialogue-participant-name-${i}`}
                value={p.name}
                maxLength={DOCUMENT_LIMITS.participantName}
                onChange={(e) => updateParticipant(i, { name: e.target.value })}
                placeholder={t('courses.dialogue.namePlaceholder')}
                aria-label={t('courses.dialogue.namePlaceholder')}
              />
              <input
                className={FIELD_INPUT}
                data-testid={`dialogue-participant-role-${i}`}
                value={p.role}
                maxLength={DOCUMENT_LIMITS.participantRole}
                onChange={(e) => updateParticipant(i, { role: e.target.value })}
                placeholder={t('courses.dialogue.rolePlaceholder')}
                aria-label={t('courses.dialogue.rolePlaceholder')}
              />
              <button
                type="button"
                aria-label={t('courses.removeParticipant', {
                  name: p.name.trim() || t('courses.participant'),
                })}
                title={t('courses.removeParticipant', {
                  name: p.name.trim() || t('courses.participant'),
                })}
                disabled={participants.length <= 2}
                onClick={() => setParticipants((prev) => prev.filter((_, idx) => idx !== i))}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-[var(--color-text-disabled)] transition-colors hover:bg-[var(--color-error-muted)] hover:text-[var(--color-on-error-muted)] disabled:opacity-30 disabled:hover:bg-transparent"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </FormShell>
  );
}

// ─── Quiz mode ──────────────────────────────────────────────────────────────

export function QuizForm() {
  const { save, setGenerating, setError, state, mode } = useCourse();
  const { t } = useI18n();
  const [topic, setTopic] = useState('');
  const [language, setLanguage] = useState(DEFAULT_LANGUAGE);
  const [level, setLevel] = useState(DEFAULT_LEVEL);
  const [instructions, setInstructions] = useState('');
  const [pdfName, setPdfName] = useState('');
  const [pdfDataUrl, setPdfDataUrl] = useState('');
  const [reading, setReading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // The reference paper is read by the model natively as PDF bytes; nothing is
  // parsed on the client and no PDF library is needed.
  const onFile = (file: File | undefined) => {
    if (!file) return;
    if (file.type !== 'application/pdf') {
      setError(t('courses.quiz.notPdf'));
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setError(t('courses.quiz.tooLarge'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPdfDataUrl(String(reader.result ?? ''));
      setPdfName(file.name);
      setReading(false);
    };
    reader.onerror = () => {
      setReading(false);
      setError(t('courses.quiz.unreadable'));
    };
    reader.onloadstart = () => setReading(true);
    reader.readAsDataURL(file);
  };

  const submit = async () => {
    if (!topic.trim() && !pdfDataUrl) return setError(t('courses.quiz.needInput'));
    setGenerating(mode, true);
    setError('');
    try {
      const data = await postJson<{
        document: { title: string; html: string };
        analysis: unknown;
      }>('/api/courses/quiz', {
        topic,
        language,
        level,
        instructions,
        referencePdf: pdfDataUrl,
        referenceName: pdfName,
      }, t('courses.examFailed'));
      save(
        {
          id: crypto.randomUUID(),
          mode: 'quiz',
          title: data.document.title,
          html: data.document.html,
          documentVersion: 1,
          meta: {
            language,
            level,
            topic,
            referenceAnalysis: data.analysis as never,
          },
        },
        t('courses.generateExam'),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : t('courses.examFailed'));
    } finally {
      setGenerating(mode, false);
    }
  };

  return (
    <FormShell
      testId="course-form-quiz"
      icon={<FileQuestion className="h-4 w-4" strokeWidth={1.75} />}
      title={t('courses.quiz.title')}
      blurb={t('courses.quiz.blurb')}
      busy={state.generating.quiz || reading}
      submitLabel={t('courses.quiz.submit')}
      onSubmit={submit}
    >
      <div>
        <span className={FIELD_LABEL}>{t('courses.quiz.reference')}</span>
        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf"
            data-testid="quiz-pdf-input"
            className="hidden"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          <button
            type="button"
            data-testid="quiz-pdf-pick"
            onClick={() => fileRef.current?.click()}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[var(--radius-element,8px)] border border-[var(--color-border-control)] bg-[var(--color-background-surface)] px-2.5 text-[12px] font-medium text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-overlay-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
          >
            <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
            {t('courses.attachPdf')}
          </button>
          {pdfName && (
            <span className="min-w-0 truncate text-[12px] text-[var(--color-text-secondary)]" data-testid="quiz-pdf-name">
              {pdfName}
            </span>
          )}
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--color-text-secondary)]">
          {t('courses.quizReferenceHint')}
        </p>
      </div>
      <Field label={t('common.topic')}>
        <input
          className={FIELD_INPUT}
          data-testid="quiz-topic"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder={t('courses.quiz.topicPlaceholder')}
        />
      </Field>
      <LanguageAndLevel
        language={language}
        onLanguage={setLanguage}
        level={level}
        onLevel={setLevel}
        languageTestId="quiz-language"
        levelTestId="quiz-level"
      />
      <Field label={t('common.instructions')}>
        <textarea
          className={cn(FIELD_INPUT, 'h-16 py-1.5')}
          data-testid="quiz-instructions"
          value={instructions}
          maxLength={600}
          onChange={(e) => setInstructions(e.target.value)}
          placeholder={t('courses.quiz.instructionsPlaceholder')}
        />
      </Field>
    </FormShell>
  );
}

// ─── Course mode (thin wrapper over the existing lesson flow) ───────────────

export function CourseForm() {
  const { setError, setGenerating, state, mode } = useCourse();
  const { t } = useI18n();
  const [topic, setTopic] = useState('');
  const [subject, setSubject] = useState('Biology');
  const [stage, setStage] = useState(DEFAULT_STAGE);
  const [level, setLevel] = useState(11);

  const submit = async () => {
    const q = topic.trim();
    if (!q) return setError(t('courses.enterTopicFirst'));
    if (state.generating.course) return;
    setGenerating(mode, true);
    setError('');
    try {
      const res = await fetch('/api/lessons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: q, subject, stage, level, language: 'en' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.lesson?.id) throw new Error(String(data?.error || t('lessons.createFailed')));
      window.location.assign(`/lessons/${data.lesson.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('lessons.createFailed'));
    } finally {
      setGenerating(mode, false);
    }
  };

  return (
    <FormShell
      testId="course-form-course"
      icon={<BookOpen className="h-4 w-4" strokeWidth={1.75} />}
      title={t('courses.course.title')}
      blurb={t('courses.course.blurb')}
      busy={state.generating.course}
      submitLabel={t('courses.course.submit')}
      onSubmit={submit}
    >
      <Field label={t('common.topic')}>
        <input
          className={FIELD_INPUT}
          data-testid="course-topic"
          value={topic}
          maxLength={DOCUMENT_LIMITS.topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder={t('courses.course.topicPlaceholder')}
        />
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label={t('courses.course.subject')}>
          <input className={FIELD_INPUT} value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field label={t('courses.course.stage')}>
          <CustomSelect
            className="w-full"
            value={stage}
            aria-label={t('courses.course.stage')}
            onChange={(e) => setStage(e.target.value)}
          >
            {GENERATOR_STAGES.map((s) => (
              <option key={s.value} value={s.value}>{t(s.labelKey)}</option>
            ))}
          </CustomSelect>
        </Field>
        <Field label={t('common.level')}>
          <input
            className={FIELD_INPUT}
            type="number"
            min={1}
            max={16}
            value={level}
            onChange={(e) => setLevel(Math.max(1, Math.min(16, Number(e.target.value) || 1)))}
          />
        </Field>
      </div>
      <p className="text-[11px] leading-relaxed text-[var(--color-text-secondary)]">
        {t('courses.course.generatesInto')}
      </p>
    </FormShell>
  );
}

// ─── Script mode: five adaptive questions ───────────────────────────────────

interface DiscoveryQuestionView {
  id: string;
  question: string;
  choices: string[];
}

/** Total questions in the discovery walk. Author-defined; drives the step rail. */
const DISCOVERY_STEPS = 5;

export function ScriptForm() {
  const { save, setGenerating, setError, state, mode, discovery, setDiscovery } = useCourse();
  const { t, formatNumber } = useI18n();
  const [topic, setTopic] = useState('');
  const [language, setLanguage] = useState(DEFAULT_LANGUAGE);
  const [level, setLevel] = useState(DEFAULT_LEVEL);
  const [question, setQuestion] = useState<DiscoveryQuestionView | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [custom, setCustom] = useState('');
  const answers = discovery?.answers ?? [];

  const reset = () => {
    setQuestion(null);
    setPicked(null);
    setCustom('');
  };

  const create = async () => {
    if (!topic.trim()) return setError(t('courses.script.needTopic'));
    setGenerating(mode, true);
    setError('');
    reset();
    setDiscovery({ topic: topic.trim(), answers: [], completed: false });
    try {
      const data = await postJson<{ question: DiscoveryQuestionView }>('/api/courses/script/question', {
        topic: topic.trim(),
        step: 1,
        answers: [],
        language,
        level,
      }, t('courses.discoveryFailed'));
      setQuestion(data.question);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('courses.discoveryFailed'));
    } finally {
      setGenerating(mode, false);
    }
  };

  const answer = async (choice: string, usedOther: boolean) => {
    if (!question) return;
    const value = usedOther ? custom.trim() : choice;
    if (!value) return setError(t('courses.script.customPlaceholder'));
    const step = answers.length + 1;
    const nextAnswers = [
      ...answers,
      { questionId: question.id, question: question.question, value, usedOther },
    ];
    setGenerating(mode, true);
    setError('');
    try {
      if (step >= DISCOVERY_STEPS) {
        const data = await postJson<{ document: { title: string; html: string } }>('/api/courses/script', {
          topic: topic.trim(),
          answers: nextAnswers,
          language,
          level,
        }, t('courses.stepFailed'));
        setDiscovery({ topic: topic.trim(), answers: nextAnswers, completed: true });
        save(
          {
            id: crypto.randomUUID(),
            mode: 'script',
            title: data.document.title,
            html: data.document.html,
            documentVersion: 1,
            meta: { language, level, topic, discovery: { topic: topic.trim(), answers: nextAnswers, completed: true } },
          },
          t('courses.generateScript'),
        );
        reset();
        return;
      }
      // The chosen answer becomes context for the next question, which is why
      // no question is ever fixed in advance.
      const data = await postJson<{ question: DiscoveryQuestionView }>('/api/courses/script/question', {
        topic: topic.trim(),
        step: step + 1,
        answers: nextAnswers,
        language,
        level,
      }, t('courses.stepFailed'));
      setDiscovery({ topic: topic.trim(), answers: nextAnswers, completed: false });
      reset();
      setQuestion(data.question);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('courses.stepFailed'));
    } finally {
      setGenerating(mode, false);
    }
  };

  const currentStep = answers.length + 1;
  const isFinalStep = currentStep >= DISCOVERY_STEPS;
  const inDiscovery = answers.length > 0 || question !== null;

  return (
    <FormShell
      testId="course-form-script"
      icon={<Clapperboard className="h-4 w-4" strokeWidth={1.75} />}
      title={t('courses.script.title')}
      blurb={t('courses.script.blurb')}
      busy={state.generating.script}
      submitLabel={inDiscovery ? t('courses.startOver') : t('courses.create')}
      onSubmit={() => {
        setDiscovery(null);
        reset();
        void create();
      }}
    >
      <Field label={t('common.topic')}>
        <input
          className={FIELD_INPUT}
          data-testid="script-topic"
          value={topic}
          maxLength={DOCUMENT_LIMITS.topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder={t('courses.script.topicPlaceholder')}
        />
      </Field>
      <LanguageAndLevel
        language={language}
        onLanguage={setLanguage}
        level={level}
        onLevel={setLevel}
        languageTestId="script-language"
        levelTestId="script-level"
      />

      {/* Step rail — five fixed questions, so the count is shown up front and
          the learner can see how much of the discovery is left. */}
      <ol className="space-y-1" data-testid="script-progress">
        {Array.from({ length: DISCOVERY_STEPS }, (_, idx) => idx + 1).map((n) => {
          const done = answers.length >= n;
          const current = question !== null && currentStep === n;
          return (
            <li
              key={n}
              data-testid={`script-step-${n}`}
              data-state={done ? 'done' : current ? 'current' : 'pending'}
          className={cn(
            'flex items-center gap-2 text-[12px]',
            done
              ? 'text-[var(--color-on-success-muted)]'
              : current
                ? 'font-medium text-[var(--color-text-primary)]'
                : 'text-[var(--color-text-disabled)]',
          )}
            >
              <span
                aria-hidden
                className={cn(
              'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[9px]',
              done
                ? 'border-[var(--color-border-success)] text-[var(--color-on-success-muted)]'
                : current
                  ? 'border-[var(--color-accent)]'
                  : 'border-[var(--color-border-emphasized)]',
                )}
              >
                {done ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : current ? <Circle className="h-1.5 w-1.5 fill-current" /> : n}
              </span>
              {done ? answers[n - 1].value : current ? t('courses.answering') : t('courses.pending')}
            </li>
          );
        })}
      </ol>

      {question && (
        <div
          className="rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-3"
          data-testid="script-question"
        >
          <p className="text-[13px] font-medium text-[var(--color-text-primary)]">{question.question}</p>
          <div className="mt-2.5 grid gap-1.5">
            {[...question.choices, OTHER_CHOICE_LABEL].map((c, i) => {
              const isOther = c === OTHER_CHOICE_LABEL;
              const active = picked === c;
              return (
                <button
                  key={c + i}
                  type="button"
                  data-testid={isOther ? 'script-choice-other' : `script-choice-${i}`}
                  aria-pressed={active}
                  onClick={() => setPicked(c)}
                  className={cn(
                    'flex items-center gap-2 rounded-[var(--radius-element,8px)] border px-2.5 py-2 text-start text-[12.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]',
                    active
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent-muted)] font-medium text-[var(--color-text-primary)]'
                      : 'border-[var(--color-border)] text-[var(--color-text-primary)] hover:border-[var(--color-border-emphasized)] hover:bg-[var(--color-overlay-hover)]',
                  )}
                >
                  <span className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                    {isOther ? '—' : String.fromCharCode(65 + i)}
                  </span>
                  {c}
                </button>
              );
            })}
          </div>
          {picked === OTHER_CHOICE_LABEL && (
            <input
              className={cn(FIELD_INPUT, 'mt-2')}
              data-testid="script-custom-answer"
              value={custom}
              maxLength={200}
              onChange={(e) => setCustom(e.target.value)}
              placeholder={t('courses.script.customPlaceholder')}
              aria-label={t('courses.script.customPlaceholder')}
            />
          )}
          <button
            type="button"
            data-testid="script-answer-submit"
            disabled={!picked}
            onClick={() => { if (picked) answer(picked, picked === OTHER_CHOICE_LABEL); }}
            className="mt-2.5 h-10 w-full rounded-[var(--radius-element,8px)] bg-[var(--color-accent)] text-[13px] font-semibold text-[var(--color-on-accent)] transition-all hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isFinalStep
              ? t('courses.writeScript')
              : t('courses.nextQuestionOf', {
                  current: formatNumber(currentStep + 1),
                  total: formatNumber(DISCOVERY_STEPS),
                })}
          </button>
        </div>
      )}
    </FormShell>
  );
}

export { postJson };