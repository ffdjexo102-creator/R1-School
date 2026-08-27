'use client';

/**
 * R1 Studio — workbench state.
 *
 * A single reducer owns ALL workbench UI state (projects, tabs, panels,
 * dialogs). Reducers are pure and exported for unit testing; the provider
 * wires them to the real repositories (IndexedDB in the app, in-memory in
 * tests) and persists workspace layout through the existing WorkspaceRepository.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import type {
  ProjectMeta,
  RepoResult,
  SearchHit,
  StudioFileMeta,
} from '@/features/studio/types';
import {
  idbAssetRepository,
  idbFileRepository,
  idbProjectRepository,
  idbWorkspaceRepository,
} from '@/features/studio/storage/repositories';
import type {
  AssetRepository,
  FileRepository,
  ProjectRepository,
  WorkspaceRepository,
} from '@/features/studio/storage/repository-types';
import { languageFromPath } from '@/features/studio/storage/path-utils';
import {
  dirtyConflicts,
  isFolderMarker,
  planMove,
  validateNewName,
} from './fs-ops';
import {
  DEFAULT_SEARCH_OPTIONS,
  SEARCH_LIMITS,
  replaceAllInContent,
  replaceMatch as replaceMatchInContent,
  resolveBuffer,
  searchContent,
  type ContentMatch,
  type FileSearchResult,
  type SearchOptions,
} from './search';

// ─── Layout types ────────────────────────────────────────────────────────────

export type SidebarView = 'explorer' | 'search';
export type PanelTab = 'problems' | 'output' | 'terminal';

export interface OutputLine {
  id: number;
  text: string;
  at: number;
}

export interface OpenTab {
  path: string;
  content: string;
  /** Last persisted content — dirty = content !== savedContent. */
  savedContent: string;
  loading: boolean;
  pinned?: boolean;
}

export interface CursorPosition {
  line: number;
  column: number;
}

/** Live editor chrome per open tab (not persisted content — that lives in the tab). */
export interface TabEditorState {
  cursorLine: number;
  cursorColumn: number;
  scrollTop: number;
}

export type DialogRequest =
  | { kind: 'new-file'; parentDir: string }
  | { kind: 'new-folder'; parentDir: string }
  | { kind: 'rename'; path: string }
  | { kind: 'delete'; paths: string[] }
  | { kind: 'go-to-line' }
  | { kind: 'new-project' }
  | { kind: 'welcome' }
  | { kind: 'about' }
  | { kind: 'shortcuts' }
  | { kind: 'close-dirty'; paths: string[] }
  | { kind: 'project-settings' };

export interface WorkbenchState {
  ready: boolean;
  error: string | null;
  projects: ProjectMeta[];
  project: ProjectMeta | null;
  files: StudioFileMeta[];
  expandedDirs: Record<string, boolean>;
  selectedPaths: string[];
  tabs: OpenTab[];
  activePath: string | null;
  tabEditors: Record<string, TabEditorState>;
  sidebarVisible: boolean;
  sidebarView: SidebarView;
  sidebarWidth: number;
  panelVisible: boolean;
  panelHeight: number;
  panelTab: PanelTab;
  statusbarVisible: boolean;
  menuOpen: string | null;
  palette: null | 'commands' | 'files';
  dialog: DialogRequest | null;
  output: OutputLine[];
  cursor: CursorPosition;
  statusMessage: string | null;
  /** Workspace search (Phase 3). */
  searchQuery: string;
  searchReplacement: string;
  searchOptions: SearchOptions;
  searchResults: FileSearchResult[];
  searchTotalMatches: number;
  searching: boolean;
  searchError: string | null;
  expandedResultFiles: Record<string, boolean>;
}

export const initialState: WorkbenchState = {
  ready: false,
  error: null,
  projects: [],
  project: null,
  files: [],
  expandedDirs: {},
  selectedPaths: [],
  tabs: [],
  activePath: null,
  tabEditors: {},
  sidebarVisible: true,
  sidebarView: 'explorer',
  sidebarWidth: 248,
  panelVisible: false,
  panelHeight: 220,
  panelTab: 'output',
  statusbarVisible: true,
  menuOpen: null,
  palette: null,
  dialog: null,
  output: [],
  cursor: { line: 1, column: 1 },
  statusMessage: null,
  searchQuery: '',
  searchReplacement: '',
  searchOptions: DEFAULT_SEARCH_OPTIONS,
  searchResults: [],
  searchTotalMatches: 0,
  searching: false,
  searchError: null,
  expandedResultFiles: {},
};

// ─── Actions ─────────────────────────────────────────────────────────────────

