// ─── R1 Presentation Studio: presentation agent ──────────────────────────────
// A working agent inside the editor, not a chat widget.
//
// The one behaviour that matters: DISCUSSION IS NOT EXECUTION. A request opens
// a discussion (read the deck, propose, ask). Only an explicit execution command
// — "do it", "apply this", the Approve button — moves the presentation, and it
// then runs through the normal validated pipeline and lands as one undo step.
//
// Layout follows the workspace: the composer is centred in the empty state and
// docks to the bottom of the transcript once the conversation starts. Execution
// is reported as real phases driven by the server response, never as invented
// progress.

'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePresentationStore } from './store';
import { useStudio } from './Studio';
import { isExecutionCommand } from '@/lib/presentations/agent/execution';
import type { Presentation } from '@/lib/presentations/schema';
import { ToolButton, Segmented } from './editor-ui';
import { useAgentModel } from './useAgentModel';
import { AGENT_MODEL_OPTIONS } from '@/lib/presentations/agent/model-choice';
import { measureRenderedSlide } from './render-review';
import { Check, CircleAlert, Crosshair, Loader2, Sparkles, Undo2 } from 'lucide-react';

type RunPhase = 'thinking' | 'planning' | 'editing' | 'validating';

interface Proposal {
  intent: string;
  steps: string[];
  destructive: boolean;
}

interface Counts { created: number; modified: number; deleted: number }

type Turn =
  | { id: string; kind: 'user'; text: string; mode: 'ask' | 'execute' }
  | { id: string; kind: 'agent'; text: string; proposal?: Proposal; needsInput?: string }
  | { id: string; kind: 'run'; phase: RunPhase; detail?: string }
  | { id: string; kind: 'done'; lines: string[]; counts: Counts }
  | { id: string; kind: 'preview'; lines: string[]; counts: Counts; destructive: boolean; operations: unknown[] }
  | { id: string; kind: 'error'; messages: string[]; retryText: string; mode: 'ask' | 'execute' };

/** Distributive Omit: a plain `Omit<Turn, 'id'>` on a union collapses it to the
 *  common keys only, so each variant would lose its own fields. */
type NewTurn<T = Turn> = T extends { id: string } ? Omit<T, 'id'> : never;

const SUGGESTIONS = [
  'Make this slide more minimal',
  'What is on the current slide?',
  'Add a slide that explains the key idea',
  'Give this deck a consistent colour system',
];

const PHASES: RunPhase[] = ['thinking', 'planning', 'editing', 'validating'];
const PHASE_COPY: Record<RunPhase, string> = {
  thinking: 'Reading the presentation',
  planning: 'Planning the change',
  editing: 'Editing slides',
  validating: 'Validating the result',
};
/** Minimum time each run stage stays on screen (total ≈ 0.4s). */
const STAGE_MS = 140;

let seq = 0;
function nextId(): string {
  seq += 1;
  return `t${seq}`;
}

function num(summary: Record<string, unknown> | undefined, key: string): number {
  return Number(summary?.[key] ?? 0);
}

function asLines(summary: Record<string, unknown> | undefined): string[] {
  if (!summary) return [];
  if (Array.isArray(summary.lines) && summary.lines.length > 0) return (summary.lines as string[]).slice(0, 6);
  const out: string[] = [];
  const add = (n: number, one: string, many: string) => {
    if (n > 0) out.push(`${one} ${n} ${n === 1 ? one.replace(/s$/, '') : many}`);
  };
  add(num(summary, 'createdSlides'), 'Create', 'slides');
  add(num(summary, 'createdElements'), 'Add', 'elements');
  add(num(summary, 'modifiedElements'), 'Modify', 'elements');
  add(num(summary, 'deletedElements'), 'Delete', 'elements');
  add(num(summary, 'deletedSlides'), 'Delete', 'slides');
  if (num(summary, 'sourceSlides') > 0) out.push(`Author slide source on ${num(summary, 'sourceSlides')} slide${num(summary, 'sourceSlides') === 1 ? '' : 's'}`);
  return out;
}

