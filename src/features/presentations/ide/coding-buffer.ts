// ─── R1 Presentation Studio: Coding Mode source buffer ────────────────────────
// The single place where Coding Mode reads and writes `slide.source`.
//
// Three rules hold this together:
//   1. `slide.source` is the only store. The HTML/CSS/JS tabs are a view over
//      three fields of one object, not three files.
//   2. Nothing reaches the store except through `set_slide_source`, so
//      sanitization, slide-scoped CSS, the behaviour policy, versioning and
//      the undo history all still apply — the IDE adds no second write path.
//   3. A draft is adopted from the store only while it is clean, so a commit by
//      the agent, an undo, or another tab can never be silently discarded.
//
// This also fixes three defects the previous three-textarea editor had:
//   • `baseVersion` was captured once at mount, so a second Apply in the same
//     session always reported a false conflict.
//   • Undo rewound the document but left the editor showing the old text.
//   • Applying scoped CSS left the editor permanently "dirty", because the
//     draft kept the unscoped text while the store held the canonical scoped
//     text. The canonical value is now written back into the buffer.

'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePresentationStore } from '../store';
import { useCodingDraftsStore } from './coding-drafts';
import { buildCustomCodeSandbox, slideSourceScope } from '@/lib/presentations/custom-code';
import {
  analyzeSlideSource,
  countBySeverity,
  sortDiagnostics,
  type SourceDiagnostic,
  type SourceFile,
} from '@/lib/presentations/diagnostics';

export const SOURCE_FILE_ORDER: SourceFile[] = ['html', 'css', 'js'];

export interface SlideDraft {
  html: string;
  css: string;
  js: string;
  /** The `sourceVersion` this draft was based on. */
  baseVersion: number;
  /**
   * Snapshot of the canonical text the draft was based on. A draft that still
   * matches its base has no unsaved edits, so a canonical change from elsewhere
   * (agent commit, undo, another tab) can be adopted without losing anything.
   * A draft that differs from its base holds user edits that must be preserved.
   */
  base: { html: string; css: string; js: string };
}

export type ApplyOutcome =
  | { kind: 'applied'; version: number; notes: string[] }
  | { kind: 'unchanged'; version: number }
  | { kind: 'blocked' }
  | { kind: 'conflict'; expected: number; live: number };

export interface CodingSource {
  /** Draft text for one virtual file of the active slide. */
  text: (file: SourceFile) => string;
  edit: (file: SourceFile, value: string) => void;
  /** Unsaved text for any slide with an open buffer, or null when unopened. */
  draftFor: (slideId: string) => { html: string; css: string; js: string } | null;
  /** Diagnostics for the active draft, sorted Problems order. */
  diagnostics: SourceDiagnostic[];
  diagnosticsFor: (file: SourceFile) => SourceDiagnostic[];
  errorCount: number;
  warningCount: number;
  blocked: boolean;
  /** Set when the store moved under us; the UI must not overwrite it silently. */
  conflict: { expected: number; live: number } | null;
  dirty: boolean;
  isDirty: (slideId: string) => boolean;
  apply: () => ApplyOutcome;
  reload: () => void;
  format: () => void;
  lastOutcome: ApplyOutcome | null;
  clearOutcome: () => void;
  buildRunDocument: (slideId: string) => string | null;
}

const EMPTY: SlideDraft = { html: '', css: '', js: '', baseVersion: 1, base: { html: '', css: '', js: '' } };

function storedDraft(
  source: { html: string; css: string; js: string; sourceVersion?: number } | undefined,
): SlideDraft {
  const text = {
    html: source?.html ?? '',
    css: source?.css ?? '',
    js: source?.js ?? '',
  };
  return {
    ...text,
    baseVersion: source?.sourceVersion ?? 1,
    base: { ...text },
  };
}

function sameSource(
  a: { html: string; css: string; js: string },
  b: { html: string; css: string; js: string },
): boolean {
  return a.html === b.html && a.css === b.css && a.js === b.js;
}

/** True once the user has typed anything the canonical base does not contain. */
function isTouched(draft: SlideDraft): boolean {
  return !sameSource(draft, draft.base);
}

/**
 * Minimal safe formatter, unchanged in behaviour from the previous editor:
 * trims line ends, collapses blank runs, ends with exactly one newline. It
 * never re-indents, because guessing indentation could rewrite an author's
 * deliberate layout.
 */
export function formatSource(value: string): string {
  const out = String(value ?? '')
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t\n]+$/g, '');
  return out.length > 0 ? `${out}\n` : '';
}

/** How long to wait after the last keystroke before re-running the sanitizer. */
const DIAGNOSTIC_DEBOUNCE_MS = 220;

