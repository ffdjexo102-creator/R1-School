// ─── R1 Presentation Generator — the phone creation flow ────────────────────
// Four steps, one screen at a time: BRIEF → DESIGN → BUILD → PREVIEW.
//
// The rules this file is built to keep:
//
//   1. NOTHING IS INVENTED. The model list is whatever
//      `useModelSelection('presentation')` returns — a model the account cannot
//      run is never named. The progress strip reports the request that is
//      actually in flight and the real elapsed time; there is no percentage
//      that could not be measured. The slide count, the summary, the quality
//      report and every error string come from the server response.
//
//   2. ONE REQUEST PER ACTION. `plan` runs once; the server's own approval
//      answer (`preview`) then gets exactly one `apply`. A synchronous
//      `busyRef` guard makes a double tap, a keyboard Enter and a retry button
//      racing each other impossible to turn into two generations.
//
//   3. THE PIPELINE IS NOT SLOWED DOWN. Three requests on the happy path —
//      create the row, plan the deck, apply the approved operations — and no
//      polling, no refetch of the model list, no speculative preview request.
//      The theme rides along as an `apply_theme` op inside the very same apply,
//      so choosing a theme costs no extra round trip.
//
//   4. THE EDITOR IS NOT REBUILT. "Open in Studio" is the existing editor at
//      `/presentations/{id}`; this flow only creates and previews.
//
// Progress and cancellation use the server's existing contract: the request is
// a single fetch whose `AbortController` is the same signal the route's
// execution budget watches, so Cancel genuinely stops the work and the route's
// 499 "nothing was saved" answer is the truth the UI shows.

'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  CircleAlert,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { ModelSelector } from '@/components/ai/ModelSelector';
import { useModelSelection } from '@/lib/ai/use-model-selection';
import { R1_THEMES, applyTheme, getTheme, type ThemeDef } from '@/lib/presentations/themes';
import {
  createPresentationRemote,
  savePresentationRemote,
} from '@/lib/presentations/client';
import type { Presentation } from '@/lib/presentations/schema';
import type { RenderedSlideEvidence } from '@/lib/presentations/render-inspection';
import { LOCALE_META, LOCALES, useI18n, type MessageKey } from '@/lib/i18n/provider';
import { cn } from '@/lib/utils';
import { iconTapTarget } from '@/lib/touch-targets';
import { readAgentResponse } from '@/lib/presentations/agent/stream-protocol';
import { SourceFilesTray } from '../SourceFilesTray';
import type { AttachedSourceFile } from '../source-files';
import { DeckSlidePreview } from './DeckSlidePreview';
import {
  BRIEF_STYLES,
  SLIDE_COUNT_OPTIONS,
  TOPIC_MAX,
  composeIntent,
  countsLine,
  deriveTitle,
  emptyBrief,
  errorMessages,
  formatElapsed,
  isTopicValid,
  oneLine,
  readQuality,
  summaryCounts,
  summaryLines,
  topicProblem,
  type BriefStyle,
  type PresentationBrief,
  type QualityReport,
} from './brief';
import './generator-mobile.css';

// ── the request legs the UI can honestly be "on" ────────────────────────────

type Leg = 'create' | 'plan' | 'apply' | 'theme' | null;

interface RunState {
  leg: Leg;
  startedAt: number;
  /** Real counters from the response; never synthesised. */
  summary: Record<string, unknown> | null;
  quality: QualityReport | null;
  /** Server-returned operations awaiting the reader's approval. */
  pending: { operations: unknown[]; label: string } | null;
  error: string[] | null;
  /** Permanent credential/model/config failure vs transient retryable error. */
  errorKind: 'transient' | 'config' | null;
  /** True when the reader pressed Cancel rather than hitting a failure. */
  cancelled: boolean;
}

const IDLE: RunState = {
  leg: null,
  startedAt: 0,
  summary: null,
  quality: null,
  pending: null,
  error: null,
  errorKind: null,
  cancelled: false,
};

type Step = 'brief' | 'design' | 'build' | 'preview';

const STEP_ORDER: Step[] = ['brief', 'design', 'build', 'preview'];

/** Default mode lets Agent R synthesize bespoke art direction per topic. */
const AUTO_THEME = 'auto';

export interface MobilePresentationGeneratorProps {
  /** Called when the reader abandons the flow; returns to the deck shelf. */
  onClose: () => void;
  /** Deck title derived from the topic unless the reader overrides it. */
  initialTitle?: string;
}