export type WorkbenchAction =
  | { type: 'ready'; projects: ProjectMeta[] }
  | { type: 'error'; message: string }
  | { type: 'projects-loaded'; projects: ProjectMeta[] }
  | { type: 'project-opened'; project: ProjectMeta | null; files: StudioFileMeta[] }
  | { type: 'files-refreshed'; files: StudioFileMeta[] }
  | { type: 'toggle-dir'; path: string }
  | { type: 'expand-dir'; paths: string[] }
  | { type: 'select'; paths: string[] }
  | { type: 'tab-opened'; tab: OpenTab; focus?: boolean }
  | { type: 'tab-closed'; path: string }
  | { type: 'tab-content'; path: string; content: string }
  | { type: 'tab-saved'; path: string; content: string }
  | { type: 'active-tab'; path: string | null }
  | { type: 'tab-pinned'; path: string; pinned: boolean }
  | { type: 'tab-editor-state'; path: string; editor: Partial<TabEditorState> }
  | { type: 'tabs-repointed'; repoints: Array<{ from: string; to: string }> }
  | { type: 'toggle-sidebar' }
  | { type: 'sidebar-view'; view: SidebarView }
  | { type: 'sidebar-width'; width: number }
  | { type: 'toggle-panel'; tab?: PanelTab }
  | { type: 'panel-height'; height: number }
  | { type: 'panel-tab'; tab: PanelTab }
  | { type: 'toggle-statusbar' }
  | { type: 'menu'; menu: string | null }
  | { type: 'palette'; mode: WorkbenchState['palette'] }
  | { type: 'dialog'; dialog: DialogRequest | null }
  | { type: 'output'; text: string }
  | { type: 'clear-output' }
  | { type: 'cursor'; position: CursorPosition }
  | { type: 'status'; message: string | null }
  | { type: 'search-query'; query: string }
  | { type: 'search-replacement'; replacement: string }
  | { type: 'search-option'; option: Partial<SearchOptions> }
  | { type: 'search-start' }
  | {
      type: 'search-done';
      results: FileSearchResult[];
      totalMatches: number;
      error: string | null;
    }
  | { type: 'search-clear' }
  | { type: 'search-toggle-file-expanded'; path: string }
  | {
      type: 'hydrate-workspace';
      layout: Partial<
        Pick<
          WorkbenchState,
          | 'sidebarVisible'
          | 'panelVisible'
          | 'panelTab'
          | 'statusbarVisible'
          | 'expandedDirs'
          | 'selectedPaths'
          | 'sidebarWidth'
          | 'panelHeight'
        >
      >;
    };

let outputSeq = 0;

export function workbenchReducer(state: WorkbenchState, action: WorkbenchAction): WorkbenchState {
  switch (action.type) {
    case 'ready':
      return { ...state, ready: true, projects: action.projects };
    case 'error':
      return { ...state, error: action.message, ready: true };
    case 'projects-loaded':
      return { ...state, projects: action.projects };
    case 'project-opened': {
      // Opening a project closes every tab that belonged to the old one.
      return {
        ...state,
        project: action.project,
        files: action.files,
        tabs: [],
        activePath: null,
        selectedPaths: [],
      };
    }
    case 'files-refreshed':
      return { ...state, files: action.files };
    case 'toggle-dir':
      return {
        ...state,
        expandedDirs: { ...state.expandedDirs, [action.path]: !state.expandedDirs[action.path] },
      };
    case 'expand-dir': {
      // Expand each path plus its ancestors so nested reveals work in one shot.
      const expandedDirs = { ...state.expandedDirs };
      let changed = false;
      for (const p of action.paths) {
        const parts = p.split('/');
        for (let i = 1; i <= parts.length; i += 1) {
          const prefix = parts.slice(0, i).join('/');
          if (!expandedDirs[prefix]) {
            expandedDirs[prefix] = true;
            changed = true;
          }
        }
      }
      return changed ? { ...state, expandedDirs } : state;
    }
    case 'select':
      return { ...state, selectedPaths: action.paths };
    case 'tab-opened': {
      const exists = state.tabs.some((t) => t.path === action.tab.path);
      const tabs = exists
        ? state.tabs.map((t) => (t.path === action.tab.path ? action.tab : t))
        : [...state.tabs, action.tab];
      return action.focus === false ? state : { ...state, tabs, activePath: action.tab.path };
    }
    case 'tab-closed': {
      const idx = state.tabs.findIndex((t) => t.path === action.path);
      if (idx === -1) return state;
      const tabs = state.tabs.filter((t) => t.path !== action.path);
      let activePath = state.activePath;
      if (state.activePath === action.path) {
        const next = tabs[Math.min(idx, tabs.length - 1)];
        activePath = next?.path ?? null;
      }
      const tabEditors = { ...state.tabEditors };
      delete tabEditors[action.path];
      return { ...state, tabs, activePath, tabEditors };
    }
    case 'tab-content':
      return {
        ...state,
        tabs: state.tabs.map((t) =>
          t.path === action.path ? { ...t, content: action.content } : t
        ),
      };
    case 'tab-saved':
      return {
        ...state,
        tabs: state.tabs.map((t) =>
          t.path === action.path ? { ...t, content: action.content, savedContent: action.content } : t
        ),
      };
    case 'active-tab':
      return { ...state, activePath: action.path };
    case 'tab-pinned':
      return {
        ...state,
        tabs: state.tabs.map((t) =>
          t.path === action.path ? { ...t, pinned: action.pinned } : t
        ),
      };
    case 'tab-editor-state': {
      const prev = state.tabEditors[action.path] ?? { cursorLine: 1, cursorColumn: 1, scrollTop: 0 };
      return {
        ...state,
        tabEditors: {
          ...state.tabEditors,
          [action.path]: { ...prev, ...action.editor },
        },
      };
    }
    case 'tabs-repointed': {
      // Preserve content (incl. dirty buffers), metadata and order under new paths.
      const map = new Map(action.repoints.map((r) => [r.from, r.to]));
      const tabEditors: Record<string, TabEditorState> = {};
      for (const [path, editor] of Object.entries(state.tabEditors)) {
        const next = map.get(path) ?? path;
        tabEditors[next] = editor;
      }
      return {
        ...state,
        tabs: state.tabs.map((t) => {
          const to = map.get(t.path);
          return to ? { ...t, path: to } : t;
        }),
        activePath: state.activePath ? (map.get(state.activePath) ?? state.activePath) : null,
        tabEditors,
      };
    }
    case 'toggle-sidebar':
      return { ...state, sidebarVisible: !state.sidebarVisible };
    case 'sidebar-view':
      return {
        ...state,
        sidebarView: action.view,
        sidebarVisible: true,
      };
    case 'search-query':
      return { ...state, searchQuery: action.query };
    case 'search-replacement':
      return { ...state, searchReplacement: action.replacement };
    case 'search-option':
      return { ...state, searchOptions: { ...state.searchOptions, ...action.option } };
    case 'search-start':
      return { ...state, searching: true, searchError: null };
    case 'search-done':
      return {
        ...state,
        searching: false,
        searchResults: action.results,
        searchTotalMatches: action.totalMatches,
        searchError: action.error,
        expandedResultFiles: Object.fromEntries(
          action.results.slice(0, 20).map((r) => [r.path, true])
        ),
      };
    case 'search-clear':
      return {
        ...state,
        searchResults: [],
        searchTotalMatches: 0,
        searchError: null,
        expandedResultFiles: {},
      };
    case 'search-toggle-file-expanded':
      return {
        ...state,
        expandedResultFiles: {
          ...state.expandedResultFiles,
          [action.path]: !state.expandedResultFiles[action.path],
        },
      };
    case 'sidebar-width':
      return { ...state, sidebarWidth: Math.min(Math.max(180, action.width), 520) };
    case 'toggle-panel':
      return {
        ...state,
        panelVisible: action.tab && action.tab !== state.panelTab ? true : !state.panelVisible,
        panelTab: action.tab ?? state.panelTab,
      };
    case 'panel-height':
      return { ...state, panelHeight: Math.min(Math.max(120, action.height), window.innerHeight - 220) };
    case 'panel-tab':
      return { ...state, panelTab: action.tab, panelVisible: true };
    case 'toggle-statusbar':
      return { ...state, statusbarVisible: !state.statusbarVisible };
    case 'menu':
      return { ...state, menuOpen: action.menu };
    case 'palette':
      return { ...state, palette: action.mode, menuOpen: null };
    case 'dialog':
      return { ...state, dialog: action.dialog, menuOpen: null };
    case 'output': {
      const line: OutputLine = { id: ++outputSeq, text: action.text, at: Date.now() };
      // Cap scrollback so long sessions cannot grow without bound.
      const output = [...state.output, line].slice(-500);
      return { ...state, output };
    }
    case 'clear-output':
      return { ...state, output: [] };
    case 'cursor':
      return { ...state, cursor: action.position };
    case 'status':
      return { ...state, statusMessage: action.message };
    case 'hydrate-workspace':
      return { ...state, ...action.layout };
    default:
      return state;
  }
}