export function useCodingSource(activeSlideId: string | null): CodingSource {
  const { doc, dispatch } = usePresentationStore();
  // Buffers live in the provider above the slide/code mode switch, so an
  // unsaved draft survives unmounting the workspace. Without a provider
  // (unit tests) the hook keeps its own map — same semantics, local lifetime.
  const shared = useCodingDraftsStore();
  const [localDrafts, setLocalDrafts] = useState<Record<string, SlideDraft>>({});
  const drafts = shared?.drafts ?? localDrafts;
  const setDrafts = shared?.setDrafts ?? setLocalDrafts;
  const [lastOutcome, setLastOutcome] = useState<ApplyOutcome | null>(null);

  const activeSlide = useMemo(
    () => doc.slides.find((s) => s.id === activeSlideId) ?? null,
    [doc.slides, activeSlideId],
  );
  const stored = activeSlide?.source;

  // A draft is seeded from the store the first time a slide is opened. An
  // untouched draft (no unsaved edits) adopts a canonical change from
  // elsewhere — agent commit, undo, another tab — because there is nothing to
  // lose. A touched draft is never overwritten: the conflict banner owns it.
  useEffect(() => {
    const liveIds = new Set(doc.slides.map((s) => s.id));
    setDrafts((prev) => {
      // Drop buffers for slides that no longer exist (deleted slides): the
      // map outlives the workspace now, so it must not accumulate corpses.
      // This runs even when the active slide itself is gone — the workspace
      // re-points at the repaired selection right after, and the corpse must
      // already be gone by then.
      let base = prev;
      for (const id of Object.keys(prev)) {
        if (!liveIds.has(id)) {
          if (base === prev) base = { ...prev };
          delete base[id];
        }
      }
      if (!activeSlide) return base;
      const current = base[activeSlide.id];
      const live = storedDraft(stored);
      if (!current) return base === prev ? { ...prev, [activeSlide.id]: live } : { ...base, [activeSlide.id]: live };
      if (!isTouched(current)) {
        // Optimistic apply bumped us ahead of a store that rejected the write
        // (validation gate). Falling back to the older live value would discard
        // the author's text, so hold the draft until the store catches up.
        if (live.baseVersion < current.baseVersion) return base;
        if (sameSource(current, live) && current.baseVersion === live.baseVersion) return base;
        return { ...base, [activeSlide.id]: live };
      }
      // Touched, but the text now matches live (typed exactly what landed, or
      // undo restored it): re-base so no false conflict lingers.
      if (sameSource(current, live)) {
        return { ...base, [activeSlide.id]: { ...current, baseVersion: live.baseVersion, base: { html: live.html, css: live.css, js: live.js } } };
      }
      return base;
    });
    // doc.slides is a dependency, not just the active slide: deleting any
    // slide must prune its buffer even when the active slide is untouched.
  }, [activeSlide, stored, doc.slides, setDrafts]);

  const activeDraft = activeSlideId ? drafts[activeSlideId] ?? null : null;

  // The sanitizer is the expensive step on a large scene, so it runs against a
  // debounced copy of the draft — never on every keystroke. The editor text
  // stays immediate; only the Problems list trails the buffer by 220ms, well
  // below the 2s autosave debounce. Apply and Run always analyze the live
  // draft fresh, so a fast valid-then-apply sequence is never judged stale.
  const [debouncedDraft, setDebouncedDraft] = useState<SlideDraft | null>(null);
  useEffect(() => {
    const snapshot = activeDraft
      ? { html: activeDraft.html, css: activeDraft.css, js: activeDraft.js }
      : null;
    const timer = setTimeout(() => {
      setDebouncedDraft((prev) => {
        if (snapshot === null) return activeDraft;
        if (
          prev &&
          prev.html === snapshot.html &&
          prev.css === snapshot.css &&
          prev.js === snapshot.js &&
          prev.baseVersion === activeDraft?.baseVersion
        ) {
          return prev;
        }
        return activeDraft;
      });
    }, DIAGNOSTIC_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [activeDraft]);

  const liveAnalysis = useMemo(() => {
    const draft = debouncedDraft ?? null;
    if (!activeSlide || !draft) return null;
    return analyzeSlideSource(draft, slideSourceScope(activeSlide.id));
  }, [debouncedDraft, activeSlide]);

  const diagnostics = useMemo(
    () => sortDiagnostics(liveAnalysis?.diagnostics ?? []),
    [liveAnalysis],
  );

  const counts = useMemo(() => countBySeverity(diagnostics), [diagnostics]);
  const diagnosticsByFile = useMemo(() => {
    const map: Record<SourceFile, SourceDiagnostic[]> = { html: [], css: [], js: [] };
    for (const d of diagnostics) map[d.file].push(d);
    return map;
  }, [diagnostics]);

  const text = useCallback(
    (file: SourceFile) => (activeDraft ? activeDraft[file] : ''),
    [activeDraft],
  );

  const draftFor = useCallback(
    (slideId: string) => {
      const d = drafts[slideId];
      return d ? { html: d.html, css: d.css, js: d.js } : null;
    },
    [drafts],
  );

  const edit = useCallback(
    (file: SourceFile, value: string) => {
      if (!activeSlideId) return;
      setDrafts((prev) => {
        const current = prev[activeSlideId] ?? EMPTY;
        if (current[file] === value) return prev;
        return { ...prev, [activeSlideId]: { ...current, [file]: value } };
      });
      setLastOutcome(null);
    },
    [activeSlideId, setDrafts],
  );

  const isDirty = useCallback(
    (slideId: string) => {
      const draft = drafts[slideId];
      const live = storedDraft(doc.slides.find((s) => s.id === slideId)?.source);
      return draft ? !sameSource(draft, live) : false;
    },
    [doc.slides, drafts],
  );

  const dirty = useMemo(
    () => (activeSlide && activeDraft ? !sameSource(activeDraft, storedDraft(stored)) : false),
    [activeDraft, activeSlide, stored],
  );

  const conflict = useMemo(() => {
    if (!activeSlide || !activeDraft) return null;
    const live = storedDraft(stored);
    if (sameSource(activeDraft, live)) return null;
    return activeDraft.baseVersion === live.baseVersion
      ? null
      : { expected: activeDraft.baseVersion, live: live.baseVersion };
  }, [activeDraft, activeSlide, stored]);

  const apply = useCallback((): ApplyOutcome => {
    if (!activeSlide || !activeDraft) return { kind: 'unchanged', version: 0 };
    // Always analyze the live draft fresh: the debounced analysis above may
    // still reflect the text from before the last keystroke, and Apply must
    // judge what is on screen right now — never a stale snapshot.
    const analysis = analyzeSlideSource(activeDraft, slideSourceScope(activeSlide.id));
    if (analysis.blocked || !analysis.sanitized) {
      setDebouncedDraft({ ...activeDraft });
      const outcome: ApplyOutcome = { kind: 'blocked' };
      setLastOutcome(outcome);
      return outcome;
    }
    const liveVersion = stored?.sourceVersion ?? 1;
    if (liveVersion !== activeDraft.baseVersion) {
      const outcome: ApplyOutcome = {
        kind: 'conflict',
        expected: activeDraft.baseVersion,
        live: liveVersion,
      };
      setLastOutcome(outcome);
      return outcome;
    }
    const next = analysis.sanitized;
    const unchanged =
      stored?.html === next.html && stored?.css === next.css && stored?.js === next.js;
    dispatch({
      type: 'set_slide_source',
      label: 'Edit slide source',
      payload: {
        slideId: activeSlide.id,
        source: next,
        expectedSourceVersion: activeDraft.baseVersion,
      },
    });
    const version = unchanged ? liveVersion : liveVersion + 1;
    // Adopt the canonical value: the store holds the sanitized, CSS-scoped
    // text, so the buffer must show exactly that rather than the pre-sanitize
    // draft, or the tab would never stop reporting unsaved changes. The base
    // moves with it, so the fresh draft reads as untouched, not dirty.
    const canonical = { ...next, baseVersion: version, base: { html: next.html, css: next.css, js: next.js } };
    setDrafts((prev) => ({ ...prev, [activeSlide.id]: canonical }));
    setDebouncedDraft(canonical);
    const outcome: ApplyOutcome = unchanged
      ? { kind: 'unchanged', version }
      : { kind: 'applied', version, notes: analysis.notes };
    setLastOutcome(outcome);
    return outcome;
  }, [activeDraft, activeSlide, dispatch, stored, setDrafts]);

  const reload = useCallback(() => {
    if (!activeSlide) return;
    const live = storedDraft(activeSlide.source);
    setDrafts((prev) => ({ ...prev, [activeSlide.id]: live }));
    setDebouncedDraft(live);
    setLastOutcome(null);
  }, [activeSlide, setDrafts]);

  const format = useCallback(() => {
    if (!activeSlideId) return;
    setDrafts((prev) => {
      const current = prev[activeSlideId];
      if (!current) return prev;
      return {
        ...prev,
        [activeSlideId]: {
          ...current,
          html: formatSource(current.html),
          css: formatSource(current.css),
          js: formatSource(current.js),
        },
      };
    });
  }, [activeSlideId, setDrafts]);

  const buildRunDocument = useCallback(
    (slideId: string) => {
      const slide = doc.slides.find((s) => s.id === slideId);
      const draft = drafts[slideId];
      if (!slide) return null;
      const candidate =
        draft || slide.source
          ? analyzeSlideSource(draft ?? slide.source, slideSourceScope(slideId))
          : null;
      if (!candidate || candidate.blocked || !candidate.sanitized) return null;
      return buildCustomCodeSandbox({
        code: candidate.sanitized,
        scope: slideSourceScope(slideId),
        slideIndex: Math.max(0, doc.slides.findIndex((s) => s.id === slideId)),
        total: doc.slides.length,
        title: slide.name || '(untitled)',
      });
    },
    [doc.slides, drafts],
  );

  const diagnosticsFor = useCallback(
    (file: SourceFile) => diagnosticsByFile[file],
    [diagnosticsByFile],
  );

  return {
    text,
    edit,
    draftFor,
    diagnostics,
    diagnosticsFor,
    errorCount: counts.errors,
    warningCount: counts.warnings,
    blocked: diagnostics.some((d) => d.blocking),
    conflict,
    dirty,
    isDirty,
    apply,
    reload,
    format,
    lastOutcome,
    clearOutcome: () => setLastOutcome(null),
    buildRunDocument,
  };
}