export function MobilePresentationGenerator({ onClose, initialTitle }: MobilePresentationGeneratorProps) {
  const { t, locale, formatNumber, isRtl } = useI18n();
  const router = useRouter();

  const [step, setStep] = useState<Step>('brief');
  const [brief, setBrief] = useState<PresentationBrief>(() => ({
    ...emptyBrief(LOCALE_META[locale].label),
    ...(initialTitle ? { title: initialTitle } : {}),
  }));
  const [themeName, setThemeName] = useState<string>(AUTO_THEME);
  const [deckId, setDeckId] = useState<string | null>(null);
  const [document_, setDocument] = useState<Presentation | null>(null);
  const [run, setRun] = useState<RunState>(IDLE);
  const [elapsed, setElapsed] = useState(0);
  const [slideIndex, setSlideIndex] = useState(0);
  const [sourceFiles, setSourceFiles] = useState<AttachedSourceFile[]>([]);
  const [streamPreview, setStreamPreview] = useState<{
    doc: Presentation;
    completedSlides: number;
    totalSlides: number;
    isDraft: boolean;
  } | null>(null);
  const [streamSlideIndex, setStreamSlideIndex] = useState(0);
  /**
   * Real evidence from the preview stage that is actually on screen. Null means
   * "nothing was measured" — never "it looked fine".
   */
  const [renderEvidence, setRenderEvidence] = useState<RenderedSlideEvidence | null>(null);

  // Model availability is loaded ONCE, on mount, so the Design step opens
  // without a spinner and without a second fetch when it is reached.
  const models = useModelSelection('presentation');
  const model = models.state?.selection?.modelId;

  /**
   * The one lock that matters: a synchronous guard around every request, so a
   * double tap, Enter-on-the-button and a retry cannot open two generations.
   */
  const inFlight = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const topicRef = useRef<HTMLTextAreaElement>(null);
  const activeDotRef = useRef<HTMLButtonElement>(null);
  const railRef = useRef<HTMLOListElement>(null);

  const readySourceFiles = useMemo(
    () => sourceFiles.filter((f) => f.status === 'ready' && Boolean(f.fileId)),
    [sourceFiles],
  );
  const readyFileIds = useMemo(
    () => readySourceFiles.map((f) => f.fileId as string),
    [readySourceFiles],
  );
  const uploadingFiles = useMemo(
    () => sourceFiles.some((f) => f.status === 'uploading' || f.status === 'extracting'),
    [sourceFiles],
  );

  const topicValid = isTopicValid(brief.topic) || readyFileIds.length > 0;
  const problem = readyFileIds.length > 0 && !brief.topic.trim() ? null : topicProblem(brief.topic);
  const busy = run.leg !== null;
  const deckTitle =
    oneLine(brief.title) ||
    deriveTitle(brief.topic) ||
    (readySourceFiles[0]?.name ? readySourceFiles[0].name.replace(/\.[^.]+$/, '') : '') ||
    t('presentations.title');

  // A real clock, running only while a request is in flight.
  useEffect(() => {
    if (run.leg === null) return;
    const tick = () => setElapsed(Date.now() - run.startedAt);
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [run.leg, run.startedAt]);

  // If the flow is unmounted mid-request (browser Back, the reader leaving the
  // page), stop the request instead of letting it finish invisibly. The route
  // treats the abort as a 499 and saves nothing; the created row can be reopened
  // or retried. A full page unload while a leg is open asks first, because the
  // deck is being written at that moment.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!inFlight.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      abortRef.current?.abort();
    };
  }, []);

  // Keep the selected slide visible in the compact rail. With eight or twelve
  // slides the rail is wider than a 390px screen.
  //
  // `scrollIntoView` is deliberately NOT used here: it resolves against the
  // layout as it is at that instant, and on the first paint of the preview the
  // rail has not settled yet — the call then scrolled the rail 40px to the
  // right and left the FIRST chip outside the rail's own box. This computes the
  // correction from the boxes themselves, and only when the chip is genuinely
  // out of view, so a chip that is already visible is never moved.
  useEffect(() => {
    if (step !== 'preview') return;
    const rail = railRef.current;
    const chip = activeDotRef.current;
    if (!rail || !chip) return;
    const railBox = rail.getBoundingClientRect();
    const chipBox = chip.getBoundingClientRect();
    const delta = chipBox.left - railBox.left;
    const outOfView = delta < -1 || delta + chipBox.width > railBox.width + 1;
    if (!outOfView) return;
    rail.scrollTo({ left: rail.scrollLeft + delta, behavior: 'auto' });
  }, [slideIndex, step]);

  // Evidence belongs to the slide that was measured. Moving to another slide
  // (or another deck) clears it until that slide is inspected in its own right.
  useEffect(() => {
    setRenderEvidence(null);
  }, [slideIndex, document_]);

  const handleRendered = useCallback((evidence: RenderedSlideEvidence) => {
    setRenderEvidence(evidence);
  }, []);

  const patchRun = useCallback((next: Partial<RunState>) => {
    setRun((prev) => ({ ...prev, ...next }));
  }, []);

