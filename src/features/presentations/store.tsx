// ─── R1 Presentation Studio: normalized editor store (M1) ────────────────────
// One document model, one history, one selection. The AI agent, the canvas, the
// filmstrip and the properties panel all read from here — there is no second
// slide model anywhere in the editor.

'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from 'react';
import type { Command } from '@/lib/presentations/commands';
import { canRedo, canUndo, createHistory, pushHistory, redo, undo } from '@/lib/presentations/commands';
import type { HistoryState } from '@/lib/presentations/commands';
import { applyCommand } from '@/lib/presentations/ops';
import { validatePresentation } from '@/lib/presentations/validator';
import { validatedDoc } from '@/lib/presentations/commands';
import type { Presentation } from '@/lib/presentations/schema';

export interface EditorSelection {
  slideId: string | null;
  elementIds: string[];
}

interface EditorState {
  history: HistoryState;
  selection: EditorSelection;
  clipboard: { slideId: string; elements: unknown[] } | null;
  guidesVisible: boolean;
  /** Slide the agent just changed — the filmstrip marks it, transiently. */
  flashSlideId: string | null;
  /** M11: armed Animation Painter — holds the source animation until applied or disarmed. */
  animationPainter: { sourceId: string; animation: unknown } | null;
}

/**
 * Keep the selection pointing at a slide that still exists. Deleting the
 * selected slide (filmstrip, keyboard, agent, redo of a delete) used to leave
 * `selection.slideId` dangling: the canvas fell back to the first slide while
 * the dock reported "No slide selected". The repair picks the slide that took
 * the removed one's place (same index, clamped), so neighbours, undo and
 * redo all keep a live selection. Element ids are cleared — they belonged to
 * the departed slide.
 */
function repairSelection(next: Presentation, prev: Presentation, selection: EditorSelection): EditorSelection {
  if (selection.slideId && next.slides.some((s) => s.id === selection.slideId)) return selection;
  const oldIndex = Math.max(0, prev.slides.findIndex((s) => s.id === selection.slideId));
  const fallback = next.slides[Math.min(oldIndex, next.slides.length - 1)]?.id ?? null;
  return { slideId: fallback, elementIds: [] };
}

/**
 * A slide the command just created becomes the selection.
 *
 * Without this the filmstrip kept pointing at the slide the user had selected,
 * so every "Add slide" inserted immediately after that same slide: the new
 * slides stacked in reverse order, the canvas never showed the slide that had
 * just been added, and the next insert landed somewhere the user did not ask
 * for. That reads as "adding a slide does nothing / does not work reliably".
 */
function selectionAfterCommand(
  next: Presentation,
  prev: Presentation,
  cmd: Command,
  selection: EditorSelection,
): EditorSelection {
  if (cmd.type !== 'create_slide') return repairSelection(next, prev, selection);
  const before = new Set(prev.slides.map((s) => s.id));
  const created = next.slides.find((s) => !before.has(s.id));
  return created ? { slideId: created.id, elementIds: [] } : repairSelection(next, prev, selection);
}

type Action =
  | { type: 'dispatch'; cmd: Command }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'select'; selection: EditorSelection }
  | { type: 'set_clipboard'; clipboard: EditorState['clipboard'] }
  | { type: 'load'; doc: Presentation }
  | { type: 'commit_external'; doc: Presentation; label: string }
  | { type: 'flash_slide'; slideId: string | null }
  | { type: 'set_guides'; visible: boolean }
  | { type: 'arm_animation_painter'; sourceId: string; animation: unknown }
  | { type: 'disarm_animation_painter' };

function reducer(state: EditorState, action: Action): EditorState {
  switch (action.type) {
    case 'dispatch': {
      let next: Presentation;
      try {
        next = applyCommand(state.history.present, action.cmd);
      } catch (e) {
        console.warn('[presentations] command rejected', action.cmd.type, e instanceof Error ? e.message : e);
        return state;
      }
      const check = validatePresentation(next);
      if (!check.valid) {
        console.warn('[presentations] command produced invalid state', check.issues[0]);
        return state;
      }
      return { ...state, history: pushHistory(state.history, next, action.cmd.label || action.cmd.type), selection: selectionAfterCommand(next, state.history.present, action.cmd, state.selection) };
    }
    case 'undo': {
      const history = undo(state.history);
      if (history === state.history) return state;
      return { ...state, history, selection: repairSelection(history.present, state.history.present, state.selection) };
    }
    case 'redo': {
      const history = redo(state.history);
      if (history === state.history) return state;
      return { ...state, history, selection: repairSelection(history.present, state.history.present, state.selection) };
    }
    case 'select':
      return { ...state, selection: action.selection };
    case 'set_clipboard':
      return { ...state, clipboard: action.clipboard };
    case 'load':
      return { ...state, history: createHistory(action.doc), selection: { slideId: action.doc.slides[0]?.id ?? null, elementIds: [] }, clipboard: null, animationPainter: null };
    case 'commit_external': {
      // Server-committed results (AI agent): exactly ONE undo entry, and the
      // document is re-validated before it touches history.
      let next: Presentation;
      try {
        next = validatedDoc(action.doc);
      } catch (e) {
        console.warn('[presentations] external commit rejected', e instanceof Error ? e.message : e);
        return state;
      }
      const check = validatePresentation(next);
      if (!check.valid) {
        console.warn('[presentations] external commit invalid', check.issues[0]);
        return state;
      }
      return { ...state, history: pushHistory(state.history, next, action.label), selection: repairSelection(next, state.history.present, state.selection), animationPainter: null };
    }
    case 'flash_slide':
      return state.flashSlideId === action.slideId ? state : { ...state, flashSlideId: action.slideId };
    case 'set_guides':
      return state.guidesVisible === action.visible ? state : { ...state, guidesVisible: action.visible };
    case 'arm_animation_painter':
      return { ...state, animationPainter: { sourceId: action.sourceId, animation: action.animation } };
    case 'disarm_animation_painter':
      return state.animationPainter ? { ...state, animationPainter: null } : state;
    default:
      return state;
  }
}

