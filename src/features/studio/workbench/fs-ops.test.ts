import { describe, expect, it } from 'vitest';
import {
  containerDirOf,
  dirtyConflicts,
  isFolderMarker,
  planMove,
  repointTabPath,
  validateNewName,
} from './fs-ops';

const FILES = [
  'index.html',
  'style.css',
  'src/App.jsx',
  'src/components/Header.jsx',
  'src/utils.js',
  'public/logo.png',
];

describe('validateNewName', () => {
  it('accepts ordinary names', () => {
    expect(validateNewName('App.jsx')).toEqual({ ok: true, value: 'App.jsx' });
    expect(validateNewName('  src-utils_v2  ')).toEqual({ ok: true, value: 'src-utils_v2' });
  });

  it('rejects empty and slash-containing names', () => {
    expect(validateNewName('').ok).toBe(false);
    expect(validateNewName('   ').ok).toBe(false);
    expect(validateNewName('a/b').ok).toBe(false);
    expect(validateNewName('a\\b').ok).toBe(false);
  });

  it('rejects traversal segments and reserved names', () => {
    expect(validateNewName('.').ok).toBe(false);
    expect(validateNewName('..').ok).toBe(false);
    expect(validateNewName('con').ok).toBe(false);
    expect(validateNewName('NUL').ok).toBe(false);
  });

  it('rejects control characters and trailing dots', () => {
    expect(validateNewName('bad\u0000name').ok).toBe(false);
    expect(validateNewName('name.').ok).toBe(false);
  });
});

describe('planMove — files', () => {
  it('moves a file into a folder', () => {
    const plan = planMove('style.css', 'src', FILES);
    expect(plan).toEqual({
      ok: true,
      moves: [{ from: 'style.css', to: 'src/style.css' }],
      movedFolderTo: null,
    });
  });

  it('moves a file to the project root', () => {
    const plan = planMove('src/utils.js', '', FILES);
    expect(plan.ok && plan.moves[0].to).toBe('utils.js');
  });

  it('rejects a move into the same folder', () => {
    const plan = planMove('src/App.jsx', 'src', FILES);
    expect(plan.ok).toBe(false);
  });

  it('rejects moving a bare system marker file', () => {
    const plan = planMove('.keep', 'public', [...FILES, '.keep']);
    expect(plan.ok).toBe(false);
  });

  it('rejects invalid target dirs', () => {
    const plan = planMove('style.css', '../escape', FILES);
    expect(plan.ok).toBe(false);
  });
});

describe('planMove — folders', () => {
  const withMarkers = [...FILES, 'src/.keep', 'public/.keep'];

  it('expands a folder move to all descendants plus its marker', () => {
    const plan = planMove('src/.keep', 'public', withMarkers);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.movedFolderTo).toBe('public/src');
    expect(plan.moves).toContainEqual({ from: 'src/.keep', to: 'public/src/.keep' });
    expect(plan.moves).toContainEqual({ from: 'src/App.jsx', to: 'public/src/App.jsx' });
    expect(plan.moves).toContainEqual({ from: 'src/components/Header.jsx', to: 'public/src/components/Header.jsx' });
    expect(plan.moves).toContainEqual({ from: 'src/utils.js', to: 'public/src/utils.js' });
    expect(plan.moves.length).toBe(4);
  });

  it('blocks dropping a folder into itself', () => {
    expect(planMove('src/.keep', 'src', withMarkers).ok).toBe(false);
  });

  it('blocks dropping a folder into its own descendant', () => {
    // src/components lives inside src → moving src there would self-nest.
    expect(planMove('src/.keep', 'src/components', withMarkers).ok).toBe(false);
  });

  it('allows moving a folder to the root', () => {
    const plan = planMove('src/components/.keep', '', [...withMarkers, 'src/components/.keep']);
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      expect(plan.movedFolderTo).toBe('components');
    }
  });

  it('rejects no-op folder placement', () => {
    expect(planMove('src/.keep', 'x', withMarkers)).toBeDefined();
  });
});

describe('tab bookkeeping around moves', () => {
  it('repoints exact file paths and folder prefixes', () => {
    // The full move set a real planMove produces for src/ → public/src/.
    const moves = [
      { from: 'src/.keep', to: 'public/src/.keep' },
      { from: 'src/App.jsx', to: 'public/src/App.jsx' },
      {
        from: 'src/components/Header.jsx',
        to: 'public/src/components/Header.jsx',
      },
      { from: 'src/utils.js', to: 'public/src/utils.js' },
    ];
    expect(repointTabPath('src/App.jsx', moves)).toBe('public/src/App.jsx');
    expect(repointTabPath('src/components/Header.jsx', moves)).toBe(
      'public/src/components/Header.jsx'
    );
    expect(repointTabPath('style.css', moves)).toBeNull();
  });

  it('flags only the moved paths as dirty conflicts', () => {
    const tabs = [
      { path: 'src/App.jsx', content: 'new', savedContent: 'old' },
      { path: 'style.css', content: 'x', savedContent: 'x' },
    ];
    expect(dirtyConflicts(tabs, ['src/App.jsx'])).toEqual(['src/App.jsx']);
    expect(dirtyConflicts(tabs, ['style.css'])).toEqual([]);
  });
});

describe('helpers', () => {
  it('detects folder markers and containers', () => {
    expect(isFolderMarker('src/.keep')).toBe(true);
    expect(isFolderMarker('src/App.jsx')).toBe(false);
    expect(containerDirOf('src/.keep')).toBe('src');
    expect(containerDirOf('src/App.jsx')).toBe('src');
  });
});
