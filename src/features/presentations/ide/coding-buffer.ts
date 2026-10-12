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

const EMPTY: SlideDraft = { html: '', css: '', js: '', baseVersion: 1 };

function storedDraft(
  source: { html: string; css: string; js: string; sourceVersion?: number } | undefined,
): SlideDraft {
  return {
    html: source?.html ?? '',
    css: source?.css ?? '',
    js: source?.js ?? '',
    baseVersion: source?.sourceVersion ?? 1,
  };
}

function sameSource(a: SlideDraft, b: SlideDraft): boolean {
  return a.html === b.html && a.css === b.css && a.js === b.js;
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
  const [drafts, setDrafts] = useState<Record<string, SlideDraft>>({});
  const [lastOutcome, setLastOutcome] = useState<ApplyOutcome | null>(null);

  const activeSlide = useMemo(
    () => doc.slides.find((s) => s.id === activeSlideId) ?? null,
    [doc.slides, activeSlideId],
  );
  const stored = activeSlide?.source;

  // A draft is seeded from the store the first time a slide is opened, and
  // re-seeded whenever it is clean. Never while the user has unsaved text.
  useEffect(() => {
    if (!activeSlide) return;
    setDrafts((prev) => {
      const current = prev[activeSlide.id];
      const live = storedDraft(stored);
      if (current && !sameSource(current, live)) return prev;
      if (current) {
        if (current.baseVersion === live.baseVersion) return prev;
        return { ...prev, [activeSlide.id]: { ...current, baseVersion: live.baseVersion } };
      }
      return { ...prev, [activeSlide.id]: live };
    });
  }, [activeSlide, stored]);

  const activeDraft = activeSlideId ? drafts[activeSlideId] ?? null : null;

  const liveAnalysis = useMemo(() => {
    if (!activeSlide || !activeDraft) return null;
    return analyzeSlideSource(activeDraft, slideSourceScope(activeSlide.id));
  }, [activeDraft, activeSlide]);

  // Re-running the sanitizer on every keystroke is wasteful on a 100 KB scene,
  // so diagnostics trail the buffer slightly. 220ms is well below the 2s
  // autosave debounce, so the status bar is never stale for long.
  const [debouncedDiagnostics, setDebouncedDiagnostics] = useState<SourceDiagnostic[]>([]);
  useEffect(() => {
    const timer = setTimeout(
      () => setDebouncedDiagnostics(sortDiagnostics(liveAnalysis?.diagnostics ?? [])),
      DIAGNOSTIC_DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [liveAnalysis]);

  const counts = useMemo(() => countBySeverity(debouncedDiagnostics), [debouncedDiagnostics]);
  const diagnosticsByFile = useMemo(() => {
    const map: Record<SourceFile, SourceDiagnostic[]> = { html: [], css: [], js: [] };
    for (const d of debouncedDiagnostics) map[d.file].push(d);
    return map;
  }, [debouncedDiagnostics]);

  const text = useCallback(
    (file: SourceFile) => (activeDraft ? activeDraft[file] : ''),
    [activeDraft],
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
    [activeSlideId],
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
    const analysis =
      liveAnalysis ?? analyzeSlideSource(activeDraft, slideSourceScope(activeSlide.id));
    if (analysis.blocked || !analysis.sanitized) {
      setDebouncedDiagnostics(sortDiagnostics(analysis.diagnostics));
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
    // draft, or the tab would never stop reporting unsaved changes.
    setDrafts((prev) => ({ ...prev, [activeSlide.id]: { ...next, baseVersion: version } }));
    const outcome: ApplyOutcome = unchanged
      ? { kind: 'unchanged', version }
      : { kind: 'applied', version, notes: analysis.notes };
    setLastOutcome(outcome);
    return outcome;
  }, [activeDraft, activeSlide, dispatch, liveAnalysis, stored]);

  const reload = useCallback(() => {
    if (!activeSlide) return;
    setDrafts((prev) => ({ ...prev, [activeSlide.id]: storedDraft(activeSlide.source) }));
    setLastOutcome(null);
  }, [activeSlide]);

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
  }, [activeSlideId]);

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
    diagnostics: debouncedDiagnostics,
    diagnosticsFor,
    errorCount: counts.errors,
    warningCount: counts.warnings,
    blocked: debouncedDiagnostics.some((d) => d.blocking),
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
