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
import { isMultiSlideDeckCreation } from '@/lib/presentations/agent/design';
import { readAgentResponse } from '@/lib/presentations/agent/stream-protocol';
import type { Presentation } from '@/lib/presentations/schema';
import { ToolButton } from './editor-ui';
import { DeckSlidePreview } from './mobile/DeckSlidePreview';
import { ModelSelector } from '@/components/ai/ModelSelector';
import { useModelSelection } from '@/lib/ai/use-model-selection';
import { findRenderedSlide, measureRenderedSlide } from './render-review';
import { inspectRenderedSlideSettled } from '@/lib/presentations/render-inspection';
import {
  captureSummaryOf,
  RenderedDeckSession,
  slideVerificationViews,
  verificationHeadline,
  visualAssessmentOf,
} from '@/lib/presentations/agent/rendered-quality';
import type { QualityReport } from '@/lib/presentations/quality-contract';
import { runRenderedDeckPass, nextPaint } from './rendered-verification';
import { captureSlideStage } from './slide-capture';
import { attachVersionQuality, loadPresentationRemote } from '@/lib/presentations/client';
import { adoptCanonicalVersion } from '@/lib/presentations/canonical-version';
import { fingerprint } from '@/lib/presentations/fingerprint';
import {
  recoverVisionRepair,
  snapshotPresentation,
  type RepairAttemptResponse,
  type RepairDefect,
} from './vision-repair-recovery';
import { Check, CircleAlert, Crosshair, ImagePlus, Loader2, MessageSquare, PanelLeft, PanelRightClose, Plus, Sparkles, Trash2, Undo2 } from 'lucide-react';
import { SourceFilesTray } from './SourceFilesTray';
import { AgentMediaTray } from './AgentMediaTray';
import {
  createChatSession,
  deleteChatSession,
  deriveSessionTitle,
  filterPersistableTurns,
  loadChatSessions,
  saveChatSessions,
  type AgentChatSession,
} from './agent-chat-sessions';
import type { AttachedSourceFile } from './source-files';

type RunPhase = 'thinking' | 'planning' | 'editing' | 'validating';

interface Proposal {
  intent: string;
  steps: string[];
  destructive: boolean;
  scope?: 'single' | 'multi' | 'deck';
}

function isBlankStarterDeck(d: Presentation): boolean {
  if (d.slides.length === 0) return true;
  if (d.slides.length > 1) return false;
  const s = d.slides[0];
  return s.elements.length === 0 && !s.source;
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

/** Per-slide wording. `verified` is a measured pass, never an aesthetic claim. */
const VERIFICATION_STATE_LABEL: Record<string, string> = {
  verified: 'measured · no deterministic defect',
  flagged: 'measured · defect found',
  stale_modified: 'changed after inspection · not re-inspected',
  skipped: 'not inspected',
  unassessed: 'not assessed',
};

function verificationDot(state: string): string {
  if (state === 'verified') return 'bg-emerald-500';
  if (state === 'flagged') return 'bg-amber-500';
  return 'bg-slate-400 dark:bg-slate-600';
}

let seq = 0;
function nextId(): string {
  seq += 1;
  return `t${seq}`;
}

function num(summary: Record<string, unknown> | undefined, key: string): number {
  return Number(summary?.[key] ?? 0);
}

/** A checkpoint version from an untrusted response; null when it is not one. */
function asVersion(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isInteger(n) && n >= 1 ? n : null;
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

/**
 * Only treat a theme as intentionally locked when the user customized tokens/fonts,
 * picked a non-default theme name, or is editing an already multi-slide deck.
 * Untouched starter decks stay unlocked so Agent R uses bespoke Art Direction per topic.
 */
function hasAuthoredTheme(doc: Presentation): boolean {
  const name = doc.theme?.name?.trim();
  if (!name) return false;
  const hasTokens = Object.keys(doc.theme?.tokens ?? {}).length > 0;
  const hasFonts = Object.values(doc.theme?.fontPair ?? {}).some(
    (v) => typeof v === 'string' && v.trim().length > 0,
  );
  if (name !== 'R1 Editorial' || hasTokens || hasFonts) return true;
  return doc.slides.length > 1;
}

function errorList(data: unknown, status: number, fallback: string): string[] {
  const d = data as { errors?: { message?: string }[]; error?: unknown } | null;
  if (d && Array.isArray(d.errors) && d.errors.length > 0) {
    return d.errors.slice(0, 3).map((e) => e?.message || fallback);
  }
  if (d && typeof d.error === 'string' && d.error.trim()) {
    return [d.error.trim()];
  }
  return [`${fallback} (${status}).`];
}

/**
 * A stable identity for a measured finding, so two measurements of the same
 * problem compare equal and the recovery loop can tell whether a repair fixed
 * it. The wording of the finding is human-facing and may change; the id is not.
 */
function classifyProblem(text: string): string {
  const t = text.toLowerCase();
  if (t.includes('past the slide edge') || t.includes('boundary clips')) return 'content-outside-viewport';
  if (t.includes('cut off inside its own box')) return 'clipped';
  if (t.includes('overlaps other content')) return 'overlap';
  if (t.includes('no dominant element')) return 'flat-type';
  if (t.includes('below the projection floor')) return 'tiny-type';
  if (t.includes('low contrast')) return 'contrast';
  if (t.includes('characters of text on one slide')) return 'too-dense';
  if (t.includes('nothing drawn on the slide')) return 'no-visual';
  if (t.includes('aspect ratio') || t.includes('not the 16:9')) return 'aspect-ratio';
  if (t.includes('nothing visible was painted')) return 'blank';
  if (t.includes('assets did not load')) return 'asset-missing';
  if (t.includes('reveal') || t.includes('animation')) return 'animation-incomplete';
  return 'measured';
}

/** Merge the DOM-evidence defects and the measured findings into stable ids. */
function collectRenderedDefects(
  evidence: { defects: { kind: string; detail: string }[] },
  measured: string[],
): RepairDefect[] {
  const out: RepairDefect[] = [];
  const seen = new Set<string>();
  const add = (id: string, detail: string) => {
    const key = id || 'measured';
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ id: key, detail });
  };
  for (const defect of evidence.defects) add(defect.kind, defect.detail);
  for (const finding of measured) add(classifyProblem(finding), finding);
  return out;
}

