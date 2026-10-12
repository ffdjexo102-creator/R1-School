// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { CODING_SHORTCUTS, EDITOR_OWNED_KEYS, shouldHandleCodingKey } from './coding-shortcuts';
import { SHORTCUTS, isTextEditingTarget } from '../shortcuts';

/** Build a KeyboardEvent-shaped object the matchers can read. */
function ev(key: string, mods: Partial<KeyboardEvent> = {}): KeyboardEvent {
  return {
    key,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...mods,
  } as KeyboardEvent;
}

function matches(shortcut: { match: (e: KeyboardEvent) => boolean }, event: KeyboardEvent): boolean {
  try {
    return shortcut.match(event);
  } catch {
    return false;
  }
}

describe('Coding Mode shortcut registry', () => {
  it('binds each documented IDE gesture', () => {
    const byId = Object.fromEntries(CODING_SHORTCUTS.map((s) => [s.id, s]));
    const expected: Record<string, string> = {
      'quick-open': 'Ctrl+P',
      palette: 'Ctrl+Shift+P',
      'toggle-explorer': 'Ctrl+B',
      'toggle-panel': 'Ctrl+J',
      'toggle-preview': 'Ctrl+Alt+P',
      'run-apply': 'Ctrl+Enter',
      find: 'Ctrl+F',
      replace: 'Ctrl+H',
      format: 'Ctrl+Shift+I',
    };
    for (const [id, keys] of Object.entries(expected)) {
      expect(byId[id], `missing ${id}`).toBeDefined();
      expect(byId[id].keys, `wrong keys for ${id}`).toBe(keys);
    }
  });

  it('fires on the gesture it advertises', () => {
    const find = CODING_SHORTCUTS.find((s) => s.id === 'find');
    const palette = CODING_SHORTCUTS.find((s) => s.id === 'palette');
    const quickOpen = CODING_SHORTCUTS.find((s) => s.id === 'quick-open');
    expect(matches(find!, ev('f', { ctrlKey: true }))).toBe(true);
    // Ctrl+Shift+P is the palette, never quick open.
    expect(matches(palette!, ev('p', { ctrlKey: true, shiftKey: true }))).toBe(true);
    expect(matches(quickOpen!, ev('p', { ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(matches(quickOpen!, ev('p', { ctrlKey: true }))).toBe(true);
  });

  it('works on macOS via metaKey as well as ctrlKey', () => {
    const find = CODING_SHORTCUTS.find((s) => s.id === 'find');
    expect(matches(find!, ev('f', { metaKey: true }))).toBe(true);
  });

  it('does not claim any key the slide-mode registry already owns', () => {
    // Same gesture, both registries: whichever runs first would starve the
    // other. Coding Mode mounts only in Coding Mode, so any overlap at all is
    // a bug rather than a preference.
    const coding = CODING_SHORTCUTS.filter(
      (s) => s.id !== 'find' && s.id !== 'replace' && s.id !== 'next-slide' && s.id !== 'prev-slide',
    );
    const clashes: string[] = [];
    for (const c of coding) {
      for (const slide of SHORTCUTS) {
        for (const key of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'l', 'p', 'v', 'x', 'z', '[', ']', 'Enter']) {
          for (const mods of [
            { ctrlKey: true },
            { ctrlKey: true, shiftKey: true },
            { ctrlKey: true, altKey: true },
            { ctrlKey: true, shiftKey: true, altKey: true },
            { metaKey: true },
            { metaKey: true, shiftKey: true },
          ]) {
            if (matches(c, ev(key, mods)) && matches(slide, ev(key, mods))) {
              clashes.push(`${c.id}(${c.keys}) vs ${slide.id}(${slide.keys}) on ${key} ${JSON.stringify(mods)}`);
            }
          }
        }
      }
    }
    expect(clashes).toEqual([]);
  });

  it('keeps the existing HTML-mode toggle working', () => {
    const toggle = SHORTCUTS.find((s) => s.id === 'html-mode');
    expect(toggle).toBeDefined();
    expect(toggle!.keys).toBe('Ctrl+E');
    expect(matches(toggle!, ev('e', { ctrlKey: true }))).toBe(true);
  });

  it('names the bindings CodeMirror keeps for itself', () => {
    // The editor owns these, so the IDE must not also bind them or advertise
    // them as workspace actions.
    const ids = new Set<string>(CODING_SHORTCUTS.map((s) => s.id));
    expect(ids.has('copy')).toBe(false);
    expect(ids.has('undo')).toBe(false);
    expect(EDITOR_OWNED_KEYS).toContain('Ctrl+Z');
  });
});

describe('shouldHandleCodingKey targets the editor, not the surrounding UI', () => {
  function keyEvent(target: HTMLElement): KeyboardEvent {
    return { target, key: 'f', ctrlKey: true } as unknown as KeyboardEvent;
  }

  it('handles keys from non-editable chrome', () => {
    expect(shouldHandleCodingKey(keyEvent(document.createElement('div')))).toBe(true);
  });

  it('ignores keys typed in the agent composer and other text fields', () => {
    for (const tag of ['textarea', 'input', 'select']) {
      expect(shouldHandleCodingKey(keyEvent(document.createElement(tag)))).toBe(false);
    }
    const editable = document.createElement('div');
    Object.defineProperty(editable, 'isContentEditable', { value: true });
    expect(shouldHandleCodingKey(keyEvent(editable))).toBe(false);
  });

  it('still handles keys inside CodeMirror, including its find panel', () => {
    const editor = document.createElement('div');
    editor.className = 'cm-editor';
    const content = document.createElement('div');
    Object.defineProperty(content, 'isContentEditable', { value: true });
    editor.appendChild(content);
    document.body.appendChild(editor);
    try {
      expect(shouldHandleCodingKey(keyEvent(content))).toBe(true);
      const findInput = document.createElement('input');
      editor.appendChild(findInput);
      expect(shouldHandleCodingKey(keyEvent(findInput))).toBe(true);
    } finally {
      editor.remove();
    }
  });
});

describe('isTextEditingTarget still shields slide-mode keys', () => {
  it('reports true for a textarea, which is what keeps the editor keys local', () => {
    const ta = document.createElement('textarea');
    expect(isTextEditingTarget({ target: ta } as unknown as KeyboardEvent)).toBe(true);
  });

  it('reports false for a plain element', () => {
    const div = document.createElement('div');
    expect(isTextEditingTarget({ target: div } as unknown as KeyboardEvent)).toBe(false);
  });
});