interface StoreApi {
  doc: Presentation;
  selection: EditorSelection;
  clipboard: EditorState['clipboard'];
  /** True for link-shared view/comment roles (and the public page): every
   *  mutation entry point becomes a no-op while selection/navigation keep
   *  working. Server routes enforce the same roles independently. */
  readOnly: boolean;
  dispatch: (cmd: Command) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  select: (s: EditorSelection) => void;
  setClipboard: (c: EditorState['clipboard']) => void;
  load: (doc: Presentation) => void;
  commitExternal: (doc: Presentation, label: string) => void;
  guidesVisible: boolean;
  setGuidesVisible: (v: boolean) => void;
  flashSlideId: string | null;
  /** Mark a slide as freshly changed (agent work). Clears itself. */
  flashSlide: (slideId: string | null) => void;
  /** M11: the armed Animation Painter, if any — canvas clicks apply it. */
  animationPainter: EditorState['animationPainter'];
  armAnimationPainter: (sourceId: string, animation: unknown) => void;
  disarmAnimationPainter: () => void;
}

const Ctx = createContext<StoreApi | null>(null);

const FLASH_MS = 2600;

export function PresentationStoreProvider({ initial, children, readOnly = false }: { initial: Presentation; children: React.ReactNode; readOnly?: boolean }) {
  const [state, send] = useReducer(reducer, undefined, () => ({
    history: createHistory(initial),
    selection: { slideId: initial.slides[0]?.id ?? null, elementIds: [] },
    clipboard: null,
    guidesVisible: true,
    flashSlideId: null as string | null,
    animationPainter: null,
  }));
  const dispatch = useCallback((cmd: Command) => {
    if (readOnly) return;
    send({ type: 'dispatch', cmd });
  }, [readOnly]);
  const doUndo = useCallback(() => {
    if (readOnly) return;
    send({ type: 'undo' });
  }, [readOnly]);
  const doRedo = useCallback(() => {
    if (readOnly) return;
    send({ type: 'redo' });
  }, [readOnly]);
  const select = useCallback((selection: EditorSelection) => send({ type: 'select', selection }), []);
  const setClipboard = useCallback((clipboard: EditorState['clipboard']) => send({ type: 'set_clipboard', clipboard }), []);
  const load = useCallback((doc: Presentation) => send({ type: 'load', doc }), []);
  const setGuidesVisible = useCallback((visible: boolean) => send({ type: 'set_guides', visible }), []);
  const flashSlide = useCallback((slideId: string | null) => send({ type: 'flash_slide', slideId }), []);
  const armAnimationPainter = useCallback((sourceId: string, animation: unknown) => send({ type: 'arm_animation_painter', sourceId, animation }), []);
  const disarmAnimationPainter = useCallback(() => send({ type: 'disarm_animation_painter' }), []);

  // The flash is a visual acknowledgement, not state: it expires on its own so
  // a stale highlight can never be left behind in the filmstrip.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!state.flashSlideId) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => send({ type: 'flash_slide', slideId: null }), FLASH_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [state.flashSlideId]);

  const commitExternal = useCallback((doc: Presentation, label: string) => {
    if (readOnly) return;
    send({ type: 'commit_external', doc, label });
  }, [readOnly]);

  const api = useMemo<StoreApi>(
    () => ({
      doc: state.history.present,
      selection: state.selection,
      clipboard: state.clipboard,
      readOnly,
      dispatch, undo: doUndo, redo: doRedo,
      canUndo: canUndo(state.history), canRedo: canRedo(state.history),
      select, setClipboard, load, commitExternal,
      guidesVisible: state.guidesVisible,
      setGuidesVisible,
      flashSlideId: state.flashSlideId,
      flashSlide,
      animationPainter: state.animationPainter,
      armAnimationPainter,
      disarmAnimationPainter,
    }),
    [state, readOnly, dispatch, doUndo, doRedo, select, setClipboard, load, commitExternal, setGuidesVisible, flashSlide, armAnimationPainter, disarmAnimationPainter],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function usePresentationStore(): StoreApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePresentationStore must be used inside PresentationStoreProvider');
  return v;
}