function countsOf(summary: Record<string, unknown> | undefined): Counts {
  return {
    created: num(summary, 'createdSlides') + num(summary, 'createdElements'),
    modified: num(summary, 'modifiedElements'),
    deleted: num(summary, 'deletedElements') + num(summary, 'deletedSlides'),
  };
}

function countLine(c: Counts): string {
  return [c.created > 0 ? `+${c.created}` : '', c.modified > 0 ? `~${c.modified}` : '', c.deleted > 0 ? `−${c.deleted}` : '']
    .filter(Boolean)
    .join('  ');
}

function errorList(data: unknown, status: number, fallback: string): string[] {
  const d = data as { errors?: { message?: string }[] } | null;
  if (d && Array.isArray(d.errors) && d.errors.length > 0) {
    return d.errors.slice(0, 3).map((e) => e?.message || fallback);
  }
  return [`${fallback} (${status}).`];
}

type Summary = Record<string, unknown>;

export function AgentPanel() {
  const { doc, selection, select, commitExternal, undo, canUndo, flashSlide } = usePresentationStore();
  const { presentationId } = useStudio();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const transcriptRef = useRef<HTMLDivElement>(null);
  /** The agreed task awaiting an explicit execution command. */
  const proposalRef = useRef<Proposal | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);

  const slide = useMemo(
    () => doc.slides.find((s) => s.id === selection.slideId) ?? doc.slides[0] ?? null,
    [doc, selection.slideId],
  );
  const selectedKinds = useMemo(() => {
    if (!slide) return [];
    return [...new Set(slide.elements.filter((e) => selection.elementIds.includes(e.id)).map((e) => e.kind))];
  }, [slide, selection.elementIds]);
  const slideIndex = slide ? doc.slides.findIndex((s) => s.id === slide.id) + 1 : 0;

  const scope = useMemo(
    () => ({ slideId: selection.slideId ?? slide?.id, elementIds: selection.elementIds }),
    [selection.slideId, selection.elementIds, slide?.id],
  );

  // The model this panel's requests run on, persisted across sessions.
  const [model, selectModel] = useAgentModel();

  const started = turns.length > 0;

  const push = useCallback((turn: NewTurn): string => {
    const id = nextId();
    setTurns((prev) => [...prev, { ...turn, id } as Turn]);
    return id;
  }, []);

  const patch = useCallback((id: string, next: { phase?: RunPhase; detail?: string }) => {
    setTurns((prev) => prev.map((t) => (t.id === id && t.kind === 'run' ? ({ ...t, ...next } as Turn) : t)));
  }, []);

  /** Advance the run strip to a real stage and let it be seen. */
  const stage = useCallback(
    async (id: string, phase: RunPhase, detail?: string) => {
      patch(id, detail === undefined ? { phase } : { phase, detail });
      await new Promise((resolve) => setTimeout(resolve, STAGE_MS));
    },
    [patch],
  );

  const drop = useCallback((id: string) => {
    setTurns((prev) => prev.filter((t) => t.id !== id));
  }, []);

  /** Keep the newest turn in view without hijacking the page scroll. */
  useEffect(() => {
    const el = transcriptRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns]);

  const history = useMemo(
    () => turns.filter((t): t is Extract<Turn, { kind: 'user' }> => t.kind === 'user')
      .map((t) => ({ role: 'user' as const, text: t.text })),
    [turns],
  );

  // ── canvas synchronisation ───────────────────────────────────────────────
  // The agent edits the same document the canvas draws, so after a commit the
  // only job left is to make sure the user is LOOKING at the result.
  const reveal = useCallback(
    (summary: Summary, next: Presentation) => {
      const affected = Array.isArray(summary.affectedSlides) ? (summary.affectedSlides as string[]) : [];
      const live = affected.filter((id) => next.slides.some((s) => s.id === id));
      if (live.length === 0) return;
      flashSlide(live[0]);
      if (selection.slideId && live.includes(selection.slideId)) return;
      const target = live[0];
      const keep = selection.elementIds.filter((id) =>
        next.slides.find((s) => s.id === target)?.elements.some((e) => e.id === id),
      );
      select({ slideId: target, elementIds: keep });
    },
    [flashSlide, select, selection.slideId, selection.elementIds],
  );

  const failWith = useCallback(
    (runId: string, messages: string[], retryText: string, mode: 'ask' | 'execute') => {
      drop(runId);
      push({ kind: 'error', messages, retryText, mode });
    },
    [drop, push],
  );

  // ── verb 1: execute the agreed task ─────────────────────────────────────

  const runPlan = useCallback(
    async (intent: string, label: string) => {
      const res = await fetch('/api/presentations/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // `elementIds` belongs under `selection` — the request schema reads it
        // from there, so spreading it at the top level silently dropped the
        // selection and every request arrived with none.
        body: JSON.stringify({ presentationId, action: 'plan', intent, slideId: scope.slideId, selection: { elementIds: scope.elementIds }, label, model }),
      });
      const data = await res.json().catch(() => null);
      return { res, data: data as (Summary & { status?: string; document?: Presentation; operations?: unknown[] }) | null };
    },
    [presentationId, scope, model],
  );

  const runApply = useCallback(
    async (operations: unknown[], label: string) => {
      const res = await fetch('/api/presentations/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ presentationId, action: 'apply', operations, slideId: scope.slideId, label, model }),
      });
      const data = await res.json().catch(() => null);
      return { res, data: data as (Summary & { status?: string; document?: Presentation }) | null };
    },
    [presentationId, scope.slideId, model],
  );

  /** Shared tail for both mutating requests: show the result on the canvas. */
  const land = useCallback(
    async (runId: string, data: { status?: string; document?: Presentation; summary?: Summary }, label: string) => {
      if (data.status !== 'applied' || !data.document) return false;
      const summary = (data.summary ?? {}) as Summary;
      const names = (Array.isArray(summary.affectedSlides) ? (summary.affectedSlides as string[]) : [])
        .map((id) => doc.slides.find((s) => s.id === id)?.name)
        .filter((n): n is string => Boolean(n));
      // The stages below are the real steps: resolve the plan, apply it, then
      // pass the store's validation gate. A fast response would flash them
      // past, so each visible stage is held briefly.
      await stage(runId, 'planning');
      await stage(runId, 'editing', names.slice(0, 2).join(' · '));
      await stage(runId, 'validating');
      commitExternal(data.document, `AI: ${label.slice(0, 80)}`);
      reveal(summary, data.document);
      drop(runId);
      push({ kind: 'done', lines: asLines(summary), counts: countsOf(summary) });
      return true;
    },
    [doc.slides, stage, commitExternal, reveal, drop, push],
  );

  const clearProposal = useCallback(() => {
    proposalRef.current = null;
    setProposal(null);
  }, []);

  // ── visual review: measure what actually rendered, redraw if it was wrong ──
  // The server reads markup; only this browser lays it out. So after a design
  // lands, the slide is measured in its real 1280x720 rendering and any
  // problems are sent back as `renderProblems` for exactly one redraw — a
  // review that fed itself would never stop.
  const reviewRendered = useCallback(
    async (intent: string, label: string) => {
      await new Promise<void>((resolve) => {
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 120)));
        } else {
          setTimeout(resolve, 120);
        }
      });
      const problems = measureRenderedSlide();
      if (problems.length === 0) {
        push({
          kind: 'agent',
          text: 'Rendered review: measured at 1280×720 — nothing clipped or overlapping, the type scale dominates, and contrast holds.',
        });
        return;
      }
      push({
        kind: 'agent',
        text: `Measured on the rendered slide:\n${problems.map((p) => `• ${p}`).join('\n')}\nRedrawing against those measurements…`,
      });
      const runId = push({ kind: 'run', phase: 'thinking', detail: 'Redrawing from the rendered review' });
      try {
        const res = await fetch('/api/presentations/agent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            presentationId, action: 'design', intent, slideId: scope.slideId,
            renderProblems: problems, label, model,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!(await land(runId, data ?? {}, label))) {
          failWith(runId, errorList(data, res.status, 'The slide could not be redrawn from the review'), intent, 'execute');
        }
      } catch (e) {
        failWith(runId, [e instanceof Error ? e.message : 'Network error.'], intent, 'execute');
      }
    },
    [push, land, failWith, presentationId, scope.slideId, model],
  );

  /** Execute: plan → validate → one undo step. */
  const execute = useCallback(
    async (intent: string, label: string) => {
      if (busy) return;
      setBusy(true);
      const runId = push({ kind: 'run', phase: 'thinking' });
      try {
        const { res, data } = await runPlan(intent, label);
        if (data?.status === 'preview') {
          const summary = (data.summary ?? {}) as Summary;
          drop(runId);
          push({
            kind: 'preview',
            lines: asLines(summary),
            counts: countsOf(summary),
            destructive: Boolean(summary.explicitDestructive),
            operations: Array.isArray(data.operations) ? data.operations : [],
          });
          return;
        }
        if (!(await land(runId, data ?? {}, label))) {
          failWith(runId, errorList(data, res.status, 'The agent could not apply that'), intent, 'execute');
          return;
        }
        clearProposal();
        // A design-generation response is judged by pixels, not by markup:
        // measure the rendered slide once and redraw if it came out wrong.
        if ((data as { mode?: string } | null)?.mode === 'design') {
          await reviewRendered(intent, label);
        }
      } catch (e) {
        failWith(runId, [e instanceof Error ? e.message : 'Network error.'], intent, 'execute');
      } finally {
        setBusy(false);
      }
    },
    [busy, push, drop, runPlan, land, failWith, clearProposal, reviewRendered],
  );

  /** Approve a server-side preview (large or destructive change). */
  const approve = useCallback(
    async (id: string, operations: unknown[], label: string) => {
      if (busy) return;
      setBusy(true);
      const runId = push({ kind: 'run', phase: 'thinking' });
      try {
        const { res, data } = await runApply(operations, label);
        if (!(await land(runId, data ?? {}, label))) {
          failWith(runId, errorList(data, res.status, 'The change could not be applied'), label, 'execute');
          return;
        }
        drop(id);
        clearProposal();
      } catch (e) {
        failWith(runId, [e instanceof Error ? e.message : 'Network error.'], label, 'execute');
      } finally {
        setBusy(false);
      }
    },
    [busy, push, drop, runApply, land, failWith, clearProposal],
  );

  // ── verb 2: ask ─────────────────────────────────────────────────────────
  // Reads the live deck, answers, proposes. Never mutates the presentation.

  const ask = useCallback(
    async (text: string) => {
      const res = await fetch('/api/presentations/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ presentationId, action: 'discuss', intent: text, slideId: scope.slideId, selection: { elementIds: scope.elementIds }, history, model }),
      });
      const data = (await res.json().catch(() => null)) as (Summary & { status?: string }) | null;
      return { res, data };
    },
    [presentationId, scope, history, model],
  );

  // ── the single composer entry point ─────────────────────────────────────
  // Keyboard send, the send button and a suggestion chip all obey the same
  // discuss-vs-execute rule, so the two paths can never diverge.

  const submit = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text || busy) return;
      const agreed = proposalRef.current;
      if (agreed && isExecutionCommand(text, true).execute) {
        push({ kind: 'user', text, mode: 'execute' });
        setDraft('');
        void execute(agreed.intent, text);
        return;
      }
      push({ kind: 'user', text, mode: 'ask' });
      setDraft('');
      setBusy(true);
      const runId = push({ kind: 'run', phase: 'thinking' });
      void ask(text)
        .then(({ res, data }) => {
          if (data?.status !== 'discuss') {
            failWith(runId, errorList(data, res.status, 'The agent could not answer'), text, 'ask');
            return;
          }
          drop(runId);
          const p = (data.proposal ?? null) as Proposal | null;
          proposalRef.current = p;
          setProposal(p);
          push({
            kind: 'agent',
            text: String(data.reply ?? ''),
            ...(p ? { proposal: p } : {}),
            ...(data.needsInput ? { needsInput: String(data.needsInput) } : {}),
          });
        })
        .catch((e: unknown) => failWith(runId, [e instanceof Error ? e.message : 'Network error.'], text, 'ask'))
        .finally(() => setBusy(false));
    },
    [busy, push, drop, ask, failWith, execute],
  );

  // ── composer ────────────────────────────────────────────────────────────

  const composer = (
    <div className={started ? 'shrink-0 border-t border-neutral-200 px-3 py-2.5 dark:border-neutral-800' : 'px-5'}>
      <div
        className={
          started
            ? 'flex items-end gap-1 rounded-[8px] border border-neutral-200 bg-white p-1.5 focus-within:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900 dark:focus-within:border-neutral-600'
            : 'flex items-end gap-1 rounded-[10px] border border-neutral-300 bg-white p-2 shadow-elevated focus-within:border-neutral-500 dark:border-neutral-700 dark:bg-neutral-900 dark:focus-within:border-neutral-500'
        }
      >
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit(draft);
              return;
            }
            e.stopPropagation();
          }}
          rows={started ? 1 : 2}
          placeholder={started ? 'Discuss, refine, or say “do it”' : 'Describe a change, or ask about this deck…'}
          aria-label="Agent instruction"
          className="max-h-32 min-h-[26px] w-full resize-none bg-transparent px-1 py-1 text-[13px] leading-snug text-neutral-800 outline-none placeholder:text-neutral-400 dark:text-neutral-100"
        />
        <ToolButton
          label={busy ? 'Working' : 'Send'}
          iconOnly
          variant="primary"
          disabled={busy || !draft.trim()}
          onClick={() => submit(draft)}
          tip="top"
        />
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2 px-0.5">
        <span className="truncate text-[10px] text-neutral-400">Enter sends · Shift+Enter for a new line</span>
        {proposal && !busy && (
          <button
            type="button"
            onClick={() => submit('do it')}
            className="inline-flex items-center gap-1 rounded-[5px] bg-neutral-900 px-2 py-1 text-[11px] font-medium text-white transition-colors hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900"
          >
            <Check size={12} strokeWidth={2.4} aria-hidden="true" />
            Do it
          </button>
        )}
      </div>
    </div>
  );

  const contextBar = (
    <div className="flex shrink-0 items-center gap-1.5 border-b border-neutral-200 px-3 py-1.5 text-[11px] text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
      <Crosshair size={12} strokeWidth={1.75} className="shrink-0 text-neutral-400" aria-hidden="true" />
      <span className="truncate">
        {slideIndex > 0 ? `Slide ${slideIndex}` : 'No slide'}
        {slide?.name ? <span className="text-neutral-400"> · {slide.name}</span> : null}
      </span>
      <span className="text-neutral-300 dark:text-neutral-700" aria-hidden="true">·</span>
      <span className="truncate">
        {selectedKinds.length === 0
          ? 'whole slide'
          : `${selectedKinds.length} selected · ${selectedKinds.slice(0, 2).join(', ')}`}
      </span>
      {/* Model picker: one control, always visible, so it is clear which model
          the agent will use before anything is sent. */}
      <div className="ml-auto shrink-0">
        <Segmented
          size="xs"
          ariaLabel="Agent model"
          value={model}
          onChange={selectModel}
          options={AGENT_MODEL_OPTIONS.map((o) => ({
            value: o.id,
            title: `${o.label} — ${o.hint}`,
            // Compact label so all three fit the dock without truncating.
            label: o.id === 'gemini-3.5-flash-lite' ? 'Lite' : o.id === 'gemini-3.1-pro' ? 'Pro' : '3.7',
          }))}
        />
      </div>
    </div>
  );

  // ── empty state: centred composer, no stack of cards ────────────────────

  if (!started) {
    return (
      <div className="flex h-full min-h-0 flex-col" data-testid="agent-panel">
        {contextBar}
        <div className="flex min-h-0 flex-1 flex-col justify-center gap-4 px-5 py-6">
          <div>
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-neutral-900 dark:text-neutral-50">
              What should we change?
            </h2>
            <p className="mt-1 text-[12px] leading-relaxed text-neutral-500 dark:text-neutral-400">
              The agent reads this deck before it answers. Agree the plan, then say
              <span className="mx-1 font-medium text-neutral-700 dark:text-neutral-200">do it</span>
              to apply it.
            </p>
          </div>
          {composer}
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => submit(s)}
                className="rounded-[6px] border border-neutral-200 px-2 py-1 text-left text-[11px] leading-tight text-neutral-600 transition-colors hover:border-neutral-300 hover:bg-neutral-50 hover:text-neutral-900 dark:border-neutral-800 dark:text-neutral-400 dark:hover:border-neutral-700 dark:hover:bg-neutral-900 dark:hover:text-neutral-100"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ── conversation: transcript above, composer docked below ───────────────

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="agent-panel">
      {contextBar}
      <div
        ref={transcriptRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3"
        data-testid="agent-transcript"
      >
        <ol className="space-y-2.5">
          {turns.map((t) => (
            <li key={t.id}>
              {t.kind === 'user' && (
                <div className="flex justify-end">
                  <p
                    className={
                      t.mode === 'execute'
                        ? 'max-w-[92%] whitespace-pre-wrap break-words rounded-[8px] border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[13px] leading-snug text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-100'
                        : 'max-w-[92%] whitespace-pre-wrap break-words rounded-[8px] bg-neutral-100 px-2.5 py-1.5 text-[13px] leading-snug text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100'
                    }
                  >
                    {t.text}
                  </p>
                </div>
              )}

              {t.kind === 'agent' && (
                <div className="space-y-2">
                  <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-neutral-700 dark:text-neutral-300">
                    {t.text}
                  </p>
                  {t.needsInput && (
                    <p className="flex items-start gap-1.5 rounded-[6px] border border-amber-300 bg-amber-50 px-2 py-1.5 text-[12px] leading-snug text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                      <CircleAlert size={13} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <span>{t.needsInput}</span>
                    </p>
                  )}
                  {t.proposal && (
                    <div
                      className="space-y-2 rounded-[8px] border border-neutral-200 bg-neutral-50 px-2.5 py-2 dark:border-neutral-800 dark:bg-neutral-900/60"
                      role="region"
                      aria-label="Proposed change awaiting approval"
                    >
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-neutral-500 dark:text-neutral-400">
                        <Sparkles size={12} strokeWidth={1.75} aria-hidden="true" />
                        Proposed plan{t.proposal.destructive ? ' · destructive' : ''}
                      </p>
                      {t.proposal.steps.length > 0 && (
                        <ol className="space-y-1 text-[12px] leading-snug text-neutral-700 dark:text-neutral-300">
                          {t.proposal.steps.map((s, i) => (
                            <li key={i} className="flex gap-1.5">
                              <span className="mt-px shrink-0 font-mono text-[10px] text-neutral-400">{i + 1}</span>
                              <span>{s}</span>
                            </li>
                          ))}
                        </ol>
                      )}
                      <div className="flex items-center gap-1.5">
                        <ToolButton
                          label="Do it"
                          size="xs"
                          variant="primary"
                          icon={<Check size={12} strokeWidth={2.4} aria-hidden="true" />}
                          onClick={() => {
                            push({ kind: 'user', text: 'do it', mode: 'execute' });
                            void execute(t.proposal!.intent, 'do it');
                          }}
                        />
                        <span className="text-[10px] text-neutral-400">or type “do it”</span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {t.kind === 'run' && <RunStrip phase={t.phase} detail={t.detail} />}

              {t.kind === 'done' && (
                <div className="space-y-1.5 rounded-[8px] border border-emerald-200 bg-emerald-50 px-2.5 py-2 dark:border-emerald-900 dark:bg-emerald-950/30">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-emerald-700 dark:text-emerald-300">
                    <Check size={12} strokeWidth={2.4} aria-hidden="true" />
                    Applied · one undo step
                  </p>
                  {t.lines.length > 0 && (
                    <ul className="space-y-0.5 text-[12px] leading-snug text-emerald-950 dark:text-emerald-100">
                      {t.lines.map((l, i) => (
                        <li key={i}>{l}</li>
                      ))}
                    </ul>
                  )}
                  {countLine(t.counts) && (
                    <p className="font-mono text-[11px] text-emerald-800/80 dark:text-emerald-300/80">{countLine(t.counts)}</p>
                  )}
                  <ToolButton
                    label="Undo agent change"
                    keys="Ctrl+Z"
                    size="xs"
                    variant="outline"
                    icon={<Undo2 size={12} aria-hidden="true" />}
                    disabled={!canUndo}
                    onClick={undo}
                  />
                </div>
              )}

              {t.kind === 'preview' && (
                <div
                  className="space-y-2 rounded-[8px] border border-amber-300 bg-amber-50 px-2.5 py-2 dark:border-amber-800 dark:bg-amber-950/40"
                  role="region"
                  aria-label="Agent preview awaiting approval"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-amber-800 dark:text-amber-200">
                    Approval needed{t.destructive ? ' · destructive' : ''}
                  </p>
                  <ul className="space-y-0.5 text-[12px] leading-snug text-amber-950 dark:text-amber-100">
                    {t.lines.map((l, i) => (
                      <li key={i}>{l}</li>
                    ))}
                  </ul>
                  {countLine(t.counts) && (
                    <p className="font-mono text-[11px] text-amber-800/80 dark:text-amber-300/80">{countLine(t.counts)}</p>
                  )}
                  <div className="flex items-center gap-1.5">
                    <ToolButton
                      label="Apply changes"
                      size="xs"
                      variant="primary"
                      disabled={busy}
                      onClick={() => void approve(t.id, t.operations, 'approved preview')}
                    />
                    <ToolButton label="Discard" size="xs" variant="ghost" onClick={() => drop(t.id)} />
                  </div>
                </div>
              )}

              {t.kind === 'error' && (
                <div
                  className="space-y-1.5 rounded-[8px] border border-red-200 bg-red-50 px-2.5 py-2 dark:border-red-900 dark:bg-red-950/40"
                  role="alert"
                >
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-red-700 dark:text-red-300">
                    <CircleAlert size={12} strokeWidth={2} aria-hidden="true" />
                    Couldn’t complete that
                  </p>
                  <ul className="space-y-0.5 text-[12px] leading-snug text-red-950 dark:text-red-100">
                    {t.messages.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                  <ToolButton
                    label="Retry"
                    size="xs"
                    variant="outline"
                    onClick={() => submit(t.retryText)}
                  />
                </div>
              )}
            </li>
          ))}
        </ol>
      </div>
      {composer}
    </div>
  );
}

function RunStrip({ phase, detail }: { phase: RunPhase; detail?: string }) {
  const index = PHASES.indexOf(phase);
  return (
    <div
      className="rounded-[8px] border border-neutral-200 px-2.5 py-2 dark:border-neutral-800"
      data-testid="agent-run"
      data-phase={phase}
      aria-live="polite"
    >
      <p className="flex items-center gap-1.5 text-[12px] font-medium text-neutral-700 dark:text-neutral-300">
        <Loader2 size={12} strokeWidth={2} className="shrink-0 animate-spin text-neutral-400" aria-hidden="true" />
        {PHASE_COPY[phase]}
        {detail ? <span className="truncate font-normal text-neutral-400">· {detail}</span> : null}
      </p>
      <ol className="mt-1.5 flex items-center gap-1" aria-hidden="true">
        {PHASES.map((p, i) => (
          <li
            key={p}
            className={
              i < index
                ? 'h-0.5 flex-1 rounded-full bg-neutral-400 dark:bg-neutral-600'
                : i === index
                  ? 'h-0.5 flex-1 rounded-full bg-neutral-900 dark:bg-neutral-100'
                  : 'h-0.5 flex-1 rounded-full bg-neutral-200 dark:bg-neutral-800'
            }
          />
        ))}
      </ol>
    </div>
  );
}
