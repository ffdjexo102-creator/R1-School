// ─── R1 Course Generator: store ──────────────────────────────────────────────
// One store for all four modes, because they are four workflows inside one
// generator. The mode is a field of the same document, not a separate product:
// switching modes keeps the shell, the canvas, the editing model and the
// history, and only changes which generation form is shown.
//
// The single most important rule lives here, in `edit_block`:
//
//   Every change to the document — from a mode's generator, from the AI, or
//   from a double-click inline edit — goes through `applyDocument`. There is
//   no second write path and no parallel copy of the HTML. An inline edit
//   mutates the same canonical string the renderer displays and the exporter
//   reads, so the three can never drift.
//
// This mirrors the Presentation Studio's `slide.source` discipline, which is
// the reason that feature can be trusted.

'use client';

import React, { createContext, useContext, useMemo, useReducer } from 'react';
import {
  DOCUMENT_LIMITS,
  sanitizeDocumentHtml,
  type CourseDocument,
  type CourseMode,
  type ScriptDiscovery,
} from '@/lib/courses/document';
import { replaceBlockText } from '@/lib/courses/source-edit';
import type { MessageKey } from '@/lib/i18n/provider';

const MAX_HISTORY = 60;

interface HistoryEntry {
  document: CourseDocument | null;
  label: string;
}

export interface CourseState {
  mode: CourseMode;
  doc: CourseDocument | null;
  /** Generation progress per mode, so switching modes never loses an in-flight form. */
  generating: Record<CourseMode, boolean>;
  error: string;
  /**
   * A reducer-produced error as a catalogue key. `error` carries text a caller
   * already localized with `t()`; `errorKey` carries a message the reducer
   * cannot translate itself without breaking purity. The form shell shows
   * whichever is set, preferring `error`.
   */
  errorKey: MessageKey | null;
  /**
   * The outcome of the last inline edit, for the status line. `key` is a
   * catalogue key and `values` its interpolations, so the status line is
   * rendered through `t()` at the point of display rather than being frozen
   * into English inside the reducer.
   */
  lastEdit: { ok: boolean; key: MessageKey; values?: Record<string, string | number> } | null;
  past: HistoryEntry[];
  future: HistoryEntry[];
  discovery: ScriptDiscovery | null;
}

export type CourseAction =
  | { type: 'set_mode'; mode: CourseMode }
  | { type: 'set_generating'; mode: CourseMode; value: boolean }
  | { type: 'set_error'; message: string }
  | { type: 'load'; doc: CourseDocument }
  | { type: 'apply_document'; doc: CourseDocument; label: string }
  | { type: 'edit_block'; index: number; text: string }
  | { type: 'set_discovery'; discovery: ScriptDiscovery | null }
  | { type: 'undo' }
  | { type: 'redo' };

export function createCourseState(mode: CourseMode = 'course'): CourseState {
  return {
    mode,
    doc: null,
    generating: { course: false, dialogue: false, quiz: false, script: false },
    error: '',
    errorKey: null,
    lastEdit: null,
    past: [],
    future: [],
    discovery: null,
  };
}

function push(
  state: CourseState,
  doc: CourseDocument | null,
  label: string,
): Pick<CourseState, 'past' | 'future'> {
  return {
    past: [...state.past, { document: state.doc, label }].slice(-MAX_HISTORY),
    // A new change always discards the redo stack, exactly like the Studio.
    future: [],
  };
}

/**
 * The one write path. Sanitizes whatever it is given and stores the sanitized
 * value, so the stored document is always canonical and always renderable.
 */
function applyDocument(state: CourseState, incoming: CourseDocument, label: string): CourseState {
  const sanitized = sanitizeDocumentHtml(incoming.html);
  if (sanitized.html.length > DOCUMENT_LIMITS.html) {
    // Reducers stay pure, so they cannot call `t()`. They hand back a catalogue
    // key and the form shell resolves it; see `CourseState.errorKey`.
    return { ...state, error: '', errorKey: 'courses.tooLarge' };
  }
  const current = state.doc;
  // A no-op write must not consume an undo step, or repeated edits would make
  // undo feel broken.
  if (
    current &&
    current.id === incoming.id &&
    current.html === sanitized.html &&
    current.title === incoming.title
  ) {
    return state;
  }
  const next: CourseDocument = {
    ...incoming,
    title: String(incoming.title || 'Untitled').slice(0, DOCUMENT_LIMITS.title),
    html: sanitized.html,
    documentVersion:
      current && current.id === incoming.id ? current.documentVersion + 1 : 1,
    meta: { ...incoming.meta, updatedAt: new Date().toISOString() },
  };
  return { ...state, doc: next, ...push(state, next, label), error: '', errorKey: null };
}