function isConfigFailure(data: Record<string, unknown> | null, status: number): boolean {
  const code = typeof data?.code === 'string' ? data.code : '';
  if (
    code === 'agent_no_key' ||
    code === 'agent_auth' ||
    code === 'agent_invalid_model' ||
    code === 'invalid_request' ||
    code === 'agent_safety'
  ) {
    return true;
  }
  return status === 401 || status === 403;
}

  const fail = useCallback(
    (
      messages: string[],
      cancelled = false,
      options: { errorKind?: 'transient' | 'config' | null; preservePreview?: boolean } = {},
    ) => {
      if (!options.preservePreview) {
        setStreamPreview(null);
        setStreamSlideIndex(0);
      }
      patchRun({
        leg: null,
        error: messages,
        errorKind: cancelled ? null : (options.errorKind ?? 'transient'),
        cancelled,
      });
    },
    [patchRun],
  );

  // ── the deck's theme, applied exactly once per document ───────────────────
  // Preferred path: the theme rides inside the apply request as an
  // `apply_theme` operation, so it costs no request at all. The fallback is for
  // the small-batch path where the server committed without asking for review;
  // there the theme is applied locally and persisted with one PATCH.
  const themeOp = useCallback(
    (name: string) => ({ op: 'apply_theme', theme: name }),
    [],
  );

  const finish = useCallback(
    async (id: string, base: Presentation, summary: Record<string, unknown> | null, quality: QualityReport | null, needsThemePatch: boolean) => {
      let doc = base;
      if (needsThemePatch && themeName !== AUTO_THEME) {
        const themed = applyTheme(base, getTheme(themeName));
        await savePresentationRemote(id, themed);
        doc = themed;
      }
      setStreamPreview(null);
      setStreamSlideIndex(0);
      patchRun({ leg: null, summary, quality, error: null });
      setDocument(doc);
      setSlideIndex(0);
      setStep('preview');
    },
    [patchRun, themeName],
  );

  // ── verb 1: build the deck ───────────────────────────────────────────────
  //
  // create row (once) → plan → (the route's own answer) apply → preview.
  const generate = useCallback(async () => {
    if (inFlight.current) return;
    if (!topicValid) {
      topicRef.current?.focus();
      return;
    }
    inFlight.current = true;
    const intent = composeIntent(brief, readySourceFiles.map((f) => f.name));
    const label = `${deckTitle} — ${formatNumber(brief.slideCount)} slides`.slice(0, 120);
    let id = deckId;
    // Move to the build step immediately: the reader must be able to watch the
    // real leg and reach Cancel, not sit on a form while a request is open.
    setStreamPreview(null);
    setStreamSlideIndex(0);
    setStep('build');
    patchRun({ leg: 'create', startedAt: Date.now(), error: null, errorKind: null, cancelled: false });

    try {
      if (id === null) {
        patchRun({ leg: 'create', startedAt: Date.now(), error: null, errorKind: null, cancelled: false });
        id = (await createPresentationRemote(deckTitle)).id;
        setDeckId(id);
      }

      patchRun({ leg: 'plan', startedAt: Date.now() });
      const planController = new AbortController();
      abortRef.current = planController;
      const planRes = await fetch('/api/presentations/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          presentationId: id,
          action: 'plan',
          intent,
          label,
          model,
          ...(themeName !== AUTO_THEME ? { theme: themeName } : {}),
          ...(readyFileIds.length > 0 ? { context: { fileIds: readyFileIds, taskQuery: intent } } : {}),
          stream: true,
        }),
        signal: planController.signal,
      });
      const selectedThemeDef = themeName !== AUTO_THEME ? getTheme(themeName) : null;
      let hadLivePreview = false;
      const { status: planStatus, data: planData, interrupted } = await readAgentResponse(planRes, {
        onDraft: (ev) => {
          hadLivePreview = true;
          setStreamPreview({
            doc: selectedThemeDef ? applyTheme(ev.document, selectedThemeDef) : ev.document,
            completedSlides: ev.completedSlides,
            totalSlides: ev.totalSlides,
            isDraft: true,
          });
        },
        onProgress: (ev) => {
          hadLivePreview = true;
          setStreamPreview({
            doc: selectedThemeDef ? applyTheme(ev.document, selectedThemeDef) : ev.document,
            completedSlides: ev.completedSlides,
            totalSlides: ev.totalSlides,
            isDraft: false,
          });
        },
      });
      abortRef.current = null;

      if (planData?.status === 'applied' && planData.document) {
        // When a concrete theme swatch was selected on the client, persist it;
        // in Auto mode, preserve the AI-authored palette directly.
        await finish(
          id,
          planData.document as Presentation,
          (planData.summary ?? null) as Record<string, unknown> | null,
          readQuality(planData.quality),
          themeName !== AUTO_THEME,
        );
        return;
      }
      if (planData?.status === 'preview' && Array.isArray(planData.operations) && planData.operations.length > 0) {
        // The route asked for approval — surface its real summary and its own
        // operations, with the theme appended only when a concrete swatch was picked.
        patchRun({
          leg: null,
          pending: {
            operations:
              themeName !== AUTO_THEME
                ? [...planData.operations, themeOp(themeName)]
                : [...planData.operations],
            label,
          },
          summary: (planData.summary ?? null) as Record<string, unknown> | null,
          quality: readQuality(planData.quality),
          error: null,
          errorKind: null,
        });
        setStep('build');
        return;
      }
      const effectiveStatus = planStatus ?? planRes.status;
      fail(
        errorMessages(planData, effectiveStatus, t('presentations.m.generateFailed')),
        false,
        {
          errorKind: isConfigFailure(planData, effectiveStatus) ? 'config' : 'transient',
          preservePreview: Boolean(interrupted && hadLivePreview),
        },
      );
    } catch (e) {
      if (isAbort(e)) fail([t('presentations.m.cancelled')], true);
      else fail([e instanceof Error ? e.message : t('presentations.m.networkError')]);
    } finally {
      inFlight.current = false;
      abortRef.current = null;
    }
  }, [brief, deckId, deckTitle, fail, finish, formatNumber, model, patchRun, readyFileIds, readySourceFiles, themeName, themeOp, t, topicValid]);

  // ── verb 2: approve the plan the server asked about ──────────────────────
  const applyPending = useCallback(async () => {
    const pending = run.pending;
    if (inFlight.current || !pending || !deckId) return;
    inFlight.current = true;
    try {
      patchRun({ leg: 'apply', startedAt: Date.now(), error: null });
      const applyController = new AbortController();
      abortRef.current = applyController;
      const res = await fetch('/api/presentations/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ presentationId: deckId, action: 'apply', operations: pending.operations, label: pending.label, model }),
        signal: applyController.signal,
      });
      abortRef.current = null;
      const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (data?.status === 'applied' && data.document) {
        // The theme is already inside `pending.operations`: nothing to save.
        await finish(deckId, data.document as Presentation, (data.summary ?? null) as Record<string, unknown> | null, readQuality(data.quality), false);
        setRun((prev) => ({ ...prev, pending: null }));
        return;
      }
      fail(errorMessages(data, res.status, t('presentations.m.generateFailed')));
    } catch (e) {
      if (isAbort(e)) fail([t('presentations.m.cancelled')], true);
      else fail([e instanceof Error ? e.message : t('presentations.m.networkError')]);
    } finally {
      inFlight.current = false;
      abortRef.current = null;
    }
  }, [deckId, fail, finish, model, patchRun, run.pending, t]);

  // ── verb 3: cancel — the same signal the route's budget watches ───────────
  const cancel = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const discardPending = useCallback(() => {
    setStreamPreview(null);
    setStreamSlideIndex(0);
    setRun((prev) => ({ ...prev, pending: null, error: null, errorKind: null }));
    setStep('design');
  }, []);

  const retry = useCallback(() => {
    if (inFlight.current) return;
    patchRun({ error: null, errorKind: null, cancelled: false });
    if (run.pending) {
      void applyPending();
      return;
    }
    void generate();
  }, [applyPending, generate, patchRun, run.pending]);

  // ── navigation between the two configuration steps ───────────────────────
  const nextFromBrief = useCallback(() => {
    if (!topicValid) {
      topicRef.current?.focus();
      return;
    }
    setStep('design');
  }, [topicValid]);

  // Back never abandons a request silently: while a leg is in flight the control
  // is inert and Cancel is the only way out, because that is the only path that
  // tells the route — and the reader — the work was stopped.
  const goBack = useCallback(() => {
    if (run.leg !== null) return;
    patchRun({ error: null });
    if (step === 'brief') {
      onClose();
      return;
    }
    // Design → the brief; Build → the design step, which is where a failed run
    // is usually re-tuned (a different model, fewer slides, another theme).
    setStep(step === 'design' ? 'brief' : 'design');
  }, [onClose, patchRun, run.leg, step]);

  const modelsReady = models.loading && !models.state;
  const noModel = !modelsReady && (models.state?.options.length ?? 0) === 0;
  const stepIndex = STEP_ORDER.indexOf(step);
  const slides = document_?.slides ?? [];
  const current = slides[Math.min(slideIndex, Math.max(0, slides.length - 1))] ?? null;

  const counts = useMemo(() => summaryCounts(run.summary), [run.summary]);
  const lines = useMemo(() => summaryLines(run.summary), [run.summary]);

  const StepHead = (
    <div className="r1-pgen-stephead">
      <p className="r1-kicker text-slate-400 dark:text-slate-500">{t('presentations.m.generator')}</p>
      <ol className="r1-pgen-steps" aria-hidden="true">
        {STEP_ORDER.map((s, i) => (
          <li
            key={s}
            className={cn(
              'h-[2px] flex-1 rounded-full',
              i < stepIndex
                ? 'bg-emerald-600'
                : i === stepIndex
                  ? 'bg-slate-900 dark:bg-slate-100'
                  : 'bg-slate-200 dark:bg-slate-800',
            )}
          />
        ))}
      </ol>
      <p className="sr-only">
        {t('presentations.m.stepOf', {
          n: formatNumber(stepIndex + 1),
          total: formatNumber(STEP_ORDER.length),
          name: t(STEP_LABEL_KEY[step]),
        })}
      </p>
    </div>
  );

  const BackRow = (
    <button
      type="button"
      onClick={goBack}
      disabled={busy}
      className={cn(
        iconTapTarget('-ms-2 rounded-md text-start text-xs text-slate-500 hover:text-slate-900 disabled:opacity-40 dark:text-slate-400 dark:hover:text-slate-100'),
      )}
      data-testid="pgen-back"
    >
      {isRtl ? <ArrowRight size={14} aria-hidden="true" /> : <ArrowLeft size={14} aria-hidden="true" />}
      <span className="ms-1.5">{t('presentations.m.back')}</span>
    </button>
  );

  // ── STEP 1 · brief ───────────────────────────────────────────────────────
  const briefStep = (
    <div className="space-y-5" data-testid="pgen-brief">
      <header>
        <h2 className="r1-display text-[22px] leading-tight text-slate-900 dark:text-white">
          {t('presentations.m.briefTitle')}
        </h2>
        <p className="mt-1 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
          {t('presentations.m.briefLede')}
        </p>
      </header>

      <div>
        <label htmlFor="pgen-topic" className="r1-pgen-label">
          {t('presentations.m.topicLabel')}
        </label>
        <textarea
          id="pgen-topic"
          ref={topicRef}
          value={brief.topic}
          onChange={(e) => setBrief((p) => ({ ...p, topic: e.target.value }))}
          rows={4}
          maxLength={TOPIC_MAX}
          enterKeyHint="done"
          placeholder={t('presentations.m.topicPlaceholder')}
          aria-describedby="pgen-topic-help"
          aria-invalid={problem !== null && brief.topic.length > 0}
          className="r1-pgen-textarea"
        />
        <div className="mt-1.5 flex items-start justify-between gap-3">
          <p
            id="pgen-topic-help"
            className={cn(
              'text-[11px] leading-snug',
              problem === 'tooShort' || problem === 'tooLong'
                ? 'text-red-600 dark:text-red-400'
                : 'text-slate-400 dark:text-slate-500',
            )}
            role={problem && brief.topic.length > 0 ? 'alert' : undefined}
          >
            {problem === 'tooShort' && t('presentations.m.topicTooShort')}
            {problem === 'tooLong' && t('presentations.m.topicTooLong')}
            {problem === 'empty' && t('presentations.m.topicHint')}
            {problem === null && t('presentations.m.topicHint')}
          </p>
          <p className="shrink-0 text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
            {formatNumber(oneLine(brief.topic).length)}/{formatNumber(TOPIC_MAX)}
          </p>
        </div>
      </div>

      <SourceFilesTray
        files={sourceFiles}
        onChange={setSourceFiles}
        disabled={busy}
      />

      <DetailsSummary>
        <Field label={t('presentations.m.titleLabel')} hint={t('presentations.m.titleHint')}>
          <Input
            value={brief.title}
            onChange={(e) => setBrief((p) => ({ ...p, title: e.target.value }))}
            maxLength={90}
            placeholder={deriveTitle(brief.topic) || t('presentations.m.titlePlaceholder')}
            aria-label={t('presentations.m.titleLabel')}
            className="h-12"
          />
        </Field>
        <Field label={t('presentations.m.audienceLabel')}>
          <Input
            value={brief.audience}
            onChange={(e) => setBrief((p) => ({ ...p, audience: e.target.value }))}
            maxLength={240}
            placeholder={t('presentations.m.audiencePlaceholder')}
            aria-label={t('presentations.m.audienceLabel')}
            className="h-12"
          />
        </Field>
        <Field label={t('presentations.m.purposeLabel')}>
          <Input
            value={brief.purpose}
            onChange={(e) => setBrief((p) => ({ ...p, purpose: e.target.value }))}
            maxLength={240}
            placeholder={t('presentations.m.purposePlaceholder')}
            aria-label={t('presentations.m.purposeLabel')}
            className="h-12"
          />
        </Field>
        <Field label={t('presentations.m.languageLabel')}>
          <Select
            value={locale}
            onChange={(e) => setBrief((p) => ({ ...p, language: LOCALE_META[e.target.value as keyof typeof LOCALE_META]?.label ?? LOCALE_META[locale].label }))}
            aria-label={t('presentations.m.languageLabel')}
          >
            {LOCALES.map((l) => (
              <option key={l} value={l}>
                {LOCALE_META[l].label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('presentations.m.styleLabel')}>
          <Select
            value={brief.style}
            onChange={(e) => setBrief((p) => ({ ...p, style: e.target.value as BriefStyle }))}
            aria-label={t('presentations.m.styleLabel')}
          >
            {BRIEF_STYLES.map((s) => (
              <option key={s} value={s}>
                {t(STYLE_LABEL_KEY[s])}
              </option>
            ))}
          </Select>
        </Field>
      </DetailsSummary>

      <Button
        onClick={nextFromBrief}
        disabled={!topicValid || uploadingFiles}
        size="lg"
        className="h-12 w-full gap-1.5"
        data-testid="pgen-continue"
      >
        {t('presentations.m.continue')}
        {isRtl ? <ArrowLeft size={15} aria-hidden="true" /> : <ArrowRight size={15} aria-hidden="true" />}
      </Button>
    </div>
  );

  // ── STEP 2 · design ──────────────────────────────────────────────────────
  const designStep = (
    <div className="space-y-6" data-testid="pgen-design">
      <header>
        <h2 className="r1-display text-[22px] leading-tight text-slate-900 dark:text-white">
          {t('presentations.m.designTitle')}
        </h2>
        <p className="mt-1 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
          {t('presentations.m.designLede')}
        </p>
      </header>

      <section aria-label={t('presentations.m.themeLabel')}>
        <div className="r1-pgen-label">{t('presentations.m.themeLabel')}</div>
        <ul className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1 r1-scroll-none">
          <li key={AUTO_THEME} className="shrink-0">
            <AutoThemeSwatch
              selected={themeName === AUTO_THEME}
              onSelect={() => setThemeName(AUTO_THEME)}
            />
          </li>
          {R1_THEMES.map((theme) => (
            <li key={theme.name} className="shrink-0">
              <ThemeSwatch
                theme={theme}
                selected={theme.name === themeName}
                onSelect={() => setThemeName(theme.name)}
                label={t('presentations.m.themePick', { name: theme.name })}
              />
            </li>
          ))}
        </ul>
      </section>

      <section aria-label={t('presentations.m.slidesLabel')}>
        <div className="r1-pgen-label">{t('presentations.m.slidesLabel')}</div>
        <div className="mt-2 grid grid-cols-4 gap-1.5" role="group" aria-label={t('presentations.m.slidesLabel')}>
          {SLIDE_COUNT_OPTIONS.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setBrief((p) => ({ ...p, slideCount: n }))}
              aria-pressed={brief.slideCount === n}
              className={cn(
                'h-12 rounded-md border text-[13px] font-semibold tabular-nums transition-colors',
                brief.slideCount === n
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                  : 'border-slate-200 text-slate-600 hover:border-slate-400 dark:border-slate-700 dark:text-slate-300 dark:hover:border-slate-500',
              )}
            >
              {formatNumber(n)}
            </button>
          ))}
        </div>
      </section>

      <section aria-label={t('presentations.m.modelLabel')}>
        <div className="r1-pgen-label">{t('presentations.m.modelLabel')}</div>
        <div className="mt-2">
          <ModelSelector
            state={models.state}
            loading={models.loading}
            saving={models.saving}
            select={models.select}
            className="h-12 w-full"
            aria-label={t('presentations.m.modelLabel')}
          />
        </div>
        <p className="mt-1.5 text-[11px] leading-snug text-slate-400 dark:text-slate-500">
          {noModel ? (
            <span className="text-amber-700 dark:text-amber-400">{t('presentations.m.modelMissing')}</span>
          ) : (
            t('presentations.m.modelHint')
          )}
        </p>
        {noModel && (
          <Link
            href="/settings#ai"
            className="mt-1 inline-flex h-11 items-center text-[12px] font-semibold text-emerald-700 underline underline-offset-4 dark:text-emerald-400"
          >
            {t('presentations.m.modelConfigure')}
          </Link>
        )}
      </section>

      <div className="flex flex-col gap-2">
        <Button
          onClick={() => void generate()}
          disabled={busy || noModel || !topicValid}
          size="lg"
          className="h-12 w-full gap-1.5"
          data-testid="pgen-generate"
        >
          {busy ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Sparkles size={15} aria-hidden="true" />}
          {t('presentations.m.generate')}
        </Button>
      </div>
    </div>
  );

  const streamSlides = streamPreview?.doc.slides ?? [];
  const activeStreamSlide = streamSlides[Math.min(streamSlideIndex, Math.max(0, streamSlides.length - 1))] ?? null;

  const LiveStreamPreviewCard = activeStreamSlide && streamPreview ? (
    <div className="space-y-2.5" data-testid="pgen-live-preview">
      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400">
        <span>
          {streamPreview.isDraft
            ? `Slide 1 live preview`
            : `${formatNumber(streamPreview.completedSlides)} of ${formatNumber(streamPreview.totalSlides)} slides ready`}
        </span>
        {activeStreamSlide.name && (
          <span className="truncate font-normal normal-case tracking-normal text-slate-400">
            {activeStreamSlide.name}
          </span>
        )}
      </div>
      <DeckSlidePreview slide={activeStreamSlide} theme={streamPreview.doc.theme} />
      {streamSlides.length > 1 && (
        <ol className="flex items-center gap-1.5 overflow-x-auto py-1">
          {streamSlides.map((s, idx) => (
            <li key={s.id} className="shrink-0">
              <button
                type="button"
                onClick={() => setStreamSlideIndex(idx)}
                className={cn(
                  'h-8 min-w-8 rounded-[5px] px-2 text-[11px] font-semibold tabular-nums transition-colors',
                  idx === Math.min(streamSlideIndex, streamSlides.length - 1)
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                )}
              >
                {formatNumber(idx + 1)}
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  ) : null;

  // ── STEP 3 · build (real legs + the route's own approval request) ─────────
  const buildStep = (
    <div className="space-y-5" data-testid="pgen-build">
      <header>
        <h2 className="r1-display text-[22px] leading-tight text-slate-900 dark:text-white">
          {run.pending ? t('presentations.m.reviewTitle') : t('presentations.m.building')}
        </h2>
        <p className="mt-1 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
          {run.pending ? t('presentations.m.reviewLede') : t('presentations.m.buildingLede')}
        </p>
      </header>

      {run.pending ? (
        <div className="r1-pgen-panel" role="region" aria-label={t('presentations.m.reviewTitle')}>
          {LiveStreamPreviewCard}
          <ul className="space-y-1 text-[12.5px] leading-snug text-slate-700 dark:text-slate-300">
            {lines.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
            {lines.length === 0 && <li>{t('presentations.m.reviewNoDetail')}</li>}
          </ul>
          <CountLedger counts={counts} label={countsLine(counts)} />
          {run.quality && <QualityLedger quality={run.quality} />}
          {run.error && (
            <ErrorNote
              messages={run.error}
              cancelled={run.cancelled}
              isConfig={run.errorKind === 'config'}
              busy={busy}
              onRetry={retry}
            />
          )}
          <div className="flex flex-col gap-2 pt-1">
            <Button
              onClick={() => void applyPending()}
              disabled={busy}
              size="lg"
              className="h-12 w-full"
              data-testid="pgen-apply"
            >
              {busy ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : null}
              {t('presentations.m.buildDeck')}
            </Button>
            <Button variant="ghost" onClick={discardPending} disabled={busy} className="h-12 w-full">
              {t('presentations.m.discard')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="r1-pgen-panel" aria-live="polite" data-testid="pgen-running">
          <p className="flex items-center gap-2 text-[13px] font-medium text-slate-800 dark:text-slate-100">
            <Loader2 size={15} className="animate-spin text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            {t(LEG_LABEL_KEY[run.leg ?? 'plan'])}
          </p>
          {/* Indeterminate on purpose: there is no measurable percentage, and a
              fake one would be a lie the reader could feel. */}
          <div className="r1-pgen-bar" role="progressbar" aria-label={t('presentations.m.building')}>
            <span className="animate-preparing" />
          </div>
          <p className="flex items-baseline justify-between gap-3 text-[11px] text-slate-400 dark:text-slate-500">
            <span className="min-w-0 truncate">{t('presentations.m.buildingHint')}</span>
            <span className="shrink-0 tabular-nums">{formatElapsed(elapsed)}</span>
          </p>
          {LiveStreamPreviewCard}
          {run.error && (
            <ErrorNote
              messages={run.error}
              cancelled={run.cancelled}
              isConfig={run.errorKind === 'config'}
              busy={busy}
              onRetry={retry}
            />
          )}
          {run.cancelled && deckId && (
            <Link
              href={`/presentations/${deckId}`}
              className="inline-flex h-11 items-center text-[12px] font-semibold text-emerald-700 underline underline-offset-4 dark:text-emerald-400"
            >
              {t('presentations.m.openBlank')}
            </Link>
          )}
          <Button variant="outline" onClick={cancel} disabled={!busy} className="h-12 w-full" data-testid="pgen-cancel">
            {t('presentations.m.cancel')}
          </Button>
        </div>
      )}
    </div>
  );

  // ── STEP 4 · preview ─────────────────────────────────────────────────────
  const previewStep = (
    <div className="space-y-4" data-testid="pgen-preview">
      <header>
        <h2 className="r1-display text-[22px] leading-tight text-slate-900 dark:text-white">
          {deckTitle}
        </h2>
        <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">
          <span>
            {t('presentations.m.slideOf', {
              n: formatNumber(Math.min(slideIndex, Math.max(0, slides.length - 1)) + 1),
              total: formatNumber(slides.length),
            })}
          </span>
          {current?.name ? <span className="text-slate-400 dark:text-slate-500"> · {current.name}</span> : null}
        </p>
      </header>

      {current ? (
        <DeckSlidePreview slide={current} theme={document_?.theme} onInspect={handleRendered} />
      ) : (
        <div className="r1-pgen-panel">{t('presentations.m.noSlides')}</div>
      )}

      {slides.length > 1 && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
            disabled={slideIndex === 0}
            aria-label={t('presentations.m.prevSlide')}
            className={iconTapTarget('rounded-md border border-slate-200 text-slate-600 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300')}
          >
            {isRtl ? <ArrowRight size={16} aria-hidden="true" /> : <ArrowLeft size={16} aria-hidden="true" />}
          </button>
          {/* `justify-start`, never `justify-center`: a centred flex row that overflows
              puts its first chip out of reach — and half-clipped — in LTR. */}
          <ol
            data-testid="pgen-rail"
            ref={railRef}
            className="r1-pgen-dots flex flex-1 items-center justify-start gap-1.5 overflow-x-auto px-1 py-2"
          >
            {slides.map((s, i) => (
              <li key={s.id} className="shrink-0">
                <button
                  type="button"
                  ref={i === slideIndex ? activeDotRef : undefined}
                  onClick={() => setSlideIndex(i)}
                  aria-current={i === slideIndex ? 'true' : undefined}
                  aria-label={`${t('presentations.m.goToSlide')} ${formatNumber(i + 1)}`}
                  className={cn(
                    // 44×44, not just 44 tall: the global phone rule only
                    // raises `min-height`, so a narrow chip would be a tall
                    // sliver that looks tappable and is not. The rail scrolls
                    // horizontally, so the width costs nothing.
                    'h-11 w-11 shrink-0 rounded-[6px] text-[12px] font-semibold tabular-nums transition-colors',
                    i === slideIndex
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800',
                  )}
                >
                  {formatNumber(i + 1)}
                </button>
              </li>
            ))}
          </ol>
          <button
            type="button"
            onClick={() => setSlideIndex((i) => Math.min(slides.length - 1, i + 1))}
            disabled={slideIndex >= slides.length - 1}
            aria-label={t('presentations.m.nextSlide')}
            className={iconTapTarget('rounded-md border border-slate-200 text-slate-600 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300')}
          >
            {isRtl ? <ArrowLeft size={16} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
          </button>
        </div>
      )}

      {(lines.length > 0 || run.quality || renderEvidence) && (
        <div className="r1-pgen-panel">
          <p className="r1-pgen-label">{t('presentations.m.resultLabel')}</p>
          <ul className="mt-2 space-y-1 text-[12.5px] leading-snug text-slate-700 dark:text-slate-300">
            {lines.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
          <CountLedger counts={counts} label={countsLine(counts)} />
          {run.quality && <QualityLedger quality={run.quality} />}
          <RenderLedger evidence={renderEvidence} />
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Button
          onClick={() => router.replace(`/presentations/${deckId ?? ''}`)}
          disabled={!deckId}
          size="lg"
          className="h-12 w-full"
          data-testid="pgen-open-studio"
        >
          {t('presentations.m.openStudio')}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            setDocument(null);
            setDeckId(null);
            setRun(IDLE);
            setStep('brief');
          }}
          className="h-12 w-full"
        >
          {t('presentations.m.createAnother')}
        </Button>
        <Button variant="ghost" onClick={onClose} className="h-12 w-full" data-testid="pgen-exit">
          {t('presentations.m.backToPresentations')}
        </Button>
      </div>
    </div>
  );

  return (
    <div className="r1-pgen px-3 py-4" data-testid="mobile-generator">
      <div className="r1-pgen-bar-top" />
      {StepHead}
      <div className="mt-5">{step === 'brief' ? briefStep : step === 'design' ? designStep : step === 'build' ? buildStep : previewStep}</div>
      {step !== 'brief' && step !== 'preview' && <div className="mt-6">{BackRow}</div>}
      {step === 'brief' && (
        <div className="mt-6 flex items-center justify-between gap-3">
          {BackRow}
          <button
            type="button"
            onClick={onClose}
            className={iconTapTarget('rounded-md text-xs text-slate-400 hover:text-slate-900 dark:hover:text-slate-100')}
          >
            <X size={14} aria-hidden="true" />
            <span className="ms-1.5">{t('presentations.m.close')}</span>
          </button>
        </div>
      )}
    </div>
  );
}

// ── small pieces ────────────────────────────────────────────────────────────

const STEP_LABEL_KEY = {
  brief: 'presentations.m.briefTitle',
  design: 'presentations.m.designTitle',
  build: 'presentations.m.building',
  preview: 'presentations.m.previewTitle',
} as const satisfies Record<Step, MessageKey>;

const LEG_LABEL_KEY = {
  create: 'presentations.m.legCreate',
  plan: 'presentations.m.legPlan',
  apply: 'presentations.m.legApply',
  theme: 'presentations.m.legTheme',
} as const satisfies Record<NonNullable<Leg>, MessageKey>;

const STYLE_LABEL_KEY = {
  academic: 'presentations.m.styleAcademic',
  executive: 'presentations.m.styleExecutive',
  storytelling: 'presentations.m.styleStorytelling',
  technical: 'presentations.m.styleTechnical',
  pitch: 'presentations.m.stylePitch',
} as const satisfies Record<BriefStyle, MessageKey>;

function isAbort(e: unknown): boolean {
  return e instanceof DOMException ? e.name === 'AbortError' : e instanceof Error && e.name === 'AbortError';
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <span className="r1-pgen-label">{label}</span>
      {hint && <span className="ms-2 text-[11px] font-normal normal-case tracking-normal text-slate-400">{hint}</span>}
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

/** The optional half of the brief: closed by default so the happy path is one field. */
function DetailsSummary({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const bodyId = React.useId();
  return (
    <section className="r1-pgen-details">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={bodyId}
        className="flex h-12 w-full items-center justify-between gap-3 text-start"
        data-testid="pgen-details-toggle"
      >
        <span>
          <span className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">{t('presentations.m.details')}</span>
          <span className="ms-2 text-[11px] text-slate-400">{t('presentations.m.detailsHint')}</span>
        </span>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className={cn('shrink-0 text-slate-400 transition-transform', open && 'rotate-180')}
        />
      </button>
      {open && (
        <div id={bodyId} className="space-y-4 pt-1">
          {children}
        </div>
      )}
    </section>
  );
}

/** A theme as it will actually look: its own four real colours, no stock image. */
function ThemeSwatch({
  theme,
  selected,
  onSelect,
  label,
}: {
  theme: ThemeDef;
  selected: boolean;
  onSelect: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={label}
      data-testid={`pgen-theme-${theme.name.replace(/\s+/g, '-').toLowerCase()}`}
      className={cn(
        'w-[132px] rounded-md border p-1.5 text-start transition-colors',
        selected
          ? 'border-emerald-600 ring-1 ring-emerald-600/40'
          : 'border-slate-200 hover:border-slate-400 dark:border-slate-700 dark:hover:border-slate-500',
      )}
    >
      <span
        // `relative` is load-bearing: the screen-reader-only theme name below is
        // `position: absolute` (that is what `sr-only` is), and with no
        // positioned ancestor it escapes to the initial containing block —
        // straight past this strip's `overflow-x: auto` — and lands at its
        // static position, ~450px to the right of a 320px phone. That made the
        // page's own scroll container 136px wider than the screen.
        className="relative block h-14 w-full overflow-hidden rounded-[3px]"
        style={{ background: theme.slideBackground }}
        aria-hidden="true"
      >
        <span className="flex h-full w-full">
          <span className="flex-1 p-1.5">
            <span className="block h-1 w-3/4 rounded-full" style={{ background: theme.textColor, opacity: 0.85 }} />
            <span className="mt-1 block h-[3px] w-full rounded-full" style={{ background: theme.textColor, opacity: 0.35 }} />
            <span className="mt-1 block h-[3px] w-2/3 rounded-full" style={{ background: theme.textColor, opacity: 0.35 }} />
          </span>
          <span className="w-5 self-start" style={{ background: theme.accentColor }} />
        </span>
        <span className="sr-only">{theme.name}</span>
      </span>
      <span className="mt-1.5 flex items-center gap-1.5 px-0.5">
        <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-slate-700 dark:text-slate-200">
          {theme.name}
        </span>
        {selected && <Check size={12} strokeWidth={2.6} className="shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />}
      </span>
    </button>
  );
}

/** Auto bespoke art direction swatch — avoids locking every deck to one starter palette. */
function AutoThemeSwatch({
  selected,
  onSelect,
}: {
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      aria-label="Auto — Bespoke Art Direction"
      data-testid="pgen-theme-auto"
      className={cn(
        'w-[132px] rounded-md border p-1.5 text-start transition-colors',
        selected
          ? 'border-emerald-600 ring-1 ring-emerald-600/40'
          : 'border-slate-200 hover:border-slate-400 dark:border-slate-700 dark:hover:border-slate-500',
      )}
    >
      <span
        className="relative flex h-14 w-full items-center justify-center overflow-hidden rounded-[3px] bg-gradient-to-br from-slate-900 via-emerald-900 to-amber-700"
        aria-hidden="true"
      >
        <Sparkles size={18} className="text-amber-200" />
      </span>
      <span className="mt-1.5 flex items-center gap-1.5 px-0.5">
        <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-slate-700 dark:text-slate-200">
          Auto · Bespoke
        </span>
        {selected && <Check size={12} strokeWidth={2.6} className="shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />}
      </span>
    </button>
  );
}

function CountLedger({ counts, label }: { counts: { created: number; modified: number; deleted: number }; label: string }) {
  if (!label) return null;
  return (
    <p className="mt-2 font-mono text-[11px] text-slate-500 dark:text-slate-400" data-testid="pgen-counts">
      <span className="sr-only">{`${counts.created} created, ${counts.modified} modified, ${counts.deleted} deleted: `}</span>
      {label}
    </p>
  );
}

/** The server's own quality-loop numbers. Nothing here is invented. */
function QualityLedger({ quality }: { quality: QualityReport }) {
  const { t, formatNumber } = useI18n();
  const unmet = quality.requirements?.unmet ?? [];
  if (quality.passes === 0 && quality.remaining === 0 && unmet.length === 0) return null;
  return (
    <div className="mt-3 border-t border-slate-200 pt-2.5 dark:border-slate-800">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">
        {t('presentations.m.qualityLabel')}
      </p>
      <p className="mt-1 text-[12px] leading-snug text-slate-600 dark:text-slate-300">
        {t('presentations.m.qualityValue', {
          passes: formatNumber(quality.passes),
          remaining: formatNumber(quality.remaining),
        })}
      </p>
      {quality.notes.length > 0 && (
        <ul className="mt-1 space-y-0.5 text-[11.5px] leading-snug text-slate-500 dark:text-slate-400">
          {quality.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}
      {unmet.length > 0 && (
        <ul className="mt-1.5 space-y-0.5 text-[11.5px] leading-snug text-amber-800 dark:text-amber-300">
          {unmet.map((u, i) => (
            <li key={i}>{u}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * What the browser actually saw on the slide that is on screen. This is
 * evidence, not a score: a pass means "measured on a settled real layout with
 * no deterministic defect", and every failure names its cause.
 */
function RenderLedger({ evidence }: { evidence: RenderedSlideEvidence | null }) {
  const { t, formatNumber } = useI18n();
  if (!evidence) return null;
  const defects = evidence.defects.map((d) => d.detail);
  return (
    <div className="mt-3 border-t border-slate-200 pt-2.5 dark:border-slate-800" data-testid="pgen-render-review">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">
        {t('presentations.m.renderLabel')}
      </p>
      {evidence.ok ? (
        <p className="mt-1 text-[12px] leading-snug text-slate-600 dark:text-slate-300">
          {t('presentations.m.renderPass')}
        </p>
      ) : (
        <>
          <p className="mt-1 text-[12px] leading-snug text-amber-800 dark:text-amber-300">
            {t('presentations.m.renderFail', { count: formatNumber(defects.length) })}
          </p>
          <ul className="mt-1 space-y-0.5 text-[11.5px] leading-snug text-amber-800 dark:text-amber-300">
            {defects.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function ErrorNote({
  messages,
  cancelled,
  isConfig,
  busy,
  onRetry,
}: {
  messages: string[];
  cancelled: boolean;
  isConfig?: boolean;
  busy?: boolean;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  return (
    <div
      className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 dark:border-red-900/50 dark:bg-red-950/30"
      role="alert"
      data-testid="pgen-error"
    >
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-red-700 dark:text-red-300">
        <CircleAlert size={12} strokeWidth={2} aria-hidden="true" />
        {cancelled ? t('presentations.m.cancelledTitle') : t('presentations.m.failedTitle')}
      </p>
      <ul className="mt-1 space-y-0.5 text-[12px] leading-snug text-red-950 dark:text-red-100">
        {messages.map((m, i) => (
          <li key={i}>{m}</li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={onRetry} disabled={busy} className="h-11">
          {t('presentations.m.retry')}
        </Button>
        {isConfig && (
          <Link
            href="/settings#ai"
            className="inline-flex h-11 items-center px-2 text-[12px] font-semibold text-emerald-700 underline underline-offset-4 dark:text-emerald-400"
          >
            {t('presentations.m.modelConfigure')}
          </Link>
        )}
      </div>
    </div>
  );
}