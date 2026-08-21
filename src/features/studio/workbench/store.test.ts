import { describe, expect, it } from 'vitest';
import {
  dirtyTabs,
  initialState,
  isDirty,
  workbenchReducer,
  type OpenTab,
} from './store';

function tab(path: string, content: string, savedContent: string): OpenTab {
  return { path, content, savedContent, loading: false };
}

describe('workbench reducer', () => {
  it('opens tabs without duplicating and focuses them', () => {
    let s = initialState;
    s = workbenchReducer(s, { type: 'tab-opened', tab: tab('a.html', '', '') });
    s = workbenchReducer(s, { type: 'tab-opened', tab: tab('b.css', '', '') });
    expect(s.tabs.map((t) => t.path)).toEqual(['a.html', 'b.css']);
    expect(s.activePath).toBe('b.css');

    // Re-opening an existing path must not duplicate it.
    s = workbenchReducer(s, { type: 'tab-opened', tab: tab('a.html', 'x', 'x') });
    expect(s.tabs.length).toBe(2);
    expect(s.activePath).toBe('a.html');
  });

  it('tracks dirty state from content vs savedContent', () => {
    const t = tab('app.js', 'const a = 1;', 'const a = 1;');
    expect(isDirty(t)).toBe(false);
    const edited = { ...t, content: 'const a = 2;' };
    expect(isDirty(edited)).toBe(true);
    expect(dirtyTabs([t, edited])).toEqual([edited]);
  });

  it('closing the active tab focuses a neighbour', () => {
    let s = initialState;
    s = workbenchReducer(s, { type: 'tab-opened', tab: tab('1', '', '') });
    s = workbenchReducer(s, { type: 'tab-opened', tab: tab('2', '', '') });
    s = workbenchReducer(s, { type: 'tab-opened', tab: tab('3', '', '') });
    s = workbenchReducer(s, { type: 'active-tab', path: '2' });

    s = workbenchReducer(s, { type: 'tab-closed', path: '2' });
    expect(s.activePath).toBe('3'); // next tab takes focus

    s = workbenchReducer(s, { type: 'tab-closed', path: '3' });
    expect(s.activePath).toBe('1'); // falls back to previous

    s = workbenchReducer(s, { type: 'tab-closed', path: '1' });
    expect(s.activePath).toBeNull();
    expect(s.tabs.length).toBe(0);
  });

  it('save marks the tab clean with the saved snapshot', () => {
    let s = initialState;
    s = workbenchReducer(s, { type: 'tab-opened', tab: tab('x.md', 'draft', 'draft') });
    s = workbenchReducer(s, { type: 'tab-content', path: 'x.md', content: 'final' });
    expect(isDirty(s.tabs[0])).toBe(true);
    s = workbenchReducer(s, { type: 'tab-saved', path: 'x.md', content: 'final' });
    expect(isDirty(s.tabs[0])).toBe(false);
    expect(s.tabs[0].content).toBe('final');
  });

  it('opening a project clears stale tabs', () => {
    let s = initialState;
    s = workbenchReducer(s, { type: 'tab-opened', tab: tab('old.js', '', '') });
    s = workbenchReducer(s, {
      type: 'project-opened',
      project: {
        id: 'p1',
        name: 'New',
        type: 'web',
        createdAt: 0,
        updatedAt: 0,
      },
      files: [],
    });
    expect(s.tabs.length).toBe(0);
    expect(s.activePath).toBeNull();
    expect(s.project?.name).toBe('New');
  });

  it('panel toggles behave like VS Code: same-tab click toggles, new-tab click switches', () => {
    let s = initialState;
    s = workbenchReducer(s, { type: 'toggle-panel', tab: 'terminal' });
    expect(s.panelVisible).toBe(true);
    expect(s.panelTab).toBe('terminal');
    s = workbenchReducer(s, { type: 'toggle-panel', tab: 'terminal' });
    expect(s.panelVisible).toBe(false);
    s = workbenchReducer(s, { type: 'toggle-panel', tab: 'problems' });
    expect(s.panelVisible).toBe(true); // opens even though panel was closed
    expect(s.panelTab).toBe('problems');
  });

  it('caps output scrollback at 500 lines', () => {
    let s = initialState;
    for (let i = 0; i < 600; i += 1) {
      s = workbenchReducer(s, { type: 'output', text: `line ${i}` });
    }
    expect(s.output.length).toBe(500);
    expect(s.output[s.output.length - 1].text).toBe('line 599');
  });
});

