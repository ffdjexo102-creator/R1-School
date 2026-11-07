// ─── R1 Presentation Studio: command system + history (M1) ───────────────────
// Every mutation is a serializable Command. Editor dispatch + inspector +
// (M3) AI all produce commands; history stores whole-document snapshots with
// labeled transactions so one AI op = one undo step.

import type { Presentation } from './schema';
import { parsePresentation } from './schema';

export type CommandType =
  | 'create_slide' | 'duplicate_slide' | 'delete_slide' | 'reorder_slide'
  | 'rename_slide' | 'set_slide_background' | 'set_slide_notes' | 'toggle_slide_hidden'
  | 'add_element' | 'remove_element' | 'duplicate_element'
  | 'move_element' | 'resize_element' | 'rotate_element'
  | 'update_text' | 'update_appearance' | 'update_constraints'
  | 'set_layer' | 'set_lock' | 'set_hidden'
  | 'group' | 'ungroup'
  | 'align' | 'distribute'
  | 'update_theme' | 'update_title'
  | 'fill_image_slot' | 'set_image_url'
  | 'apply_theme' | 'stack' | 'set_crop' | 'update_run' | 'update_data' | 'update_slot'
  | 'resize_group' | 'rotate_group'
  | 'set_slide_transition' | 'set_animation' | 'set_slide_build_mode' | 'apply_animation_painter'
  | 'set_custom_code'
  | 'set_slide_source' | 'set_deck_story'
  | 'add_comment' | 'remove_comment'
  | 'update_media' | 'apply_transaction';

export interface Command {
  type: CommandType;
  label: string;
  payload: Record<string, unknown>;
}

export interface HistoryState {
  past: { doc: Presentation; label: string }[];
  present: Presentation;
  future: { doc: Presentation; label: string }[];
}

const MAX_HISTORY = 100;

function clone(doc: Presentation): Presentation {
  return JSON.parse(JSON.stringify(doc)) as Presentation;
}

export function createHistory(initial: Presentation): HistoryState {
  return { past: [], present: clone(initial), future: [] };
}

/** Push a committed document; clears redo. AI txns call this once. */
export function pushHistory(
  history: HistoryState,
  next: Presentation,
  label: string,
): HistoryState {
  return {
    past: [...history.past.slice(-(MAX_HISTORY - 1)), { doc: clone(history.present), label }],
    present: clone(next),
    future: [],
  };
}

export function undo(history: HistoryState): HistoryState {
  if (history.past.length === 0) return history;
  const prev = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: prev.doc,
    future: [{ doc: clone(history.present), label: prev.label }, ...history.future],
  };
}

export function redo(history: HistoryState): HistoryState {
  if (history.future.length === 0) return history;
  const [next, ...rest] = history.future;
  return {
    past: [...history.past, { doc: clone(history.present), label: next.label }],
    present: next.doc,
    future: rest,
  };
}

export function canUndo(h: HistoryState): boolean { return h.past.length > 0; }
export function canRedo(h: HistoryState): boolean { return h.future.length > 0; }
export function lastLabel(h: HistoryState): string | null {
  return h.past.length ? h.past[h.past.length - 1].label : null;
}

/** Validate a candidate document before it enters history (never trust input). */
export function validatedDoc(raw: unknown): Presentation {
  return parsePresentation(raw);
}
