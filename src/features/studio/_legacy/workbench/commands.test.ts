import { describe, expect, it } from 'vitest';
import {
  MENUS,
  STUDIO_COMMANDS,
  comboMatches,
  eventCombo,
  formatKeybinding,
  getCommand,
} from './commands';

describe('studio command registry', () => {
  it('registers unique command ids', () => {
    const ids = STUDIO_COMMANDS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('resolves every menu item to a real command', () => {
    for (const menu of MENUS) {
      for (const item of menu.items) {
        if (!item.commandId) continue;
        const command = getCommand(item.commandId);
        expect(command, `menu item ${item.commandId} must exist`).toBeDefined();
        expect(command!.run).toBeTypeOf('function');
      }
    }
  });

  it('never registers an extensions command', () => {
    const ids = STUDIO_COMMANDS.map((c) => c.id.toLowerCase());
    expect(ids.some((id) => id.includes('extension'))).toBe(false);
  });

  it('keybindings are unique across commands', () => {
    const combos = STUDIO_COMMANDS.filter((c) => c.keybinding).map((c) => c.keybinding);
    expect(new Set(combos).size).toBe(combos.length);
  });

  it('registers the Phase-3 search commands with distinct shortcuts', () => {
    const byId = (id: string) => STUDIO_COMMANDS.find((c) => c.id === id);
    expect(byId('search.findInFiles')?.keybinding).toBe('mod+shift+f');
    expect(byId('search.replaceInFiles')?.keybinding).toBe('mod+h');
    // Find Next/Previous are palette-invokable only — Enter stays native in inputs.
    expect(byId('search.findNext')?.keybinding).toBeUndefined();
    expect(byId('search.findPrevious')?.keybinding).toBeUndefined();
    // Quick Open remains files-only on Ctrl+P and must not collide with search.
    expect(byId('go.file')?.keybinding).toBe('mod+p');
  });
});

describe('keybinding matching', () => {
  const makeEvent = (init: {
    key: string;
    ctrl?: boolean;
    meta?: boolean;
    shift?: boolean;
    alt?: boolean;
  }): KeyboardEvent =>
    ({
      key: init.key,
      ctrlKey: init.ctrl ?? false,
      metaKey: init.meta ?? false,
      shiftKey: init.shift ?? false,
      altKey: init.alt ?? false,
    }) as KeyboardEvent;

  it('matches mod+s via ctrl on non-mac runtimes', () => {
    // In node/vitest navigator is undefined → isMac() === false → mod ≡ ctrl.
    const e = makeEvent({ key: 's', ctrl: true });
    expect(comboMatches(e, 'mod+s')).toBe(true);
    expect(comboMatches(e, 'ctrl+s')).toBe(true);
  });

  it('does not match plain key press against modified combo', () => {
    const e = makeEvent({ key: 's' });
    expect(comboMatches(e, 'mod+s')).toBe(false);
  });

  it('requires exact modifier set', () => {
    const e = makeEvent({ key: 'p', ctrl: true, shift: true });
    expect(comboMatches(e, 'mod+shift+p')).toBe(true);
    expect(comboMatches(e, 'mod+p')).toBe(false);
  });

  it('normalizes events into canonical combos', () => {
    const e = makeEvent({ key: 'P', ctrl: true, shift: true });
    expect(eventCombo(e)).toBe('ctrl+shift+p');
  });

  it('formats keybindings for display', () => {
    expect(formatKeybinding('mod+shift+p')).toContain('Shift');
    expect(formatKeybinding('mod+s')).toContain('S');
  });
});