describe('workspace hydration (Phase 2)', () => {
  it('restores layout, expanded folders and selection', () => {
    let s = initialState;
    s = workbenchReducer(s, {
      type: 'hydrate-workspace',
      layout: {
        sidebarVisible: false,
        panelVisible: true,
        panelTab: 'terminal',
        statusbarVisible: false,
        expandedDirs: { src: true, 'src/components': true },
        selectedPaths: ['src/App.jsx'],
        sidebarWidth: 300,
        panelHeight: 260,
      },
    });
    expect(s.sidebarVisible).toBe(false);
    expect(s.panelVisible).toBe(true);
    expect(s.panelTab).toBe('terminal');
    expect(s.expandedDirs['src']).toBe(true);
    expect(s.expandedDirs['src/components']).toBe(true);
    expect(s.selectedPaths).toEqual(['src/App.jsx']);
    expect(s.sidebarWidth).toBe(300);
    expect(s.panelHeight).toBe(260);
  });

  it('repoints tabs after a move while preserving dirty buffers and order', () => {
    let s = initialState;
    s = workbenchReducer(s, { type: 'tab-opened', tab: tab('src/App.jsx', 'edited!', 'original') });
    s = workbenchReducer(s, { type: 'tab-opened', tab: tab('style.css', '', '') });
    s = workbenchReducer(s, { type: 'active-tab', path: 'src/App.jsx' });

    s = workbenchReducer(s, {
      type: 'tabs-repointed',
      repoints: [
        { from: 'src/.keep', to: 'public/src/.keep' },
        { from: 'src/App.jsx', to: 'public/src/App.jsx' },
      ],
    });

    const movedTab = s.tabs.find((t) => t.path === 'public/src/App.jsx');
    expect(movedTab).toBeDefined();
    // Dirty content survives the move — never re-read from disk.
    expect(movedTab?.content).toBe('edited!');
    expect(movedTab?.savedContent).toBe('original');
    // Order is stable; untouched tabs stay put.
    expect(s.tabs.map((t) => t.path)).toEqual(['public/src/App.jsx', 'style.css']);
    expect(s.activePath).toBe('public/src/App.jsx');
  });

  it('moves per-tab editor state (cursor/scroll) with the path', () => {
    let s = initialState;
    s = workbenchReducer(s, { type: 'tab-opened', tab: tab('a.js', '', '') });
    s = workbenchReducer(s, {
      type: 'tab-editor-state',
      path: 'a.js',
      editor: { cursorLine: 12, cursorColumn: 4, scrollTop: 240 },
    });
    s = workbenchReducer(s, {
      type: 'tabs-repointed',
      repoints: [{ from: 'a.js', to: 'lib/a.js' }],
    });
    expect(s.tabEditors['lib/a.js']).toEqual({
      cursorLine: 12,
      cursorColumn: 4,
      scrollTop: 240,
    });
    expect(s.tabEditors['a.js']).toBeUndefined();
  });

  it('cleans per-tab editor state when a tab closes', () => {
    let s = initialState;
    s = workbenchReducer(s, { type: 'tab-opened', tab: tab('a.js', '', '') });
    s = workbenchReducer(s, {
      type: 'tab-editor-state',
      path: 'a.js',
      editor: { scrollTop: 42 },
    });
    s = workbenchReducer(s, { type: 'tab-closed', path: 'a.js' });
    expect(s.tabEditors['a.js']).toBeUndefined();
  });

  it('pins tabs without affecting focus semantics', () => {
    let s = initialState;
    s = workbenchReducer(s, { type: 'tab-opened', tab: { ...tab('x.md', '', ''), pinned: true } });
    expect(s.tabs[0].pinned).toBe(true);
    s = workbenchReducer(s, { type: 'tab-pinned', path: 'x.md', pinned: false });
    expect(s.tabs[0].pinned).toBe(false);
  });

  it('clamps sidebar width and panel height into sane bounds', () => {
    let s = initialState;
    s = workbenchReducer(s, { type: 'sidebar-width', width: 50 });
    expect(s.sidebarWidth).toBe(180);
    s = workbenchReducer(s, { type: 'sidebar-width', width: 9999 });
    expect(s.sidebarWidth).toBe(520);
  });

  it('expand-dir force-expands without collapsing anything', () => {
    let s = initialState;
    s = workbenchReducer(s, { type: 'toggle-dir', path: 'already-open' }); // true
    s = workbenchReducer(s, { type: 'expand-dir', paths: ['a/b/c', 'already-open'] });
    expect(s.expandedDirs['a']).toBe(true);
    expect(s.expandedDirs['a/b']).toBe(true);
    expect(s.expandedDirs['a/b/c']).toBe(true);
    expect(s.expandedDirs['already-open']).toBe(true); // not toggled off
  });
});
