'use client';

/**
 * R1 Studio — workbench root.
 *
 * Composes the IDE shell: menu bar, activity bar, side bar, editor area,
 * bottom panel, status bar, palette and dialogs. Owns the global keyboard
 * layer and builds the CommandContext that menus/palette/shortcuts share.
 */

import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  WorkbenchProvider,
  useWorkbench,
  isDirty,
} from './store';
import {
  STUDIO_COMMANDS,
  comboMatches,
  getCommand,
  type CommandContext,
} from './commands';
import { MenuBar } from './MenuBar';
import { ActivityBar } from './ActivityBar';
import { ExplorerPanel } from './ExplorerPanel';
import { SearchPanel } from './SearchPanel';
import { EditorArea } from './EditorArea';
import { BottomPanel } from './BottomPanel';
import { StatusBar } from './StatusBar';
import { CommandPalette } from './CommandPalette';
import { Dialogs } from './Dialogs';

export function StudioWorkbench() {
  return (
    <WorkbenchProvider>
      <WorkbenchShell />
    </WorkbenchProvider>
  );
}

function WorkbenchShell() {
  const wb = useWorkbench();
  const { state, dispatch } = wb;
  const shellRef = useRef<HTMLDivElement>(null);

  // ── Command actions ────────────────────────────────────────────────────────
  const newFile = useCallback(() => {
    const selected = state.selectedPaths[0];
    let dir = '';
    if (selected) {
      dir = selected.endsWith('/.keep')
        ? selected.slice(0, -'/.keep'.length)
        : selected.includes('/')
          ? selected.slice(0, selected.lastIndexOf('/'))
          : '';
    }
    dispatch({ type: 'dialog', dialog: { kind: 'new-file', parentDir: dir } });
  }, [dispatch, state.selectedPaths]);

  const newFolder = useCallback(() => {
    const selected = state.selectedPaths[0];
    let dir = '';
    if (selected) {
      dir = selected.endsWith('/.keep')
        ? selected.slice(0, -'/.keep'.length)
        : selected.includes('/')
          ? selected.slice(0, selected.lastIndexOf('/'))
          : '';
    }
    dispatch({ type: 'dialog', dialog: { kind: 'new-folder', parentDir: dir } });
  }, [dispatch, state.selectedPaths]);

  const save = useCallback(() => {
    if (state.activePath) void wb.saveFile(state.activePath);
  }, [wb, state.activePath]);

  const closeEditor = useCallback(() => {
    if (state.activePath) wb.requestCloseTab(state.activePath);
  }, [wb, state.activePath]);

  const closeProject = useCallback(async () => {
    await wb.closeAllTabs();
    dispatch({ type: 'project-opened', project: null, files: [] });
    wb.log('Closed project.');
  }, [wb, dispatch]);

  const findInFile = useCallback(() => {
    window.dispatchEvent(new CustomEvent('studio:find-in-file'));
  }, []);

  const selectAll = useCallback(() => {
    const ta = shellRef.current?.querySelector('textarea');
    ta?.focus();
    document.execCommand('selectAll');
  }, []);

  const goToLine = useCallback(() => {
    dispatch({ type: 'dialog', dialog: { kind: 'go-to-line' } });
  }, [dispatch]);

  const runCommand = useCallback(
    (id: string) => {
      const command = getCommand(id);
      command?.run(commandContextRef.current);
    },
    [] // commandContextRef is stable
  );

  /** The first selected Explorer entry ('' when nothing is selected). */
  const selection = state.selectedPaths[0] ?? null;

  const renameSelected = useCallback(() => {
    if (!selection) {
      dispatch({ type: 'status', message: 'Select a file in the Explorer first.' });
      return;
    }
    dispatch({ type: 'dialog', dialog: { kind: 'rename', path: selection } });
  }, [dispatch, selection]);

  const deleteSelected = useCallback(() => {
    if (!selection) {
      dispatch({ type: 'status', message: 'Select a file in the Explorer first.' });
      return;
    }
    void wb.deleteEntries([selection]); // routes through dirty confirmation
  }, [wb, selection]);

  const duplicateSelected = useCallback(() => {
    if (!selection) {
      dispatch({ type: 'status', message: 'Select a file in the Explorer first.' });
      return;
    }
    void wb.duplicateFile(selection);
  }, [wb, selection]);

  const copySelectedPath = useCallback(() => {
    if (!selection) return;
    const display = selection.endsWith('/.keep')
      ? selection.slice(0, -'/.keep'.length)
      : selection;
    void navigator.clipboard?.writeText(display).then(
      () => dispatch({ type: 'status', message: `Copied path: ${display}` }),
      () => dispatch({ type: 'status', message: 'Clipboard unavailable.' })
    );
  }, [dispatch, selection]);

  // ── Phase-3 search actions ────────────────────────────────────────────────
  const openSearch = useCallback(() => {
    dispatch({ type: 'sidebar-view', view: 'search' });
  }, [dispatch]);

  const openReplace = useCallback(() => {
    dispatch({ type: 'sidebar-view', view: 'search' });
    requestAnimationFrame(() => {
      document.querySelector<HTMLInputElement>('[data-testid="studio-replace-input"]')?.focus();
    });
  }, [dispatch]);

  const findNextInEditor = useCallback(() => {
    window.dispatchEvent(new CustomEvent('studio:find-step', { detail: 1 }));
  }, []);

  const findPreviousInEditor = useCallback(() => {
    window.dispatchEvent(new CustomEvent('studio:find-step', { detail: -1 }));
  }, []);

  const commandContext = useMemo<CommandContext>(
    () => ({
      runCommand,
      actions: {
        newFile,
        newFolder,
        newProject: () => dispatch({ type: 'dialog', dialog: { kind: 'new-project' } }),
        save,
        saveAll: () => void wb.saveAll(),
        closeEditor,
        closeProject: () => void closeProject(),
        toggleSidebar: () => dispatch({ type: 'toggle-sidebar' }),
        togglePanel: (tab) => dispatch({ type: 'toggle-panel', tab }),
        showPanel: (tab) => dispatch({ type: 'panel-tab', tab }),
        toggleStatusbar: () => dispatch({ type: 'toggle-statusbar' }),
        openPalette: (mode) => dispatch({ type: 'palette', mode }),
        goToLine,
        findInFile,
        selectAll,
        openWelcome: () => dispatch({ type: 'dialog', dialog: { kind: 'welcome' } }),
        openAbout: () => dispatch({ type: 'dialog', dialog: { kind: 'about' } }),
        openShortcuts: () => dispatch({ type: 'dialog', dialog: { kind: 'shortcuts' } }),
        focusEditor: () => {
          shellRef.current?.querySelector('textarea')?.focus();
        },
        renameSelected,
        deleteSelected,
        duplicateSelected,
        copySelectedPath,
        openProjectSettings: () =>
          dispatch({ type: 'dialog', dialog: { kind: 'project-settings' } }),
        openSearch,
        openReplace,
        findNextInEditor,
        findPreviousInEditor,
      },
    }),
    [
      runCommand,
      newFile,
      newFolder,
      save,
      closeEditor,
      closeProject,
      goToLine,
      findInFile,
      selectAll,
      renameSelected,
      deleteSelected,
      duplicateSelected,
      copySelectedPath,
      openSearch,
      openReplace,
      findNextInEditor,
      findPreviousInEditor,
      dispatch,
      wb,
    ]
  );

  const commandContextRef = useRef(commandContext);
  commandContextRef.current = commandContext;

  // ── Global keyboard layer ──────────────────────────────────────────────────
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Palette and dialogs handle their own keys while open.
      if (state.palette || state.dialog) return;
      // Never hijack keys while typing in an editable surface — the editor
      // and inputs own Ctrl+A/Ctrl+F/etc. natively there.
      const target = e.target as HTMLElement | null;
      const editable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (editable) return;

      for (const command of STUDIO_COMMANDS) {
        if (!command.keybinding) continue;
        if (comboMatches(e, command.keybinding)) {
          e.preventDefault();
          e.stopPropagation();
          command.run(commandContextRef.current);
          return;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [state.palette, state.dialog]);

  // ── Go-to-line / go-to-match handlers ─────────────────────────────────────
  useEffect(() => {
    const reveal = (detail: number | { line: number; column?: number; length?: number }) => {
      const ta = shellRef.current?.querySelector('textarea');
      if (!ta) return;
      // Wait one frame so a freshly opened tab can mount its textarea first.
      requestAnimationFrame(() => {
        const target = ta;
        const lines = target.value.split('\n');
        const line =
          typeof detail === 'number'
            ? detail
            : Math.min(Math.max(1, detail.line ?? 1), lines.length);
        const boundedLine = Math.min(Math.max(1, line), lines.length);
        let pos = 0;
        for (let i = 0; i < boundedLine - 1; i += 1) pos += lines[i].length + 1;
        let end = pos;
        if (typeof detail !== 'number' && typeof detail.column === 'number') {
          const colOffset = Math.max(0, (detail.column ?? 1) - 1);
          const lineLength = lines[boundedLine - 1]?.length ?? 0;
          pos += Math.min(colOffset, lineLength);
          // Select through the match length, clamped to the line.
          end = pos + Math.max(0, Math.min(detail.length ?? 0, lineLength - colOffset));
        }
        target.focus();
        target.setSelectionRange(pos, end);
        const lineHeight = 20;
        target.scrollTop = Math.max(0, (boundedLine - 8) * lineHeight);
      });
    };

    const onGoToLine = (e: Event) => reveal((e as CustomEvent<number>).detail);
    const onGoToMatch = (e: Event) => {
      const d = (e as CustomEvent<{ line: number; column: number; length: number }>).detail;
      reveal(d);
    };
    window.addEventListener('studio:goto-line', onGoToLine as EventListener);
    window.addEventListener('studio:goto-match', onGoToMatch as EventListener);
    return () => {
      window.removeEventListener('studio:goto-line', onGoToLine as EventListener);
      window.removeEventListener('studio:goto-match', onGoToMatch as EventListener);
    };
  }, []);

  // ── Warn before leaving with unsaved work ──────────────────────────────────
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (state.tabs.some(isDirty)) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [state.tabs]);

  /** Shared drag-to-resize helper (sidebar right edge, panel top edge). */
  const startResize = useCallback(
    (e: React.MouseEvent, kind: 'sidebar' | 'panel') => {
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const startW = state.sidebarWidth;
      const startH = state.panelHeight;
      const onMove = (ev: MouseEvent) => {
        if (kind === 'sidebar') {
          dispatch({ type: 'sidebar-width', width: startW + (ev.clientX - startX) });
        } else {
          dispatch({ type: 'panel-height', height: startH + (startY - ev.clientY) });
        }
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        document.body.style.cursor = '';
      };
      document.body.style.cursor = kind === 'sidebar' ? 'col-resize' : 'row-resize';
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [dispatch, state.sidebarWidth, state.panelHeight]
  );

  return (
    <div ref={shellRef} className="flex h-screen w-full flex-col overflow-hidden bg-[#11151d] text-slate-200">
      <MenuBar commandContext={commandContext} />

      <div className="flex min-h-0 flex-1">
        <ActivityBar />

        {state.sidebarVisible && (
          <>
            <aside
              id="studio-sidebar"
              style={{ width: state.sidebarWidth, maxWidth: '70vw' }}
              className="flex shrink-0 flex-col border-r border-[#2b3240] bg-[#1d232e]"
            >
              {state.sidebarView === 'search' ? <SearchPanel /> : <ExplorerPanel />}
            </aside>
            <div
              role="separator"
              aria-orientation="vertical"
              onMouseDown={(e) => startResize(e, 'sidebar')}
              className="w-[3px] shrink-0 cursor-col-resize bg-transparent hover:bg-blue-500/40"
            />
          </>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <EditorArea />
          <BottomPanel onResizeStart={startResize} />
        </div>
      </div>

      <StatusBar />

      <CommandPalette commandContext={commandContext} />
      <Dialogs />

      {/* Transient status toast */}
      {state.statusMessage && (
        <div
          role="status"
          className="fixed bottom-9 right-4 z-[90] rounded-md border border-[#3b4553] bg-[#222835] px-3 py-2 text-[12px] text-slate-200 shadow-lg shadow-black/40"
          onAnimationEnd={() => dispatch({ type: 'status', message: null })}
        >
          {state.statusMessage}
        </div>
      )}
    </div>
  );
}
