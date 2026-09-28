// ─── R1 Presentation Studio: shortcut registry (M1, extensible) ──────────────

export interface ShortcutDef {
  id: string;
  label: string;
  keys: string; // display, e.g. "Ctrl+D"
  match: (e: KeyboardEvent) => boolean;
}

const mod = (e: KeyboardEvent) => e.ctrlKey || e.metaKey;

function key(e: KeyboardEvent, k: string, opts: { mod?: boolean; shift?: boolean; alt?: boolean } = {}): boolean {
  return (
    e.key.toLowerCase() === k.toLowerCase() &&
    (opts.mod ? mod(e) : !mod(e)) &&
    (opts.shift ? e.shiftKey : !e.shiftKey) &&
    (opts.alt ? e.altKey : !e.altKey)
  );
}

export const SHORTCUTS: ShortcutDef[] = [
  { id: 'copy', label: 'Copy', keys: 'Ctrl+C', match: (e) => key(e, 'c', { mod: true }) },
  { id: 'paste', label: 'Paste', keys: 'Ctrl+V', match: (e) => key(e, 'v', { mod: true }) },
  { id: 'cut', label: 'Cut', keys: 'Ctrl+X', match: (e) => key(e, 'x', { mod: true }) },
  { id: 'undo', label: 'Undo', keys: 'Ctrl+Z', match: (e) => key(e, 'z', { mod: true }) },
  { id: 'redo', label: 'Redo', keys: 'Ctrl+Shift+Z', match: (e) => key(e, 'z', { mod: true, shift: true }) },
  { id: 'duplicate', label: 'Duplicate', keys: 'Ctrl+D', match: (e) => key(e, 'd', { mod: true }) },
  { id: 'select-all', label: 'Select all', keys: 'Ctrl+A', match: (e) => key(e, 'a', { mod: true }) },
  { id: 'group', label: 'Group', keys: 'Ctrl+G', match: (e) => key(e, 'g', { mod: true }) },
  { id: 'ungroup', label: 'Ungroup', keys: 'Ctrl+Shift+G', match: (e) => key(e, 'g', { mod: true, shift: true }) },
  { id: 'delete', label: 'Delete', keys: 'Del', match: (e) => e.key === 'Delete' || e.key === 'Backspace' },
  { id: 'lock', label: 'Lock / unlock', keys: 'Ctrl+L', match: (e) => key(e, 'l', { mod: true }) },
  { id: 'hide', label: 'Hide', keys: 'Ctrl+Shift+H', match: (e) => key(e, 'h', { mod: true, shift: true }) },
  { id: 'forward', label: 'Bring forward', keys: 'Ctrl+]', match: (e) => e.key === ']' && mod(e) && !e.shiftKey && !e.altKey },
  { id: 'backward', label: 'Send backward', keys: 'Ctrl+[', match: (e) => e.key === '[' && mod(e) && !e.shiftKey && !e.altKey },
  { id: 'escape', label: 'Clear selection', keys: 'Esc', match: (e) => e.key === 'Escape' },
  { id: 'nudge-up', label: 'Nudge up', keys: '↑', match: (e) => e.key === 'ArrowUp' && !mod(e) },
  { id: 'nudge-down', label: 'Nudge down', keys: '↓', match: (e) => e.key === 'ArrowDown' && !mod(e) },
  { id: 'nudge-left', label: 'Nudge left', keys: '←', match: (e) => e.key === 'ArrowLeft' && !mod(e) },
  { id: 'nudge-right', label: 'Nudge right', keys: '→', match: (e) => e.key === 'ArrowRight' && !mod(e) },
  { id: 'prev-slide', label: 'Previous slide', keys: 'PgUp', match: (e) => e.key === 'PageUp' && !mod(e) },
  { id: 'next-slide', label: 'Next slide', keys: 'PgDn', match: (e) => e.key === 'PageDown' && !mod(e) },
  { id: 'html-mode', label: 'Toggle HTML mode', keys: 'Ctrl+E', match: (e) => key(e, 'e', { mod: true }) },
];

/** True when the event target is an editable text field (skip canvas shortcuts). */
export function isTextEditingTarget(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  return t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT';
}