// ─── Derived helpers ─────────────────────────────────────────────────────────

export function isDirty(tab: OpenTab): boolean {
  return tab.content !== tab.savedContent;
}

export function dirtyTabs(tabs: OpenTab[]): OpenTab[] {
  return tabs.filter(isDirty);
}

// ─── Context wiring ──────────────────────────────────────────────────────────

export interface WorkbenchApi {
  state: WorkbenchState;
  dispatch: React.Dispatch<WorkbenchAction>;
  // Async operations (repository-backed).
  refreshProjects: () => Promise<void>;
  openProject: (id: string) => Promise<void>;
  createProject: (name: string, template: 'blank' | 'starter') => Promise<void>;
  renameProject: (id: string, name: string) => Promise<boolean>;
  deleteProject: (id: string) => Promise<void>;
  updateProjectDescription: (id: string, description: string) => Promise<void>;
  openFile: (path: string, focus?: boolean) => Promise<void>;
  updateContent: (path: string, content: string) => void;
  saveFile: (path: string) => Promise<void>;
  saveAll: () => Promise<number>;
  closeTab: (path: string) => void;
  closeAllTabs: () => Promise<number>;
  requestCloseTab: (path: string) => void;
  resolveCloseDirty: (paths: readonly string[], mode: 'save' | 'discard') => Promise<void>;
  createEntry: (parentDir: string, name: string, kind: 'file' | 'folder') => Promise<boolean>;
  renameEntry: (path: string, newName: string) => Promise<boolean>;
  duplicateFile: (path: string) => Promise<boolean>;
  deleteEntries: (paths: string[], confirmed?: boolean) => Promise<void>;
  moveEntry: (entryPath: string, targetDir: string) => Promise<boolean>;
  setTabEditorState: (path: string, editor: Partial<TabEditorState>) => void;
  runSearch: () => Promise<void>;
  clearSearch: () => void;
  /** Replace one match; opens+marks the file dirty when it was clean. */
  replaceMatchAt: (path: string, match: ContentMatch) => Promise<void>;
  /** Replace every match across the workspace; returns replacements made. */
  replaceAll: () => Promise<number>;
  revealInExplorer: () => void;
  log: (text: string) => void;
  repos: {
    projects: ProjectRepository;
    files: FileRepository;
    assets: AssetRepository;
  };
}

const WorkbenchContext = createContext<WorkbenchApi | null>(null);

/** Search across the open project's files (thin wrapper over the repository). */
export async function searchProject(
  files: FileRepository,
  projectId: string,
  query: string
): Promise<SearchHit[]> {
  return files.searchFiles(projectId, query, { maxHitsPerFile: 20, maxTotalHits: 200 });
}

