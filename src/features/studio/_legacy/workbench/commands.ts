'use client';

/**
 * R1 Studio — centralized command registry.
 *
 * Every user-triggerable action in the workbench is a Command here. Menus,
 * the Command Palette and keyboard shortcuts all resolve through this single
 * list, so new commands are registered in one place (no extension system —
 * commands are code, registered by the workbench itself).
 */

import type { PanelTab } from './store';

export interface Keybinding {
  /** e.g. 'mod+s', 'mod+shift+p', 'ctrl+`' — mod = Ctrl on Win/Linux, Cmd on macOS. */
  combo: string;
}

export interface CommandContext {
  runCommand: (id: string) => void;
  // Actions injected by the workbench to avoid a circular import with the store.
  actions: {
    newFile: () => void;
    newFolder: () => void;
    newProject: () => void;
    save: () => void;
    saveAll: () => void;
    closeEditor: () => void;
    closeProject: () => void;
    toggleSidebar: () => void;
    togglePanel: (tab?: PanelTab) => void;
    showPanel: (tab: PanelTab) => void;
    toggleStatusbar: () => void;
    openPalette: (mode: 'commands' | 'files') => void;
    goToLine: () => void;
    findInFile: () => void;
    selectAll: () => void;
    openWelcome: () => void;
    openAbout: () => void;
    openShortcuts: () => void;
    focusEditor: () => void;
    // Phase-2 filesystem actions.
    renameSelected: () => void;
    deleteSelected: () => void;
    duplicateSelected: () => void;
    copySelectedPath: () => void;
    openProjectSettings: () => void;
    // Phase-3 search actions.
    openSearch: () => void;
    openReplace: () => void;
    findNextInEditor: () => void;
    findPreviousInEditor: () => void;
  };
}

export interface StudioCommand {
  id: string;
  title: string;
  category: string;
  keybinding?: string;
  /** Rendered but not executable yet (future phase). Hidden from menus. */
  enabled?: boolean;
  run: (ctx: CommandContext) => void;
}

function cmd(
  id: string,
  title: string,
  category: string,
  run: StudioCommand['run'],
  keybinding?: string
): StudioCommand {
  return { id, title, category, run, keybinding };
}

/**
 * The Phase-1 command set. Every entry performs a real action.
 * Terminal/Run/Source-control commands are added in their own phases.
 */
export const STUDIO_COMMANDS: StudioCommand[] = [
  // ── File ───────────────────────────────────────────────────────────────────
  cmd('file.newFile', 'New File', 'File', (c) => c.actions.newFile()),
  cmd('file.newFolder', 'New Folder', 'File', (c) => c.actions.newFolder()),
  cmd('file.newProject', 'New Project…', 'File', (c) => c.actions.newProject()),
  cmd('file.save', 'Save', 'File', (c) => c.actions.save(), 'mod+s'),
  cmd('file.saveAll', 'Save All', 'File', (c) => c.actions.saveAll()),
  cmd('file.closeEditor', 'Close Editor', 'File', (c) => c.actions.closeEditor(), 'mod+w'),
  cmd('file.closeProject', 'Close Project', 'File', (c) => c.actions.closeProject()),

  // ── Filesystem selection ─────────────────────────────────────────────────
  // F2/Delete are handled by the Explorer tree directly (they must never fire
  // while typing in the editor); these commands expose the same operations to
  // menus and the palette without global keybindings.
  cmd('file.renameSelected', 'Rename…', 'File', (c) => c.actions.renameSelected()),
  cmd('file.deleteSelected', 'Delete…', 'File', (c) => c.actions.deleteSelected()),
  cmd('file.duplicateSelected', 'Duplicate', 'File', (c) => c.actions.duplicateSelected()),
  cmd('file.copyPath', 'Copy Path', 'File', (c) => c.actions.copySelectedPath()),
  cmd('file.projectSettings', 'Project Settings…', 'File', (c) => c.actions.openProjectSettings()),

  // ── Search (Phase 3) ──────────────────────────────────────────────────────
  cmd('search.findInFiles', 'Find in Files', 'Search', (c) => c.actions.openSearch(), 'mod+shift+f'),
  cmd('search.replaceInFiles', 'Replace in Files', 'Search', (c) => c.actions.openReplace(), 'mod+h'),
  // Find Next/Previous drive the editor's in-file find bar; they carry no
  // global keybinding so Enter keeps its native meaning inside inputs.
  cmd('search.findNext', 'Find Next', 'Search', (c) => c.actions.findNextInEditor()),
  cmd('search.findPrevious', 'Find Previous', 'Search', (c) => c.actions.findPreviousInEditor()),

  // ── Edit ───────────────────────────────────────────────────────────────────
  cmd('edit.find', 'Find', 'Edit', (c) => c.actions.findInFile(), 'mod+f'),
  cmd('edit.selectAll', 'Select All', 'Edit', (c) => c.actions.selectAll(), 'mod+a'),

  // ── View ───────────────────────────────────────────────────────────────────
  cmd('view.explorer', 'Toggle Explorer', 'View', (c) => c.actions.toggleSidebar(), 'mod+b'),
  cmd('view.terminal', 'Toggle Terminal', 'View', (c) => c.actions.togglePanel('terminal'), 'ctrl+`'),
  cmd('view.problems', 'Show Problems', 'View', (c) => c.actions.showPanel('problems'), 'mod+shift+m'),
  cmd('view.output', 'Show Output', 'View', (c) => c.actions.showPanel('output'), 'mod+shift+u'),
  cmd('view.statusbar', 'Toggle Status Bar', 'View', (c) => c.actions.toggleStatusbar()),
  cmd('view.commandPalette', 'Command Palette…', 'View', (c) => c.actions.openPalette('commands'), 'mod+shift+p'),

  // ── Go ─────────────────────────────────────────────────────────────────────
  cmd('go.file', 'Go to File…', 'Go', (c) => c.actions.openPalette('files'), 'mod+p'),
  cmd('go.line', 'Go to Line…', 'Go', (c) => c.actions.goToLine(), 'mod+g'),

  // ── Help ───────────────────────────────────────────────────────────────────
  cmd('help.welcome', 'Welcome', 'Help', (c) => c.actions.openWelcome()),
  cmd('help.shortcuts', 'Keyboard Shortcuts', 'Help', (c) => c.actions.openShortcuts()),
  cmd('help.about', 'About R1 Studio', 'Help', (c) => c.actions.openAbout()),
];