type Summary = Record<string, unknown>;

/** What this browser measured for the last AI commit, and whether it was saved. */
interface DeckVerificationState {
  report: QualityReport | null;
  final: boolean;
  /** Checkpoint version the report describes, when the server reported one. */
  version: number | null;
  persisted: boolean;
  persistError?: string;
}

export function AgentPanel() {
  const { doc, selection, select, commitExternal, undo, canUndo, flashSlide } = usePresentationStore();
  const { presentationId, collapseAgent } = useStudio();
  const initialSessionState = useMemo(() => loadChatSessions(presentationId), [presentationId]);
  const [sessions, setSessions] = useState<AgentChatSession[]>(initialSessionState.sessions);
  const [activeSessionId, setActiveSessionId] = useState<string>(initialSessionState.activeId);
  const [turns, setTurns] = useState<Turn[]>(
    () => (initialSessionState.sessions.find((s) => s.id === initialSessionState.activeId)?.turns as Turn[]) ?? [],
  );
  const [chatsOpen, setChatsOpen] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [sourceFiles, setSourceFiles] = useState<AttachedSourceFile[]>([]);
  const [livePreview, setLivePreview] = useState<{
    doc: Presentation;
    completedSlides: number;
    totalSlides: number;
    isDraft: boolean;
  } | null>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);
  /** The agreed task awaiting an explicit execution command. */
  const proposalRef = useRef<Proposal | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  /** Per-slide content versions + captured evidence for this editing session. */
  const verificationSession = useRef(new RenderedDeckSession());
  const [verification, setVerification] = useState<DeckVerificationState | null>(null);
  const [verifying, setVerifying] = useState(false);
  const verifyingRef = useRef(false);
  /** The document as of the last render, and after any manual remount. Lets a
   *  long-running recovery read "the document in the editor right now". */
  const docRef = useRef(doc);
  useEffect(() => {
    docRef.current = doc;
  }, [doc]);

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

  // The model this panel's requests run on — the account's "presentation"
  // selection (server-validated; omitted while loading, the server then
  // resolves the saved preference itself).
  const presentationModels = useModelSelection('presentation');
  const model = presentationModels.state?.selection?.modelId;

  const started = turns.length > 0;
  const lastPresIdRef = useRef(presentationId);
  useEffect(() => {
    if (lastPresIdRef.current === presentationId) return;
    lastPresIdRef.current = presentationId;
    const loaded = loadChatSessions(presentationId);
    setSessions(loaded.sessions);
    setActiveSessionId(loaded.activeId);
    setTurns((loaded.sessions.find((s) => s.id === loaded.activeId)?.turns as Turn[]) ?? []);
    proposalRef.current = null;
    setProposal(null);
    setLivePreview(null);
    setChatsOpen(false);
  }, [presentationId]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0],
    [sessions, activeSessionId],
  );
  const imageCount = useMemo(
    () => sourceFiles.filter((f) => f.kind === 'image').length,
    [sourceFiles],
  );

  // Sync persisted turns for the active chat thread to localStorage
  useEffect(() => {
    const persistable = filterPersistableTurns(turns);
    const firstUser = persistable.find((t): t is Extract<typeof t, { kind: 'user' }> => t.kind === 'user');
    setSessions((prev) => {
      let changed = false;
      const next = prev.map((s) => {
        if (s.id !== activeSessionId) return s;
        const nextTitle = s.title === 'New chat' && firstUser ? deriveSessionTitle(firstUser.text) : s.title;
        if (
          s.title === nextTitle &&
          JSON.stringify(s.turns) === JSON.stringify(persistable)
        ) {
          return s;
        }
        changed = true;
        return { ...s, title: nextTitle, updatedAt: Date.now(), turns: persistable };
      });
      if (!changed) return prev;
      if (persistable.length > 0 || prev.length > 1) {
        saveChatSessions(presentationId, next, activeSessionId);
      }
      return next;
    });
  }, [turns, activeSessionId, presentationId]);

  const selectChatSession = useCallback(
    (targetId: string) => {
      if (busy || targetId === activeSessionId) {
        setChatsOpen(false);
        return;
      }
      const target = sessions.find((s) => s.id === targetId);
      if (!target) return;
      setActiveSessionId(targetId);
      setTurns((target.turns as Turn[]) ?? []);
      proposalRef.current = null;
      setProposal(null);
      setLivePreview(null);
      setChatsOpen(false);
      saveChatSessions(presentationId, sessions, targetId);
    },
    [busy, activeSessionId, sessions, presentationId],
  );

  const startNewChat = useCallback(() => {
    if (busy) return;
    const fresh = createChatSession('New chat');
    const next = [fresh, ...sessions];
    setSessions(next);
    setActiveSessionId(fresh.id);
    setTurns([]);
    proposalRef.current = null;
    setProposal(null);
    setLivePreview(null);
    setChatsOpen(false);
    saveChatSessions(presentationId, next, fresh.id);
  }, [busy, sessions, presentationId]);

  const removeChatSession = useCallback(
    (idToDelete: string) => {
      if (busy) return;
      const result = deleteChatSession(sessions, idToDelete, activeSessionId);
      setSessions(result.sessions);
      setActiveSessionId(result.activeId);
      const nextActive = result.sessions.find((s) => s.id === result.activeId);
      setTurns((nextActive?.turns as Turn[]) ?? []);
      proposalRef.current = null;
      setProposal(null);
      saveChatSessions(presentationId, result.sessions, result.activeId);
    },
    [busy, sessions, activeSessionId, presentationId],
  );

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
    () =>
      turns
        .filter(
          (t): t is Extract<Turn, { kind: 'user' | 'agent' }> =>
            t.kind === 'user' || t.kind === 'agent',
        )
        .slice(-12)
        .map((t) => ({
          role: t.kind === 'user' ? ('user' as const) : ('agent' as const),
          text: t.text.slice(0, 600),
        })),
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

  const readyFileIds = useMemo(
    () => sourceFiles.filter((f) => f.status === 'ready' && f.fileId).map((f) => f.fileId as string),
    [sourceFiles],
  );
  const uploadingFiles = useMemo(
    () => sourceFiles.some((f) => f.status === 'uploading' || f.status === 'extracting'),
    [sourceFiles],
  );

  // ── verb 1: execute the agreed task ─────────────────────────────────────

  const runPlan = useCallback(
    async (intent: string, label: string, runId?: string) => {
      const res = await fetch('/api/presentations/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // `elementIds` belongs under `selection` — the request schema reads it
        // from there, so spreading it at the top level silently dropped the
        // selection and every request arrived with none.
        body: JSON.stringify({
          presentationId,
          action: 'plan',
          intent,
          slideId: scope.slideId,
          selection: { elementIds: scope.elementIds },
          label,
          model,
          ...(hasAuthoredTheme(docRef.current) ? { theme: docRef.current.theme.name } : {}),
          ...(readyFileIds.length > 0 ? { context: { fileIds: readyFileIds, taskQuery: intent } } : {}),
          stream: true,
        }),
      });
      const { status, data, streamed } = await readAgentResponse(res, {
        onDraft: (ev) => {
          setLivePreview({
            doc: ev.document,
            completedSlides: ev.completedSlides,
            totalSlides: ev.totalSlides,
            isDraft: true,
          });
          if (runId) patch(runId, { phase: ev.phase, ...(ev.detail ? { detail: ev.detail } : {}) });
        },
        onProgress: (ev) => {
          setLivePreview({
            doc: ev.document,
            completedSlides: ev.completedSlides,
            totalSlides: ev.totalSlides,
            isDraft: false,
          });
          if (runId) patch(runId, { phase: ev.phase, ...(ev.detail ? { detail: ev.detail } : {}) });
        },
      });
      return {
        res,
        status,
        streamed,
        data: data as (Summary & { status?: string; document?: Presentation; operations?: unknown[] }) | null,
      };
    },
    [presentationId, scope, model, doc.theme?.name, readyFileIds, patch],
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
    async (
      runId: string,
      data: { status?: string; document?: Presentation; summary?: Summary; version?: unknown },
      label: string,
      options?: { skipStageDelay?: boolean },
    ) => {
      if (data.status !== 'applied' || !data.document) return false;
      const summary = (data.summary ?? {}) as Summary;
      const names = (Array.isArray(summary.affectedSlides) ? (summary.affectedSlides as string[]) : [])
        .map((id) => doc.slides.find((s) => s.id === id)?.name)
        .filter((n): n is string => Boolean(n));
      if (!options?.skipStageDelay) {
        // The stages below are the real steps: resolve the plan, apply it, then
        // pass the store's validation gate. A fast response would flash them
        // past, so each visible stage is held briefly.
        await stage(runId, 'planning');
        await stage(runId, 'editing', names.slice(0, 2).join(' · '));
        await stage(runId, 'validating');
      } else {
        patch(runId, { phase: 'validating', detail: names.slice(0, 2).join(' · ') });
      }
      commitExternal(data.document, `AI: ${label.slice(0, 80)}`);
      // The commit put this exact document into the editor and the server
      // holds it at `version`: adopt both as the canonical merge base, so the
      // follow-up autosave CASes instead of blind-writing (and a concurrent
      // autosave merges instead of conflicting).
      const committedVersion = asVersion(data.version);
      if (committedVersion !== null) adoptCanonicalVersion(presentationId, committedVersion, data.document);
      reveal(summary, data.document);
      drop(runId);
      push({ kind: 'done', lines: asLines(summary), counts: countsOf(summary) });
      return true;
    },
    [doc.slides, stage, patch, commitExternal, presentationId, reveal, drop, push],
  );

  const clearProposal = useCallback(() => {
    proposalRef.current = null;
    setProposal(null);
  }, []);

  // ── rendered verification: measure the deck this browser actually draws ────
  // This is deliberately separate from the redraw review above. That one judges
  // ONE slide and feeds the model; this one records per-slide evidence for the
  // whole deck, keyed by content hash, and only persists when the pass is final
  // and describes exactly the checkpoint the server just wrote.
  //
  // No image leaves the browser: capture happens locally, and the critic is
  // explicitly unavailable in this build, so the report says "not assessed"
  // rather than inventing an aesthetic score.
  const verifyDeck = useCallback(
    async (nextDoc: Presentation, version: number | null) => {
      if (verifyingRef.current) return;
      verifyingRef.current = true;
      setVerifying(true);
      try {
        const result = await runRenderedDeckPass({
          doc: nextDoc,
          session: verificationSession.current,
          stage: () => findRenderedSlide(),
          inspect: (root, slideVersion) => inspectRenderedSlideSettled(root, { slideVersion }),
          capture: (root) => captureSlideStage(root),
          select: (next) => select({ slideId: next.slideId, elementIds: [] }),
          waitForPaint: () => nextPaint(),
          critic: {
            available: false,
            reason: 'no vision provider is configured for this browser, and slide images are never uploaded',
          },
          maxSlides: 12,
          budgetMs: 15_000,
        });

        let persisted = false;
        let persistError: string | undefined;
        if (result.report && result.final) {
          if (version === null) {
            persistError = 'the server did not report which checkpoint this describes';
          } else {
            try {
              const attached = await attachVersionQuality(presentationId, version, nextDoc, result.report);
              persisted = attached.attached;
              if (!persisted) persistError = 'the checkpoint did not accept the report';
            } catch (e) {
              persistError = e instanceof Error ? e.message : 'the report could not be attached';
            }
          }
        }

        setVerification({
          report: result.report,
          final: result.final,
          version,
          persisted,
          ...(persistError ? { persistError } : {}),
        });
      } catch (e) {
        setVerification({
          report: null,
          final: false,
          version,
          persisted: false,
          persistError: e instanceof Error ? e.message : 'rendered verification could not run',
        });
      } finally {
        verifyingRef.current = false;
        setVerifying(false);
      }
    },
    [presentationId, select],
  );

  // Re-read the non-§10 blocks with their narrow, defensive readers. A report
  // read back from storage keeps them, but the base contract type does not name
  // them, so every UI read goes through these.
  const verificationViews = useMemo(
    () => (verification?.report
      ? slideVerificationViews(verification.report, doc.slides.map((s) => s.id))
      : []),
    [verification, doc.slides],
  );
  const verificationCapture = useMemo(
    () => captureSummaryOf(verification?.report ?? null),
    [verification],
  );
  const verificationVisual = useMemo(
    () => visualAssessmentOf(verification?.report ?? null),
    [verification],
  );

  // ── visual review: measure what actually rendered, redraw if it was wrong ──
  // The server reads markup; only this browser lays it out. So after a design
  // lands, the slide is measured in its real 1280x720 rendering and any
  // problems are sent back as `renderProblems` for exactly one redraw — a
  // review that fed itself would never stop.
  const reviewRendered = useCallback(
    async (intent: string, label: string): Promise<{ doc: Presentation; version: number | null } | null> => {
      const settle = async () => {
        await new Promise<void>((resolve) => {
          if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 120)));
          } else {
            setTimeout(resolve, 120);
          }
        });
      };
      await settle();
      const root = findRenderedSlide();
      // Judge the SETTLED slide: a reveal that starts hidden and finishes
      // visible must be measured after it finishes, not on an arbitrary frame.
      const evidence = await inspectRenderedSlideSettled(root);
      if (!root || !evidence.available) {
        // No layout, no claim. "We could not measure it" is not "it is fine".
        push({
          kind: 'agent',
          text: `Rendered review unavailable: ${evidence.defects[0]?.detail ?? 'the slide is not laid out in this surface'}. No redraw was requested.`,
        });
        return null;
      }
      const measured = measureRenderedSlide(root);
      const initialDefects = collectRenderedDefects(evidence, measured);
      const problems = initialDefects.map((d) => d.detail);
      if (problems.length === 0) {
        push({
          kind: 'agent',
          text: 'Rendered review: measured on the settled 1280×720 slide — content is visible inside the frame, assets loaded, and the reveal finished with nothing clipped or overlapping.',
        });
        return null;
      }
      push({
        kind: 'agent',
        text: `Measured on the settled rendered slide:\n${problems.map((p) => `• ${p}`).join('\n')}\nRedrawing against those measurements…`,
      });
      const runId = push({ kind: 'run', phase: 'thinking', detail: 'Redrawing from the rendered review' });
      const slideId = scope.slideId;
      if (!slideId) {
        failWith(runId, ['The slide to redraw could not be identified.'], intent, 'execute');
        return null;
      }
      /** The defects as understood right now, used when a remeasure can't run. */
      let defectsNow = initialDefects;

      /** Mount a candidate document in the editor stage so it can be measured. */
      const mountForMeasurement = async (next: Presentation, target: string) => {
        if (fingerprint(docRef.current) !== fingerprint(next)) {
          commitExternal(next, 'AI: re-read latest before repair');
          docRef.current = next;
        }
        if (selection.slideId !== target) select({ slideId: target, elementIds: [] });
        await nextPaint();
        await settle();
      };

      const result = await recoverVisionRepair(
        {
          snapshotOf: snapshotPresentation,
          currentDocument: () => docRef.current,
          readLatest: async () => {
            const latest = await loadPresentationRemote(presentationId);
            return { document: latest.document, version: latest.version };
          },
          requestRepair: async (attempt): Promise<RepairAttemptResponse> => {
            try {
              const res = await fetch('/api/presentations/agent', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  presentationId, action: 'design', intent, slideId: attempt.slideId,
                  renderProblems: attempt.defects.map((d) => d.detail), label, model,
                  ...(hasAuthoredTheme(docRef.current) ? { theme: docRef.current.theme.name } : {}),
                  ...(readyFileIds.length > 0 ? { context: { fileIds: readyFileIds, taskQuery: intent } } : {}),
                }),
              });
              const data = (await res.json().catch(() => null)) as
                | { status?: string; document?: Presentation; version?: unknown; errors?: { message?: string }[] }
                | null;
              if (res.status === 409 || data?.status === 'stale') {
                return { status: 'stale', ...(data?.errors?.[0]?.message ? { message: data.errors[0].message } : {}) };
              }
              if (res.ok && data?.status === 'applied' && data.document) {
                return { status: 'applied', document: data.document, version: asVersion(data.version) };
              }
              return { status: 'failed', message: errorList(data, res.status, 'The slide could not be redrawn from the review')[0] };
            } catch (e) {
              return { status: 'failed', message: e instanceof Error ? e.message : 'Network error.' };
            }
          },
          measure: async (candidate: Presentation, target: string): Promise<RepairDefect[]> => {
            await mountForMeasurement(candidate, target);
            const liveRoot = findRenderedSlide();
            const liveEvidence = await inspectRenderedSlideSettled(liveRoot);
            if (!liveRoot || !liveEvidence.available) {
              // Not measurable: report the defect as still present rather than
              // claiming a false pass.
              return defectsNow;
            }
            const defects = collectRenderedDefects(liveEvidence, measureRenderedSlide(liveRoot));
            defectsNow = defects;
            return defects;
          },
          maxAttempts: 2,
        },
        { slideId, defects: initialDefects },
      );

      if (result.ok && result.applied) {
        // The verified repair was committed to the editor during measurement
        // and the server holds it at `version`: adopt it as the canonical
        // merge base for the autosaves that follow.
        const appliedVersion = asVersion(result.applied.version);
        if (appliedVersion !== null) adoptCanonicalVersion(presentationId, appliedVersion, result.applied.document);
        drop(runId);
        push({ kind: 'done', lines: ['Redraw applied'], counts: { created: 0, modified: 1, deleted: 0 } });
        push({ kind: 'agent', text: result.message });
        return { doc: result.applied.document, version: result.applied.version };
      }
      if (result.reason === 'resolved-elsewhere') {
        drop(runId);
        push({ kind: 'agent', text: result.message });
        return null;
      }
      failWith(runId, [result.message], intent, 'execute');
      return null;
    },
    [push, drop, failWith, commitExternal, select, selection.slideId, presentationId, scope.slideId, model],
  );

  /** Execute: plan → validate → one undo step. */
  const execute = useCallback(
    async (intent: string, label: string) => {
      if (busy) return;
      setBusy(true);
      setLivePreview(null);
      const runId = push({ kind: 'run', phase: 'thinking' });
      try {
        const { res, status, streamed, data } = await runPlan(intent, label, runId);
        setLivePreview(null);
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
        if (!(await land(runId, data ?? {}, label, { skipStageDelay: streamed }))) {
          failWith(runId, errorList(data, status ?? res.status, 'The agent could not apply that'), intent, 'execute');
          return;
        }
        clearProposal();
        // A design-generation response is judged by pixels, not by markup:
        // measure the rendered slide once and redraw if it came out wrong.
        const mode = (data as { mode?: string } | null)?.mode;
        const committedVersion = asVersion((data as { version?: unknown } | null)?.version);
        let verifiedDoc = (data as { document?: Presentation } | null)?.document;
        let verifiedVersion = committedVersion;
        if (mode === 'design') {
          const redrawn = await reviewRendered(intent, label);
          if (redrawn) {
            verifiedDoc = redrawn.doc;
            verifiedVersion = redrawn.version ?? committedVersion;
          }
        }
        // Deck verification is bounded and only runs when the commit plausibly
        // changed what the slides look like. It never blocks the editor.
        const createdSlides = num(data?.summary as Summary | undefined, 'createdSlides');
        if (verifiedDoc && (mode === 'design' || createdSlides > 0)) {
          await verifyDeck(verifiedDoc, verifiedVersion);
        }
      } catch (e) {
        failWith(runId, [e instanceof Error ? e.message : 'Network error.'], intent, 'execute');
      } finally {
        setLivePreview(null);
        setBusy(false);
      }
    },
    [busy, push, drop, runPlan, land, failWith, clearProposal, reviewRendered, verifyDeck],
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
        const committed = (data as { document?: Presentation } | null)?.document;
        const version = asVersion((data as { version?: unknown } | null)?.version);
        const createdSlides = num(data?.summary as Summary | undefined, 'createdSlides');
        if (committed && createdSlides > 0) {
          await verifyDeck(committed, version);
        }
      } catch (e) {
        failWith(runId, [e instanceof Error ? e.message : 'Network error.'], label, 'execute');
      } finally {
        setBusy(false);
      }
    },
    [busy, push, drop, runApply, land, failWith, clearProposal, verifyDeck],
  );

  // ── verb 2: ask ─────────────────────────────────────────────────────────
  // Reads the live deck, answers, proposes. Never mutates the presentation.

  const ask = useCallback(
    async (text: string) => {
      const res = await fetch('/api/presentations/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          presentationId,
          action: 'discuss',
          intent: text,
          slideId: scope.slideId,
          selection: { elementIds: scope.elementIds },
          history,
          model,
          ...(readyFileIds.length > 0 ? { context: { fileIds: readyFileIds, taskQuery: text } } : {}),
        }),
      });
      const data = (await res.json().catch(() => null)) as (Summary & { status?: string }) | null;
      return { res, data };
    },
    [presentationId, scope, history, model, readyFileIds],
  );

  // ── the single composer entry point ─────────────────────────────────────
  // Keyboard send, the send button and a suggestion chip all obey the same
  // discuss-vs-execute rule, so the two paths can never diverge.

  const submit = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text || busy || uploadingFiles) return;
      const agreed = proposalRef.current;
      if (agreed && isExecutionCommand(text, true).execute) {
        push({ kind: 'user', text, mode: 'execute' });
        setDraft('');
        void execute(agreed.intent, text);
        return;
      }
      // On an untouched blank starter deck, a clear deck-creation topic goes
      // directly into full presentation generation instead of a slow discuss turn.
      const directCreation =
        !agreed &&
        !/[?؟]\s*$/.test(text) &&
        isBlankStarterDeck(docRef.current) &&
        isMultiSlideDeckCreation(text, {
          existingSlideCount: docRef.current.slides.length,
          hasReferenceFiles: readyFileIds.length > 0,
        });
      if (directCreation) {
        push({ kind: 'user', text, mode: 'execute' });
        setDraft('');
        void execute(text, text);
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
    [busy, push, drop, ask, failWith, execute, readyFileIds],
  );

  // ── composer ────────────────────────────────────────────────────────────

  const composer = (
    <div className={started ? 'shrink-0 border-t border-slate-200 px-3 py-2.5 dark:border-slate-800' : 'px-5'}>
      <div className="mb-2">
        <SourceFilesTray files={sourceFiles} onChange={setSourceFiles} disabled={busy} compact excludeImages />
      </div>
      <div
        className={
          started
            ? 'flex items-end gap-1 rounded-[8px] border border-slate-200 bg-white p-1.5 focus-within:border-slate-400 dark:border-slate-800 dark:bg-slate-900 dark:focus-within:border-slate-600'
            : 'flex items-end gap-1 rounded-[10px] border border-slate-300 bg-white p-2 shadow-elevated focus-within:border-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:focus-within:border-slate-500'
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
          className="max-h-32 min-h-[26px] w-full resize-none bg-transparent px-1 py-1 text-[13px] leading-snug text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100"
        />
        <ToolButton
          label={busy ? 'Working' : uploadingFiles ? 'Reading files' : 'Send'}
          iconOnly
          variant="primary"
          disabled={busy || uploadingFiles || !draft.trim()}
          onClick={() => submit(draft)}
          tip="top"
        />
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2 px-0.5">
        <span className="truncate text-[10px] text-slate-400">Enter sends · Shift+Enter for a new line</span>
        {proposal && !busy && (
          <button
            type="button"
            onClick={() => submit('do it')}
            className="inline-flex items-center gap-1 rounded-[5px] bg-slate-900 px-2 py-1 text-[11px] font-medium text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
          >
            <Check size={12} strokeWidth={2.4} aria-hidden="true" />
            Do it
          </button>
        )}
      </div>
    </div>
  );

  const contextBar = (
    <div className="flex shrink-0 items-center gap-1.5 border-b border-slate-200 px-3 py-1.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
      <Crosshair size={12} strokeWidth={1.75} className="shrink-0 text-slate-400" aria-hidden="true" />
      <span className="truncate">
        {slideIndex > 0 ? `Slide ${slideIndex}` : 'No slide'}
        {slide?.name ? <span className="text-slate-400"> · {slide.name}</span> : null}
      </span>
      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
      <span className="truncate">
        {selectedKinds.length === 0
          ? 'whole slide'
          : `${selectedKinds.length} selected · ${selectedKinds.slice(0, 2).join(', ')}`}
      </span>
      {/* Model picker: one control, always visible, so it is clear which model
          the agent will use before anything is sent. */}
      <div className="ms-auto min-w-[140px] max-w-[196px] shrink">
        <ModelSelector
          state={presentationModels.state}
          loading={presentationModels.loading}
          saving={presentationModels.saving}
          select={presentationModels.select}
          className="w-full"
        />
      </div>
    </div>
  );

  const agentHeader = (
    <div
      className="flex h-10 shrink-0 items-center justify-between gap-1.5 border-b border-slate-200 bg-slate-50/90 px-2.5 dark:border-slate-800 dark:bg-slate-900/80"
      data-testid="agent-header"
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          data-testid="agent-chats-toggle"
          aria-expanded={chatsOpen}
          aria-controls="r1-agent-chats-slider"
          onClick={() => setChatsOpen((v) => !v)}
          className={`inline-flex h-7 max-w-[180px] items-center gap-1.5 rounded-[7px] border px-2 text-[11.5px] font-medium transition-colors ${
            chatsOpen
              ? 'border-emerald-500/60 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
          }`}
          title="Open chat history slider"
        >
          <PanelLeft size={13} strokeWidth={1.85} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{activeSession?.title ?? 'New chat'}</span>
          {sessions.length > 1 && (
            <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {sessions.length}
            </span>
          )}
        </button>

        <button
          type="button"
          data-testid="agent-new-chat-quick"
          disabled={busy}
          onClick={startNewChat}
          title="Start a new chat"
          aria-label="New chat"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Plus size={13} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          data-testid="agent-media-toggle"
          aria-expanded={mediaOpen}
          onClick={() => setMediaOpen((v) => !v)}
          className={`inline-flex h-7 items-center gap-1 rounded-[7px] border px-2 text-[11px] font-medium transition-colors ${
            mediaOpen
              ? 'border-emerald-500/60 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
          }`}
          title="Upload your own images for the AI Presentation Agent"
        >
          <ImagePlus size={13} strokeWidth={1.85} aria-hidden="true" />
          <span>Images</span>
          {imageCount > 0 && (
            <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-white">
              {imageCount}
            </span>
          )}
        </button>

        {collapseAgent && (
          <ToolButton
            label="Collapse AI Agent"
            iconOnly
            size="sm"
            tip="left"
            onClick={collapseAgent}
            icon={<PanelRightClose size={14} strokeWidth={1.75} />}
          />
        )}
      </div>
    </div>
  );

  const chatsSlider = (
    <aside
      id="r1-agent-chats-slider"
      data-testid="agent-chats-slider"
      aria-label="Agent chats history"
      aria-hidden={!chatsOpen}
      className={`absolute inset-y-0 start-0 z-20 flex w-[238px] flex-col border-e border-slate-200 bg-white/98 shadow-xl backdrop-blur-sm motion-safe:transition-transform motion-safe:duration-200 dark:border-slate-800 dark:bg-slate-950/98 ${
        chatsOpen
          ? 'translate-x-0 pointer-events-auto'
          : '-translate-x-full rtl:translate-x-full pointer-events-none'
      }`}
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-2.5 py-2 dark:border-slate-800">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
          <MessageSquare size={12} aria-hidden="true" />
          Chats ({sessions.length})
        </span>
        <button
          type="button"
          data-testid="agent-new-chat"
          disabled={busy}
          onClick={startNewChat}
          className="inline-flex h-6 items-center gap-1 rounded-[6px] bg-slate-900 px-2 text-[10.5px] font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900"
        >
          <Plus size={11} strokeWidth={2.3} aria-hidden="true" />
          New Chat
        </button>
      </div>
      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2" data-testid="agent-chats-list">
        {sessions.map((s) => {
          const isCurrent = s.id === activeSessionId;
          return (
            <li
              key={s.id}
              data-testid={`agent-chat-item-${s.id}`}
              data-active={isCurrent ? 'true' : 'false'}
              className={`group flex items-center gap-1 rounded-[7px] border px-2 py-1.5 transition-colors ${
                isCurrent
                  ? 'border-emerald-500/40 bg-emerald-50/70 dark:border-emerald-700/60 dark:bg-emerald-950/40'
                  : 'border-transparent hover:border-slate-200 hover:bg-slate-50 dark:hover:border-slate-800 dark:hover:bg-slate-900'
              }`}
            >
              <button
                type="button"
                disabled={busy}
                onClick={() => selectChatSession(s.id)}
                className="min-w-0 flex-1 text-start"
              >
                <p className="truncate text-[12px] font-medium text-slate-800 dark:text-slate-100">
                  {s.title}
                </p>
                <p className="text-[10px] text-slate-400">
                  {s.turns.length === 0 ? 'Empty' : `${s.turns.length} messages`}
                </p>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => removeChatSession(s.id)}
                aria-label={`Delete chat ${s.title}`}
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-400 opacity-70 hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 disabled:opacity-30 dark:hover:bg-red-950/40 dark:hover:text-red-400"
              >
                <Trash2 size={11} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );

  // ── empty state: centred composer, no stack of cards ────────────────────

  if (!started) {
    return (
      <div className="flex h-full min-h-0 flex-col" data-testid="agent-panel">
        {agentHeader}
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {chatsSlider}
          {contextBar}
          {mediaOpen && (
            <div className="shrink-0 border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
              <AgentMediaTray files={sourceFiles} onChange={setSourceFiles} disabled={busy} />
            </div>
          )}
          <div className="flex min-h-0 flex-1 flex-col justify-center gap-4 overflow-y-auto px-5 py-6">
            <div>
              <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-slate-900 dark:text-slate-50">
                What should we change?
              </h2>
              <p className="mt-1 text-[12px] leading-relaxed text-slate-500 dark:text-slate-400">
                The agent reads this deck before it answers. Agree the plan, then say
                <span className="mx-1 font-medium text-slate-700 dark:text-slate-200">do it</span>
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
                  className="rounded-[6px] border border-slate-200 px-2 py-1 text-start text-[11px] leading-tight text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:bg-slate-900 dark:hover:text-slate-100"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── conversation: transcript above, composer docked below ───────────────

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="agent-panel">
      {agentHeader}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {chatsSlider}
        {contextBar}
        {mediaOpen && (
          <div className="shrink-0 border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
            <AgentMediaTray files={sourceFiles} onChange={setSourceFiles} disabled={busy} />
          </div>
        )}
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
                        : 'max-w-[92%] whitespace-pre-wrap break-words rounded-[8px] bg-slate-100 px-2.5 py-1.5 text-[13px] leading-snug text-slate-800 dark:bg-slate-800 dark:text-slate-100'
                    }
                  >
                    {t.text}
                  </p>
                </div>
              )}

              {t.kind === 'agent' && (
                <div className="space-y-2">
                  <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-slate-700 dark:text-slate-300">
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
                      className="space-y-2 rounded-[8px] border border-slate-200 bg-slate-50 px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900/60"
                      role="region"
                      aria-label="Proposed change awaiting approval"
                    >
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400">
                        <Sparkles size={12} strokeWidth={1.75} aria-hidden="true" />
                        Proposed plan{t.proposal.destructive ? ' · destructive' : ''}
                      </p>
                      {t.proposal.steps.length > 0 && (
                        <ol className="space-y-1 text-[12px] leading-snug text-slate-700 dark:text-slate-300">
                          {t.proposal.steps.map((s, i) => (
                            <li key={i} className="flex gap-1.5">
                              <span className="mt-px shrink-0 font-mono text-[10px] text-slate-400">{i + 1}</span>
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
                        <span className="text-[10px] text-slate-400">or type “do it”</span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {t.kind === 'run' && (
                <div className="space-y-2">
                  <RunStrip phase={t.phase} detail={t.detail} />
                  {livePreview && livePreview.doc.slides[0] && (
                    <div
                      className="overflow-hidden rounded-[8px] border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-900/60"
                      data-testid="agent-live-preview"
                    >
                      <p className="mb-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {livePreview.isDraft
                          ? `Slide 1 live preview · building ${livePreview.totalSlides} slides`
                          : `${livePreview.completedSlides} of ${livePreview.totalSlides} slides ready`}
                      </p>
                      <DeckSlidePreview slide={livePreview.doc.slides[0]} theme={livePreview.doc.theme} />
                    </div>
                  )}
                </div>
              )}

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
                    disabled={busy}
                    onClick={() => {
                      if (t.mode === 'execute') {
                        void execute(t.retryText, t.retryText);
                      } else {
                        submit(t.retryText);
                      }
                    }}
                  />
                </div>
              )}
            </li>
          ))}
        </ol>

        {(verifying || verification) && (
          <div
            className="mt-2.5 rounded-[8px] border border-slate-200 bg-slate-50 px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900/60"
            data-testid="rendered-verification"
            role="status"
          >
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400">
              {verifying
                ? <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                : <Check size={12} strokeWidth={2.2} aria-hidden="true" />}
              Rendered verification
            </p>

            {verifying && !verification && (
              <p className="mt-1 text-[12px] leading-snug text-slate-600 dark:text-slate-300">
                Measuring the slides this browser actually renders…
              </p>
            )}

            {verification && !verification.report && (
              <p className="mt-1 text-[12px] leading-snug text-slate-600 dark:text-slate-300">
                Not assessed: {verification.persistError ?? 'no slide could be measured in this browser'}.
              </p>
            )}

            {verification?.report && (
              <>
                <p className="mt-1 text-[12px] font-medium leading-snug text-slate-700 dark:text-slate-200">
                  {verificationHeadline(verification.report)}
                </p>
                {verificationCapture && (
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                    {verificationCapture.slidesCaptured}/{verificationCapture.slidesTotal} slide images captured in this browser at {verificationCapture.width}×{verificationCapture.height}
                    {verificationCapture.approximate.length > 0
                      ? ` · ${verificationCapture.approximate.length} approximate`
                      : ''}
                  </p>
                )}
                {verificationVisual && (
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                    Aesthetic score: not produced — {verificationVisual.critic.reason}.
                  </p>
                )}
                <ul className="mt-1.5 space-y-0.5">
                  {verificationViews.slice(0, 20).map((view) => {
                    const name = doc.slides.find((s) => s.id === view.slideId)?.name ?? view.slideId;
                    return (
                      <li key={view.slideId} className="flex items-start gap-1.5 text-[11px] leading-snug" data-state={view.state}>
                        <span className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${verificationDot(view.state)}`} aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate text-slate-600 dark:text-slate-300">
                          <span className="font-medium text-slate-700 dark:text-slate-200">{name}</span>
                          {' · '}
                          {VERIFICATION_STATE_LABEL[view.state]}
                          {view.detail && view.state === 'flagged' ? ` — ${view.detail}` : ''}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                {verificationViews.length > 20 && (
                  <p className="mt-1 text-[10px] text-slate-400">+{verificationViews.length - 20} more slides</p>
                )}
                <p className="mt-1 text-[10px] leading-snug text-slate-400" data-testid="rendered-verification-persistence">
                  {verification.persisted && verification.version !== null
                    ? `Saved with checkpoint v${verification.version}.`
                    : verification.persistError
                      ? `Not saved: ${verification.persistError}.`
                      : 'Not saved — the inspection is incomplete.'}
                </p>
              </>
            )}
          </div>
        )}
      </div>
      {composer}
      </div>
    </div>
  );
}

function RunStrip({ phase, detail }: { phase: RunPhase; detail?: string }) {
  const index = PHASES.indexOf(phase);
  return (
    <div
      className="rounded-[8px] border border-slate-200 px-2.5 py-2 dark:border-slate-800"
      data-testid="agent-run"
      data-phase={phase}
      aria-live="polite"
    >
      <p className="flex items-center gap-1.5 text-[12px] font-medium text-slate-700 dark:text-slate-300">
        <Loader2 size={12} strokeWidth={2} className="shrink-0 animate-spin text-slate-400" aria-hidden="true" />
        {PHASE_COPY[phase]}
        {detail ? <span className="truncate font-normal text-slate-400">· {detail}</span> : null}
      </p>
      <ol className="mt-1.5 flex items-center gap-1" aria-hidden="true">
        {PHASES.map((p, i) => (
          <li
            key={p}
            className={
              i < index
                ? 'h-0.5 flex-1 rounded-full bg-slate-400 dark:bg-slate-600'
                : i === index
                  ? 'h-0.5 flex-1 rounded-full bg-slate-900 dark:bg-slate-100'
                  : 'h-0.5 flex-1 rounded-full bg-slate-200 dark:bg-slate-800'
            }
          />
        ))}
      </ol>
    </div>
  );
}