export function WorkbenchProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(workbenchReducer, initialState);
  const stateRef = useRef(state);
  stateRef.current = state;

  const repos = useMemo(
    () => ({
      projects: idbProjectRepository,
      files: idbFileRepository,
      assets: idbAssetRepository,
    }),
    []
  );
  const workspaceRepo: WorkspaceRepository = idbWorkspaceRepository;

  const log = useCallback((text: string) => dispatch({ type: 'output', text }), []);

  const refreshProjects = useCallback(async () => {
    try {
      const projects = await repos.projects.listProjects();
      dispatch({ type: 'projects-loaded', projects });
    } catch (err) {
      dispatch({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not load projects.',
      });
    }
  }, [repos.projects]);

  const openProject = useCallback(
    async (id: string) => {
      try {
        const project = await repos.projects.getProject(id);
        if (!project) {
          dispatch({ type: 'status', message: 'Project not found.' });
          return;
        }
        const files = await repos.files.listFiles(id);
        dispatch({ type: 'project-opened', project, files });
        log(`Opened project "${project.name}" (${files.length} files).`);
      } catch (err) {
        dispatch({
          type: 'error',
          message: err instanceof Error ? err.message : 'Could not open the project.',
        });
      }
    },
    [repos.projects, repos.files, log]
  );

  const createProject = useCallback(
    async (name: string, template: 'blank' | 'starter') => {
      const result = await repos.projects.createProject({ name, template });
      if (!result.ok) {
        dispatch({ type: 'status', message: result.error });
        return;
      }
      await refreshProjects();
      await openProject(result.value.id);
      log(`Created project "${result.value.name}".`);
    },
    [repos.projects, refreshProjects, openProject, log]
  );

  const renameProject = useCallback(
    async (id: string, name: string) => {
      const result = await repos.projects.updateProject(id, { name });
      if (!result.ok) {
        dispatch({ type: 'status', message: result.error });
        return false;
      }
      await refreshProjects();
      if (stateRef.current.project?.id === id) {
        dispatch({
          type: 'project-opened',
          project: result.value,
          files: stateRef.current.files,
        });
      }
      log(`Renamed project to "${result.value.name}".`);
      return true;
    },
    [repos.projects, refreshProjects, log]
  );

  const deleteProject = useCallback(
    async (id: string) => {
      const deleted = await repos.projects.deleteProject(id);
      if (!deleted) {
        dispatch({ type: 'status', message: 'Project not found.' });
        return;
      }
      await refreshProjects();
      // If the deleted project is open, close it (and its tabs).
      if (stateRef.current.project?.id === id) {
        dispatch({ type: 'project-opened', project: null, files: [] });
      }
      const next = stateRef.current.projects[0];
      if (next) await openProject(next.id);
      log('Deleted project.');
    },
    [repos.projects, refreshProjects, openProject, log]
  );

  const updateProjectDescription = useCallback(
    async (id: string, description: string) => {
      const result = await repos.projects.updateProject(id, { description });
      if (!result.ok) {
        dispatch({ type: 'status', message: result.error });
        return;
      }
      await refreshProjects();
      if (stateRef.current.project?.id === id) {
        dispatch({
          type: 'project-opened',
          project: result.value,
          files: stateRef.current.files,
        });
      }
    },
    [repos.projects, refreshProjects]
  );

  const openFile = useCallback(
    async (path: string, focus = true) => {
      const current = stateRef.current;
      if (!current.project) return;
      const existing = current.tabs.find((t) => t.path === path);
      if (!existing || existing.loading) {
        dispatch({
          type: 'tab-opened',
          tab: { path, content: '', savedContent: '', loading: true },
          focus,
        });
        try {
          const file = await repos.files.readFile(current.project.id, path);
          dispatch({
            type: 'tab-opened',
            tab: {
              path,
              content: file?.content ?? '',
              savedContent: file?.content ?? '',
              loading: false,
            },
            focus,
          });
        } catch {
          dispatch({ type: 'tab-closed', path });
          dispatch({ type: 'status', message: `Could not open "${path}".` });
        }
      } else if (focus) {
        dispatch({ type: 'active-tab', path });
      }
    },
    [repos.files]
  );

  const updateContent = useCallback((path: string, content: string) => {
    dispatch({ type: 'tab-content', path, content });
  }, []);

  const saveFile = useCallback(
    async (path: string) => {
      const current = stateRef.current;
      if (!current.project) return;
      const tab = current.tabs.find((t) => t.path === path);
      if (!tab || tab.loading) return;
      if (!isDirty(tab)) return;
      const result = await repos.files.writeFile(
        current.project.id,
        path,
        tab.content
      );
      if (!result.ok) {
        dispatch({ type: 'status', message: result.error });
        return;
      }
      dispatch({ type: 'tab-saved', path, content: tab.content });
      const files = await repos.files.listFiles(current.project.id);
      dispatch({ type: 'files-refreshed', files });
      log(`Saved ${path}.`);
    },
    [repos.files, log]
  );

  const saveAll = useCallback(async () => {
    const current = stateRef.current;
    const pending = dirtyTabs(current.tabs);
    for (const tab of pending) {
      // eslint-disable-next-line no-await-in-loop -- sequential writes keep IndexedDB transactions tidy
      await saveFile(tab.path);
    }
    if (pending.length > 0) {
      dispatch({ type: 'status', message: `Saved ${pending.length} file${pending.length === 1 ? '' : 's'}.` });
    }
    return pending.length;
  }, [saveFile]);

  const closeTab = useCallback((path: string) => {
    dispatch({ type: 'tab-closed', path });
  }, []);

  /**
   * User-initiated close: dirty tabs ask first. The dialog resolves through
   * closeDirtyTabs() — never silently discards work.
   */
  const requestCloseTab = useCallback(
    (path: string) => {
      const tab = stateRef.current.tabs.find((t) => t.path === path);
      if (tab && isDirty(tab)) {
        dispatch({ type: 'dialog', dialog: { kind: 'close-dirty', paths: [path] } });
        return;
      }
      closeTab(path);
    },
    [closeTab]
  );

  /** Resolve a close-dirty dialog: save or discard each listed path. */
  const resolveCloseDirty = useCallback(
    async (paths: readonly string[], mode: 'save' | 'discard') => {
      if (mode === 'save') {
        for (const p of paths) {
          // eslint-disable-next-line no-await-in-loop
          await saveFile(p);
        }
      }
      paths.forEach((p) => closeTab(p));
    },
    [saveFile, closeTab]
  );

  const closeAllTabs = useCallback(async () => {
    const current = stateRef.current;
    const pending = dirtyTabs(current.tabs);
    if (pending.length > 0) await saveAll();
    current.tabs.forEach((t) => dispatch({ type: 'tab-closed', path: t.path }));
    return current.tabs.length;
  }, [saveAll]);

  const createEntry = useCallback(
    async (parentDir: string, name: string, kind: 'file' | 'folder') => {
      const current = stateRef.current;
      if (!current.project) return false;
      const clean = name.trim().replace(/^\/+|\/+$/g, '');
      if (!clean) return false;
      const path = parentDir ? `${parentDir}/${clean}` : clean;

      if (kind === 'folder') {
        // Folders are implicit; materialize them with a placeholder file so
        // they survive round-trips through the flat file store.
        const target = `${path}/.keep`;
        const result = await repos.files.createFile(current.project.id, target, '');
        if (!result.ok && result.code !== 'exists') {
          dispatch({ type: 'status', message: result.error });
          return false;
        }
      } else {
        const language = languageFromPath(clean);
        const initial =
          language === 'html'
            ? '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <title></title>\n</head>\n<body>\n\n</body>\n</html>\n'
            : '';
        const result = await repos.files.createFile(current.project.id, path, initial);
        if (!result.ok) {
          dispatch({ type: 'status', message: result.error });
          return false;
        }
      }

      const files = await repos.files.listFiles(current.project.id);
      dispatch({ type: 'files-refreshed', files });
      // Reveal the parent chain so the new entry is visible.
      const chain: string[] = [];
      let dir = parentDir;
      while (dir) {
        chain.unshift(dir);
        const idx = dir.lastIndexOf('/');
        dir = idx === -1 ? '' : dir.slice(0, idx);
      }
      if (chain.length > 0) dispatch({ type: 'expand-dir', paths: chain });
      if (kind === 'file') await openFile(path);
      log(`Created ${kind} ${path}.`);
      return true;
    },
    [repos.files, openFile, log]
  );

  const renameEntry = useCallback(
    async (path: string, newName: string) => {
      const current = stateRef.current;
      if (!current.project) return false;

      // Single-segment validation (rejects '/', '..', reserved names…).
      const nameCheck = validateNewName(newName);
      if (!nameCheck.ok) {
        dispatch({ type: 'status', message: nameCheck.error });
        return false;
      }

      if (path.endsWith('/.keep')) {
        // Folder rename = atomic prefix move of the marker + every descendant.
        const fromDir = path.slice(0, -'/.keep'.length);
        const parent = fromDir.includes('/') ? fromDir.slice(0, fromDir.lastIndexOf('/')) : '';
        const toDir = parent ? `${parent}/${nameCheck.value}` : nameCheck.value;
        const prefix = `${fromDir}/`;
        const moves = [
          { from: path, to: `${toDir}/.keep` },
          ...current.files
            .filter((f) => f.path.startsWith(prefix))
            .map((f) => ({ from: f.path, to: `${toDir}/${f.path.slice(prefix.length)}` })),
        ];
        const result = await repos.files.moveFiles(current.project.id, moves);
        if (!result.ok) {
          dispatch({ type: 'status', message: result.error });
          return false;
        }
        dispatch({
          type: 'tabs-repointed',
          repoints: moves.map((m) => ({ from: m.from, to: m.to })),
        });
        const files = await repos.files.listFiles(current.project.id);
        dispatch({ type: 'files-refreshed', files });
        log(`Renamed folder ${fromDir} → ${toDir}.`);
        return true;
      }

      const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
      const newPath = parent ? `${parent}/${nameCheck.value}` : nameCheck.value;
      const result = await repos.files.renameFile(current.project.id, path, newPath);
      if (!result.ok) {
        dispatch({ type: 'status', message: result.error });
        return false;
      }
      // Repointing preserves dirty buffers — content is NOT re-read from disk.
      dispatch({ type: 'tabs-repointed', repoints: [{ from: path, to: newPath }] });
      const files = await repos.files.listFiles(current.project.id);
      dispatch({ type: 'files-refreshed', files });
      log(`Renamed ${path} → ${newPath}.`);
      return true;
    },
    [repos.files, log]
  );

  /**
   * Delete entries. Unless `confirmed`, open+dirty paths route through the
   * confirmation dialog first — deleting an edited file never happens silently.
   */
  const deleteEntries = useCallback(
    async (paths: string[], confirmed = false) => {
      const current = stateRef.current;
      if (!current.project || paths.length === 0) return;

      // Expand folder markers into concrete deletions.
      const toDelete = new Set<string>();
      for (const p of paths) {
        if (p.endsWith('/.keep')) {
          const folderPath = p.slice(0, -'/.keep'.length);
          const prefix = `${folderPath}/`;
          toDelete.add(p);
          for (const meta of current.files) {
            if (meta.path.startsWith(prefix)) toDelete.add(meta.path);
          }
        } else {
          toDelete.add(p);
        }
      }

      // Dirty protection: ask before destroying unsaved work.
      if (!confirmed) {
        const conflicts = dirtyConflicts(current.tabs, [...toDelete]);
        if (conflicts.length > 0) {
          dispatch({ type: 'dialog', dialog: { kind: 'delete', paths } });
          return;
        }
      }

      for (const p of toDelete) {
        // eslint-disable-next-line no-await-in-loop -- ordered deletes keep the tree consistent
        await repos.files.deleteFile(current.project.id, p);
      }
      for (const p of toDelete) {
        const editorPath = p.endsWith('/.keep') ? p.slice(0, -'/.keep'.length) : p;
        dispatch({ type: 'tab-closed', path: editorPath });
      }
      const files = await repos.files.listFiles(current.project.id);
      dispatch({ type: 'files-refreshed', files });
      dispatch({ type: 'select', paths: [] });
      log(`Deleted ${paths.length} entr${paths.length === 1 ? 'y' : 'ies'}.`);
    },
    [repos.files, log]
  );

  const duplicateFile = useCallback(
    async (path: string) => {
      const current = stateRef.current;
      if (!current.project) return false;
      if (isFolderMarker(path)) {
        dispatch({ type: 'status', message: 'Folder duplication is not supported yet.' });
        return false;
      }
      const result = await repos.files.duplicateFile(current.project.id, path);
      if (!result.ok) {
        dispatch({ type: 'status', message: result.error });
        return false;
      }
      const files = await repos.files.listFiles(current.project.id);
      dispatch({ type: 'files-refreshed', files });
      await openFile(result.value.path);
      log(`Duplicated ${path} → ${result.value.path}.`);
      return true;
    },
    [repos.files, openFile, log]
  );

  /** Drag & drop / move support: plan, validate, execute atomically. */
  const moveEntry = useCallback(
    async (entryPath: string, targetDir: string) => {
      const current = stateRef.current;
      if (!current.project) return false;

      const plan = planMove(entryPath, targetDir, current.files.map((f) => f.path));
      if (!plan.ok) {
        dispatch({ type: 'status', message: plan.error });
        return false;
      }

      const result = await repos.files.moveFiles(current.project.id, plan.moves);
      if (!result.ok) {
        dispatch({ type: 'status', message: result.error });
        return false;
      }

      dispatch({
        type: 'tabs-repointed',
        repoints: plan.moves.map((m) => ({ from: m.from, to: m.to })),
      });

      // Keep the moved folder visible at its destination.
      if (plan.movedFolderTo) {
        // Expand the full ancestor chain down to the folder itself.
        const chain: string[] = [];
        let dir = plan.movedFolderTo;
        while (dir) {
          chain.unshift(dir);
          const idx = dir.lastIndexOf('/');
          dir = idx === -1 ? '' : dir.slice(0, idx);
        }
        dispatch({ type: 'expand-dir', paths: chain });
      }

      const files = await repos.files.listFiles(current.project.id);
      dispatch({ type: 'files-refreshed', files });
      const label = entryPath.endsWith('/.keep')
        ? entryPath.slice(0, -'/.keep'.length)
        : entryPath;
      log(`Moved ${label} → ${targetDir || 'project root'}.`);
      return true;
    },
    [repos.files, log]
  );

  const setTabEditorState = useCallback(
    (path: string, editor: Partial<TabEditorState>) => {
      dispatch({ type: 'tab-editor-state', path, editor });
    },
    []
  );

  // ── Workspace search (Phase 3) ─────────────────────────────────────────────

  /**
   * Single content resolution seam: dirty open tabs win, repository second.
   * Search and replace therefore always operate on what the user sees.
   */
  const resolveSearchContent = useCallback(
    async (projectId: string, path: string): Promise<string | null> => {
      const tab = stateRef.current.tabs.find((t) => t.path === path);
      if (tab && tab.loading) return null; // still loading — skip this pass
      const repoContent = await repos.files.readFile(projectId, path).then(
        (f) => f?.content ?? null,
        () => null
      );
      return resolveBuffer(tab?.content, repoContent);
    },
    [repos.files]
  );

  const clearSearch = useCallback(() => dispatch({ type: 'search-clear' }), []);

  const runSearch = useCallback(async () => {
    const current = stateRef.current;
    if (!current.project) {
      dispatch({ type: 'search-done', results: [], totalMatches: 0, error: 'Open a project first.' });
      return;
    }
    const options: SearchOptions = { ...current.searchOptions, query: current.searchQuery };
    if (!options.query.trim()) {
      dispatch({ type: 'search-clear' });
      return;
    }

    dispatch({ type: 'search-start' });

    const results: FileSearchResult[] = [];
    let total = 0;
    let error: string | null = null;

    for (const meta of current.files) {
      if (total >= SEARCH_LIMITS.maxFilesWithMatches * SEARCH_LIMITS.maxMatchesPerFile) break;
      // eslint-disable-next-line no-await-in-loop -- bounded sequential reads
      const content = await resolveSearchContent(current.project.id, meta.path);
      if (content === null) continue;
      const matches = searchContent(content, options);
      if ('error' in matches) {
        error = matches.error;
        break;
      }
      if (matches.length > 0) {
        results.push({ path: meta.path, matches });
        total += matches.length;
      }
      if (results.length >= SEARCH_LIMITS.maxFilesWithMatches) break;
    }

    dispatch({ type: 'search-done', results, totalMatches: total, error });
    log(
      `Search “${options.query}” → ${total} match${total === 1 ? '' : 'es'} in ${results.length} file${results.length === 1 ? '' : 's'}${error ? ` (${error})` : ''}.`
    );
  }, [resolveSearchContent, log]);

  const replaceMatchAt = useCallback(
    async (path: string, match: ContentMatch) => {
      const current = stateRef.current;
      if (!current.project) return;
      const options: SearchOptions = { ...current.searchOptions, query: current.searchQuery };
      const content = await resolveSearchContent(current.project.id, path);
      if (content === null) return;

      const outcome = replaceMatchInContent(content, match, options, current.searchReplacement);
      if ('error' in outcome) {
        dispatch({ type: 'status', message: outcome.error });
        return;
      }

      const tab = stateRef.current.tabs.find((t) => t.path === path);
      if (tab && !tab.loading) {
        // In-memory buffer — stays dirty, nothing is persisted behind the user's back.
        dispatch({ type: 'tab-content', path, content: outcome.content });
      } else {
        const result = await repos.files.writeFile(current.project.id, path, outcome.content);
        if (!result.ok) {
          dispatch({ type: 'status', message: result.error });
          return;
        }
      }
      log(`Replaced 1 occurrence in ${path}.`);
      await runSearch(); // refresh the remaining matches
    },
    [repos.files, resolveSearchContent, runSearch, log]
  );

  const replaceAll = useCallback(async () => {
    const current = stateRef.current;
    if (!current.project || current.searchResults.length === 0) return 0;
    const options: SearchOptions = { ...current.searchOptions, query: current.searchQuery };

    // Compute every replacement FIRST (validate-then-write): a failure anywhere
    // aborts before any file changes.
    type Planned = { path: string; content: string; count: number; isOpenTab: boolean };
    const planned: Planned[] = [];
    let totalReplacements = 0;

    for (const group of current.searchResults) {
      // eslint-disable-next-line no-await-in-loop -- deterministic ordering
      const content = await resolveSearchContent(current.project.id, group.path);
      if (content === null) continue;
      const outcome = replaceAllInContent(content, options, current.searchReplacement);
      if ('error' in outcome) continue;
      if (outcome.replacements === 0) continue;
      const isOpenTab = current.tabs.some((t) => t.path === group.path && !t.loading);
      planned.push({
        path: group.path,
        content: outcome.content,
        count: outcome.replacements,
        isOpenTab,
      });
      totalReplacements += outcome.replacements;
    }

    for (const item of planned) {
      // eslint-disable-next-line no-await-in-loop -- sequential writes
      if (item.isOpenTab) {
        dispatch({ type: 'tab-content', path: item.path, content: item.content });
      } else {
        // eslint-disable-next-line no-await-in-loop
        const result = await repos.files.writeFile(current.project.id, item.path, item.content);
        if (!result.ok) {
          dispatch({ type: 'status', message: result.error });
        }
      }
    }

    const files = await repos.files.listFiles(current.project.id);
    dispatch({ type: 'files-refreshed', files });
    log(
      `Replace All “${options.query}” → ${totalReplacements} replacement${totalReplacements === 1 ? '' : 's'} across ${planned.length} file${planned.length === 1 ? '' : 's'}.`
    );
    await runSearch();
    return totalReplacements;
  }, [repos.files, resolveSearchContent, runSearch, log]);

  const revealInExplorer = useCallback(() => {
    dispatch({ type: 'toggle-sidebar' });
    if (!stateRef.current.sidebarVisible) return;
  }, []);

  // ── Boot ───────────────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const projects = await repos.projects.listProjects();
        if (cancelled) return;
        dispatch({ type: 'ready', projects });

        const saved = await workspaceRepo.load('workbench-layout');
        if (saved && !cancelled) {
          dispatch({
            type: 'hydrate-workspace',
            layout: {
              sidebarVisible: saved.sidebarVisible ?? true,
              panelVisible: saved.panelVisible ?? false,
              panelTab: saved.panelTab ?? 'output',
              statusbarVisible: saved.statusbarVisible ?? true,
              expandedDirs: Object.fromEntries((saved.expandedDirs ?? []).map((d) => [d, true])),
              selectedPaths: saved.selectedPaths ?? [],
              sidebarWidth: saved.sidebarWidth ?? 248,
              panelHeight: saved.panelHeight ?? 220,
            },
          });
        }

        // Restore the persisted workspace; fall back to the most recent project.
        const targetId =
          saved?.activeProjectId && projects.some((p) => p.id === saved.activeProjectId)
            ? saved.activeProjectId
            : (projects[0]?.id ?? null);
        if (!targetId || cancelled) return;

        const project = await repos.projects.getProject(targetId);
        if (!project || cancelled) return;
        const files = await repos.files.listFiles(project.id);
        dispatch({ type: 'project-opened', project, files });
        log(`Opened project "${project.name}" (${files.length} files).`);

        // ── Tab restoration ────────────────────────────────────────────────
        const persisted = saved?.tabs ?? [];
        if (persisted.length === 0) return;
        const filePaths = new Set(files.map((f) => f.path));
        const missing: string[] = [];
        let restoredActive: string | null = null;
        for (const pt of persisted) {
          if (cancelled) return;
          if (!filePaths.has(pt.path)) {
            missing.push(pt.path);
            continue;
          }
          // eslint-disable-next-line no-await-in-loop
          const file = await repos.files.readFile(project.id, pt.path);
          if (!file) {
            missing.push(pt.path);
            continue;
          }
          // Hot-exit: restore the unsaved buffer when it survived persistence.
          const dirtyContent =
            typeof pt.dirtyContent === 'string' ? pt.dirtyContent : undefined;
          dispatch({
            type: 'tab-opened',
            tab: {
              path: pt.path,
              content: dirtyContent ?? file.content,
              savedContent: file.content,
              loading: false,
              pinned: pt.pinned,
            },
            focus: false,
          });
          if (pt.cursorLine || pt.cursorColumn || pt.scrollTop) {
            dispatch({
              type: 'tab-editor-state',
              path: pt.path,
              editor: {
                cursorLine: pt.cursorLine ?? 1,
                cursorColumn: pt.cursorColumn ?? 1,
                scrollTop: pt.scrollTop ?? 0,
              },
            });
          }
          restoredActive = restoredActive ?? pt.path;
        }
        if (cancelled) return;

        // Active tab preference wins when it survived.
        const preferredActive =
          saved?.activePath && filePaths.has(saved.activePath) ? saved.activePath : restoredActive;
        if (preferredActive) dispatch({ type: 'active-tab', path: preferredActive });

        if (missing.length > 0) {
          dispatch({
            type: 'status',
            message: `${missing.length} previously open file${missing.length === 1 ? ' was' : 's were'} no longer found and ${missing.length === 1 ? 'was' : 'were'} removed from the workspace.`,
          });
          log(`Skipped missing files during restore: ${missing.join(', ')}`);
        }
      } catch (err) {
        if (!cancelled) {
          dispatch({
            type: 'error',
            message: err instanceof Error ? err.message : 'R1 Studio could not open local storage.',
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- boot once
  }, []);

  // ── Persist workspace (debounced) ──────────────────────────────────────────
  useEffect(() => {
    if (!state.ready) return;
    const handle = window.setTimeout(() => {
      // Hot-exit budget: persist unsaved buffers only while they stay small
      // enough to keep the settings row cheap to load on every boot.
      const DIRTY_BUDGET_BYTES = 256 * 1024;
      let budget = DIRTY_BUDGET_BYTES;
      const tabs = state.tabs.map((t) => {
        const meta = state.tabEditors[t.path];
        const dirty = t.content !== t.savedContent;
        let dirtyContent: string | undefined;
        if (dirty && t.content.length <= budget) {
          dirtyContent = t.content;
          budget -= t.content.length;
        }
        return {
          path: t.path,
          pinned: t.pinned,
          cursorLine: meta?.cursorLine,
          cursorColumn: meta?.cursorColumn,
          scrollTop: meta?.scrollTop,
          dirtyContent,
        };
      });

      void workspaceRepo.save('workbench-layout', {
        activeProjectId: state.project?.id ?? null,
        openTabs: tabs.map((t) => t.path),
        activePath: state.activePath,
        sidebarVisible: state.sidebarVisible,
        panelVisible: state.panelVisible,
        panelTab: state.panelTab,
        statusbarVisible: state.statusbarVisible,
        expandedDirs: Object.entries(state.expandedDirs)
          .filter(([, v]) => v)
          .map(([k]) => k),
        selectedPaths: state.selectedPaths,
        tabs,
        sidebarWidth: state.sidebarWidth,
        panelHeight: state.panelHeight,
      });
    }, 400);
    return () => window.clearTimeout(handle);
  }, [
    state.ready,
    state.project,
    state.tabs,
    state.activePath,
    state.tabEditors,
    state.sidebarVisible,
    state.sidebarWidth,
    state.panelVisible,
    state.panelHeight,
    state.panelTab,
    state.statusbarVisible,
    state.expandedDirs,
    state.selectedPaths,
    workspaceRepo,
  ]);

  const api = useMemo<WorkbenchApi>(
    () => ({
      state,
      dispatch,
      refreshProjects,
      openProject,
      createProject,
      renameProject,
      deleteProject,
      updateProjectDescription,
      openFile,
      updateContent,
      saveFile,
      saveAll,
      closeTab,
      closeAllTabs,
      requestCloseTab,
      resolveCloseDirty,
      createEntry,
      renameEntry,
      duplicateFile,
      deleteEntries,
      moveEntry,
      setTabEditorState,
      runSearch,
      clearSearch,
      replaceMatchAt,
      replaceAll,
      revealInExplorer,
      log,
      repos,
    }),
    [
      state,
      refreshProjects,
      openProject,
      createProject,
      renameProject,
      deleteProject,
      updateProjectDescription,
      openFile,
      updateContent,
      saveFile,
      saveAll,
      closeTab,
      closeAllTabs,
      requestCloseTab,
      resolveCloseDirty,
      createEntry,
      renameEntry,
      duplicateFile,
      deleteEntries,
      moveEntry,
      setTabEditorState,
      runSearch,
      clearSearch,
      replaceMatchAt,
      replaceAll,
      revealInExplorer,
      log,
      repos,
    ]
  );

  return <WorkbenchContext.Provider value={api}>{children}</WorkbenchContext.Provider>;
}

export function useWorkbench(): WorkbenchApi {
  const ctx = useContext(WorkbenchContext);
  if (!ctx) throw new Error('useWorkbench must be used inside <WorkbenchProvider>.');
  return ctx;
}
