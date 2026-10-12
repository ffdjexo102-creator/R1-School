// ─── R1 Presentation Studio: Coding Mode shortcuts ────────────────────────────
// Scoped to Coding Mode only. The Studio's own registry (shortcuts.ts) keeps
// running for slide-mode keys, and these never shadow it:
//
//   • They are registered by the IDE workspace, which only mounts in Coding Mode.
//   • They are ignored while a modal overlay (palette, history) is open.
//   • Every binding below was checked against SHORTCUTS for a collision. The
//     one near-miss is Ctrl+B, which is unbound in slide mode, so Explorer
//     toggles freely.
//
// `Studio.tsx` skips its whole handler when the target is a text field, so a
// key pressed inside the code editor cannot reach the slide-mode registry at
// all. That is why the editor's own Ctrl+A / Ctrl+C / Ctrl+Z / Ctrl+F work:
// CodeMirror owns them and the Studio never sees them.

export type CodingCommand =
  | 'quick-open'
  | 'palette'
  | 'toggle-explorer'
  | 'toggle-panel'
  | 'toggle-preview'
  | 'run-apply'
  | 'find'
  | 'replace'
  | 'format'
  | 'next-slide'
  | 'prev-slide'
  | 'next-file'
  | 'prev-file';

export interface CodingShortcut {
  id: CodingCommand;
  label: string;
  keys: string;
  match: (e: KeyboardEvent) => boolean;
}

function mod(e: KeyboardEvent): boolean {
  return e.ctrlKey || e.metaKey;
}

function key(e: KeyboardEvent, k: string, extra?: { shift?: boolean; alt?: boolean }): boolean {
  if (e.key.toLowerCase() !== k) return false;
  if (!mod(e)) return false;
  if (e.altKey !== Boolean(extra?.alt)) return false;
  if (e.shiftKey !== Boolean(extra?.shift)) return false;
  return true;
}

export const CODING_SHORTCUTS: CodingShortcut[] = [
  { id: 'palette', label: 'Command palette', keys: 'Ctrl+Shift+P', match: (e) => key(e, 'p', { shift: true }) },
  // Ctrl+Shift+P is the palette, so quick open requires a bare Ctrl+P.
  { id: 'quick-open', label: 'Quick open slide or file', keys: 'Ctrl+P', match: (e) => key(e, 'p') },
  { id: 'toggle-explorer', label: 'Toggle explorer', keys: 'Ctrl+B', match: (e) => key(e, 'b') },
  { id: 'toggle-panel', label: 'Toggle bottom panel', keys: 'Ctrl+J', match: (e) => key(e, 'j') },
  { id: 'toggle-preview', label: 'Toggle live preview', keys: 'Ctrl+Alt+P', match: (e) => key(e, 'p', { alt: true }) },
  {
    id: 'run-apply',
    label: 'Run preview / apply source',
    keys: 'Ctrl+Enter',
    match: (e) => e.key === 'Enter' && mod(e) && !e.shiftKey && !e.altKey,
  },
  { id: 'find', label: 'Find in file', keys: 'Ctrl+F', match: (e) => key(e, 'f') },
  { id: 'replace', label: 'Replace in file', keys: 'Ctrl+H', match: (e) => key(e, 'h') },
  { id: 'format', label: 'Format source', keys: 'Ctrl+Shift+I', match: (e) => key(e, 'i', { shift: true }) },
  {
    id: 'next-slide',
    label: 'Next slide',
    keys: 'Ctrl+Alt+Down',
    match: (e) => e.key === 'ArrowDown' && mod(e) && e.altKey,
  },
  {
    id: 'prev-slide',
    label: 'Previous slide',
    keys: 'Ctrl+Alt+Up',
    match: (e) => e.key === 'ArrowUp' && mod(e) && e.altKey,
  },
  {
    id: 'next-file',
    label: 'Next source file',
    keys: 'Ctrl+Alt+Right',
    match: (e) => e.key === 'ArrowRight' && mod(e) && e.altKey,
  },
  {
    id: 'prev-file',
    label: 'Previous source file',
    keys: 'Ctrl+Alt+Left',
    match: (e) => e.key === 'ArrowLeft' && mod(e) && e.altKey,
  },
];

/** Bindings CodeMirror already owns. Listed so the UI can say so truthfully
 *  instead of advertising a shortcut the editor would intercept anyway. */
export const EDITOR_OWNED_KEYS = ['Ctrl+A', 'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+Z', 'Ctrl+Shift+Z'];

/**
 * True when a window-level Coding Mode shortcut may handle this key event.
 *
 * The workspace listens in the capture phase, so without a target check it
 * would hijack keys typed anywhere in the Studio — the agent composer, the
 * search box, the command palette. Those targets keep their keys; only the
 * CodeMirror editor (content and its own find panel, both inside `.cm-editor`)
 * and non-editable chrome hand keys to the workspace.
 */
export function shouldHandleCodingKey(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (!t || typeof t.closest !== 'function') return true;
  if (t.closest('.cm-editor')) return true;
  if (t.isContentEditable) return false;
  const tag = t.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return false;
  return true;
}
