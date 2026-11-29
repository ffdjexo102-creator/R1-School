/**
 * Pure document undo/redo history stack (matches web `commands.ts` semantics).
 */

import type { DeckDocument } from './deck-api';

export const MAX_HISTORY = 100;

export interface HistoryEntry {
  doc: DeckDocument;
  label: string;
}

export interface EditorHistoryState {
  past: HistoryEntry[];
  present: DeckDocument;
  future: HistoryEntry[];
}

function cloneDoc(doc: DeckDocument): DeckDocument {
  return JSON.parse(JSON.stringify(doc)) as DeckDocument;
}

export function createHistory(initial: DeckDocument): EditorHistoryState {
  return {
    past: [],
    present: cloneDoc(initial),
    future: [],
  };
}

export function pushHistory(
  history: EditorHistoryState,
  next: DeckDocument,
  label: string,
): EditorHistoryState {
  if (next === history.present) return history;
  try {
    if (JSON.stringify(next) === JSON.stringify(history.present)) {
      return history;
    }
  } catch {
    /* proceed with push if stringify fails */
  }
  return {
    past: [...history.past.slice(-(MAX_HISTORY - 1)), { doc: cloneDoc(history.present), label }],
    present: cloneDoc(next),
    future: [],
  };
}

export function undoHistory(history: EditorHistoryState): EditorHistoryState {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: cloneDoc(previous.doc),
    future: [{ doc: cloneDoc(history.present), label: previous.label }, ...history.future],
  };
}

export function redoHistory(history: EditorHistoryState): EditorHistoryState {
  if (history.future.length === 0) return history;
  const [next, ...rest] = history.future;
  return {
    past: [...history.past, { doc: cloneDoc(history.present), label: next.label }],
    present: cloneDoc(next.doc),
    future: rest,
  };
}

export function canUndoHistory(history: EditorHistoryState): boolean {
  return history.past.length > 0;
}

export function canRedoHistory(history: EditorHistoryState): boolean {
  return history.future.length > 0;
}

export function lastHistoryLabel(history: EditorHistoryState): string | null {
  return history.past.length > 0 ? history.past[history.past.length - 1].label : null;
}