const byId = new Map(STUDIO_COMMANDS.map((c) => [c.id, c]));

export function getCommand(id: string): StudioCommand | undefined {
  return byId.get(id);
}

/** Menu structure — ids must exist in STUDIO_COMMANDS. */
export interface MenuItem {
  commandId?: string;
  label?: string;
  separator?: boolean;
}

export interface MenuDef {
  id: string;
  label: string;
  items: MenuItem[];
}

export const MENUS: MenuDef[] = [
  {
    id: 'file',
    label: 'File',
    items: [
      { commandId: 'file.newFile' },
      { commandId: 'file.newFolder' },
      { separator: true },
      { commandId: 'file.newProject' },
      { commandId: 'file.projectSettings' },
      { separator: true },
      { commandId: 'file.save' },
      { commandId: 'file.saveAll' },
      { separator: true },
      { commandId: 'file.renameSelected' },
      { commandId: 'file.duplicateSelected' },
      { commandId: 'file.copyPath' },
      { commandId: 'file.deleteSelected' },
      { separator: true },
      { commandId: 'file.closeEditor' },
      { commandId: 'file.closeProject' },
    ],
  },
  {
    id: 'edit',
    label: 'Edit',
    items: [
      { commandId: 'edit.find' },
      { separator: true },
      { commandId: 'edit.selectAll' },
    ],
  },
  {
    id: 'search',
    label: 'Search',
    items: [
      { commandId: 'search.findInFiles' },
      { commandId: 'search.replaceInFiles' },
      { separator: true },
      { commandId: 'search.findNext' },
      { commandId: 'search.findPrevious' },
    ],
  },
  {
    id: 'view',
    label: 'View',
    items: [
      { commandId: 'view.explorer' },
      { separator: true },
      { commandId: 'view.problems' },
      { commandId: 'view.output' },
      { commandId: 'view.terminal' },
      { separator: true },
      { commandId: 'view.statusbar' },
      { separator: true },
      { commandId: 'view.commandPalette' },
    ],
  },
  {
    id: 'go',
    label: 'Go',
    items: [{ commandId: 'go.file' }, { commandId: 'go.line' }],
  },
  {
    id: 'help',
    label: 'Help',
    items: [
      { commandId: 'help.welcome' },
      { commandId: 'help.shortcuts' },
      { separator: true },
      { commandId: 'help.about' },
    ],
  },
];

// ─── Keybinding helpers ──────────────────────────────────────────────────────

export function isMac(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
}

/** Normalize a KeyboardEvent to a canonical combo string like 'mod+shift+p'. */
export function eventCombo(e: KeyboardEvent): string {
  const mac = isMac();
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('ctrl');
  if (e.altKey) parts.push('alt');
  if (e.shiftKey) parts.push('shift');
  if (mac && e.metaKey) parts.push('mod');

  let key = e.key.toLowerCase();
  if (key === ' ') key = 'space';
  parts.push(key);
  return parts.join('+');
}

/** Does an event match a stored combo? 'mod' matches ctrl (win) or cmd (mac). */
export function comboMatches(event: KeyboardEvent, combo: string): boolean {
  const mac = isMac();
  const parts = combo.toLowerCase().split('+');
  const wantKey = parts[parts.length - 1];
  const mods = new Set(parts.slice(0, -1));

  let key = event.key.toLowerCase();
  if (key === ' ') key = 'space';
  if (key !== wantKey) return false;

  // Resolve what each stored modifier means on THIS platform.
  const needCtrl = mods.has('ctrl') || (!mac && mods.has('mod'));
  const needMeta = mac && mods.has('mod');
  const needAlt = mods.has('alt');
  const needShift = mods.has('shift');

  return (
    event.ctrlKey === needCtrl &&
    event.metaKey === needMeta &&
    event.altKey === needAlt &&
    event.shiftKey === needShift
  );
}

/** Human-readable label for a combo on the current platform. */
export function formatKeybinding(combo: string): string {
  const mac = isMac();
  return combo
    .split('+')
    .map((part) => {
      switch (part) {
        case 'mod':
          return mac ? '⌘' : 'Ctrl';
        case 'ctrl':
          return 'Ctrl';
        case 'shift':
          return mac ? '⇧' : 'Shift';
        case 'alt':
          return mac ? '⌥' : 'Alt';
        case '`':
          return '`';
        default:
          return part.length === 1 ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1);
      }
    })
    .join(mac ? '' : '+');
}