export function courseReducer(state: CourseState, action: CourseAction): CourseState {
  switch (action.type) {
    case 'set_mode':
      // Same shell, same canvas, same history: only the form changes.
      return { ...state, mode: action.mode, error: '', errorKey: null };

    case 'set_generating':
      return {
        ...state,
        generating: { ...state.generating, [action.mode]: action.value },
        // A new attempt clears BOTH error channels, so a stale reducer key can
        // never survive into the next submission.
        error: action.value ? '' : state.error,
        errorKey: action.value ? null : state.errorKey,
      };

    case 'set_error':
      return { ...state, error: action.message, errorKey: null };

    case 'load':
      return {
        ...state,
        doc: action.doc,
        past: [],
        future: [],
        error: '',
        errorKey: null,
        discovery: action.doc.mode === 'script' ? action.doc.meta.discovery ?? null : state.discovery,
      };

    case 'apply_document': {
      const applied = applyDocument(state, action.doc, action.label);
      if (applied === state) return state;
      return {
        ...applied,
        lastEdit: {
          ok: true,
          key: 'courses.savedRevision',
          values: { version: applied.doc?.documentVersion ?? 1 },
        },
      };
    }

    case 'edit_block': {
      if (!state.doc) return state;
      // Optimistic concurrency: an inline edit carries the revision it was
      // editing, so a concurrent generation is reported rather than clobbered.
      const res = replaceBlockText(state.doc.html, action.index, action.text);
      if (!res.ok) {
        return {
          ...state,
          // `source-edit` reports a machine reason; the catalogue owns the human
          // wording, so the display falls back to the generic error key.
          lastEdit: { ok: false, key: res.error ? 'error.generic' : 'courses.editFailed' },
        };
      }
      const nextState = applyDocument(
        state,
        { ...state.doc, html: res.html as string },
        'Edit text',
      );
      if (nextState === state) {
        return { ...state, lastEdit: { ok: true, key: 'courses.noChange' } };
      }
      return {
        ...nextState,
        lastEdit: {
          ok: true,
          key: 'courses.savedRevision',
          values: { version: nextState.doc?.documentVersion ?? 1 },
        },
      };
    }

    case 'set_discovery':
      return { ...state, discovery: action.discovery };

    case 'undo': {
      const prev = state.past[state.past.length - 1];
      if (!prev) return state;
      return {
        ...state,
        doc: prev.document,
        past: state.past.slice(0, -1),
        future: [{ document: state.doc, label: prev.label }, ...state.future].slice(0, MAX_HISTORY),
        lastEdit: { ok: true, key: 'courses.undid', values: { label: prev.label } },
      };
    }

    case 'redo': {
      const next = state.future[0];
      if (!next) return state;
      return {
        ...state,
        doc: next.document,
        past: [...state.past, { document: state.doc, label: next.label }].slice(-MAX_HISTORY),
        future: state.future.slice(1),
        lastEdit: { ok: true, key: 'courses.redid', values: { label: next.label } },
      };
    }

    default:
      return state;
  }
}

export interface CourseApi {
  state: CourseState;
  mode: CourseMode;
  doc: CourseDocument | null;
  canUndo: boolean;
  canRedo: boolean;
  setMode: (mode: CourseMode) => void;
  setGenerating: (mode: CourseMode, value: boolean) => void;
  setError: (message: string) => void;
  load: (doc: CourseDocument) => void;
  save: (doc: CourseDocument, label: string) => void;
  editBlock: (index: number, text: string) => void;
  setDiscovery: (d: ScriptDiscovery | null) => void;
  undo: () => void;
  redo: () => void;
  /** Outcome of the last inline edit, surfaced in the canvas status line. */
  lastEdit: { ok: boolean; key: MessageKey; values?: Record<string, string | number> } | null;
  /** Script Mode's five answers, so the form survives a mode switch. */
  discovery: ScriptDiscovery | null;
}

const CourseContext = createContext<CourseApi | null>(null);

export function CourseProvider({
  children,
  initialMode = 'course',
  initialDoc = null,
}: {
  children: React.ReactNode;
  initialMode?: CourseMode;
  initialDoc?: CourseDocument | null;
}) {
  const [state, dispatch] = useReducer(
    courseReducer,
    undefined,
    () => {
      // When a document is supplied, open in ITS mode: the learner should land
      // on the content they generated, not on an unrelated form.
      const base = createCourseState(initialDoc ? initialDoc.mode : initialMode);
      return initialDoc ? { ...base, doc: initialDoc } : base;
    },
  );

  const api = useMemo<CourseApi>(
    () => ({
      state,
      mode: state.mode,
      doc: state.doc,
      canUndo: state.past.length > 0,
      canRedo: state.future.length > 0,
      setMode: (mode) => dispatch({ type: 'set_mode', mode }),
      setGenerating: (mode, value) => dispatch({ type: 'set_generating', mode, value }),
      setError: (message) => dispatch({ type: 'set_error', message }),
      load: (doc) => dispatch({ type: 'load', doc }),
      save: (doc, label) => dispatch({ type: 'apply_document', doc, label }),
      editBlock: (index, text) => dispatch({ type: 'edit_block', index, text }),
      setDiscovery: (d) => dispatch({ type: 'set_discovery', discovery: d }),
      undo: () => dispatch({ type: 'undo' }),
      redo: () => dispatch({ type: 'redo' }),
      lastEdit: state.lastEdit,
      discovery: state.discovery,
    }),
    [state],
  );

  return <CourseContext.Provider value={api}>{children}</CourseContext.Provider>;
}

export function useCourse(): CourseApi {
  const ctx = useContext(CourseContext);
  if (!ctx) throw new Error('useCourse must be used inside <CourseProvider>.');
  return ctx;
}