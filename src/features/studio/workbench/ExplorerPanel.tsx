'use client';

/**
 * R1 Studio — file explorer.
 *
 * Renders the persisted project filesystem from the flat StudioFileMeta list
 * (folders are synthesized by buildTree; empty folders materialize through a
 * `.keep` marker written by the store).
 *
 * Phase-2 surface: drag & drop moves (file→folder, folder→folder, → root),
 * F2 rename / Delete keys on the selection, Copy Path, Duplicate — every
 * action flows through the repository; nothing is visual-only.
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileCode,
  FileJson,
  FileText,
  Folder,
  FolderOpen,
} from 'lucide-react';
import { useWorkbench } from './store';
import { buildTree, extOf } from '@/features/studio/storage/path-utils';
import type { TreeNode } from '@/features/studio/types';
import { isFolderMarker } from './fs-ops';

const DND_MIME = 'application/x-r1-studio-entry';

function iconFor(name: string): React.ComponentType<{ className?: string }> {
  const ext = extOf(name);
  switch (ext) {
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'ts':
    case 'tsx':
      return FileCode;
    case 'json':
      return FileJson;
    default:
      return FileText;
  }
}

/** Strip synthetic .keep markers from the rendered tree (recursively). */
function pruneKeepMarkers(nodes: TreeNode[]): TreeNode[] {
  return nodes
    .filter((n) => n.name !== '.keep')
    .map((n) => (n.children ? { ...n, children: pruneKeepMarkers(n.children) } : n));
}

function parentDirOf(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx === -1 ? '' : path.slice(0, idx);
}

interface MenuState {
  path: string;
  x: number;
  y: number;
}

export function ExplorerPanel() {
  const {
    state,
    dispatch,
    openFile,
    moveEntry,
    deleteEntries,
  } = useWorkbench();
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  // Latest-action refs keep drag handlers stable across renders.
  const moveRef = useRef(moveEntry);
  moveRef.current = moveEntry;

  const tree = useMemo(
    () => pruneKeepMarkers(buildTree(state.files.map((f) => f.path))),
    [state.files]
  );

  if (!state.project) {
    return (
      <div className="p-4 text-[12px] leading-relaxed text-slate-400">
        No project open. Use{' '}
        <button
          className="text-blue-400 underline-offset-2 hover:underline"
          onClick={() => dispatch({ type: 'dialog', dialog: { kind: 'new-project' } })}
        >
          File → New Project…
        </button>{' '}
        to start.
      </div>
    );
  }

  const selectedDir = (): string => {
    if (state.selectedPaths.length > 0) {
      const p = state.selectedPaths[0];
      if (isFolderMarker(p)) return p.slice(0, -'/.keep'.length);
      return parentDirOf(p);
    }
    return '';
  };

  const openContextMenu = (e: React.MouseEvent, path: string) => {
    e.preventDefault();
    e.stopPropagation();
    dispatch({ type: 'select', paths: [path] });
    setMenu({ path, x: e.clientX, y: e.clientY });
  };

  // ── Drag & drop ────────────────────────────────────────────────────────────

  const onRowDragStart = (e: React.DragEvent, path: string) => {
    e.stopPropagation();
    e.dataTransfer.setData(DND_MIME, path);
    e.dataTransfer.effectAllowed = 'move';
  };

  const onDirDragOver = (e: React.DragEvent, dirPath: string) => {
    if (!e.dataTransfer.types.includes(DND_MIME)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    setDropTarget(dirPath);
  };

  const onDrop = (e: React.DragEvent, dirPath: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDropTarget(null);
    const source = e.dataTransfer.getData(DND_MIME);
    if (!source) return;
    void moveRef.current(source, dirPath);
  };

  /** F2 / Delete on the current Explorer selection. */
  const onTreeKeyDown = (e: React.KeyboardEvent) => {
    const selected = state.selectedPaths[0];
    if (!selected || menu !== null) return;
    if (e.key === 'F2') {
      e.preventDefault();
      dispatch({ type: 'dialog', dialog: { kind: 'rename', path: selected } });
    } else if (e.key === 'Delete') {
      e.preventDefault();
      void deleteEntries([selected]);
    }
  };

  const renderNode = (node: TreeNode, depth: number): React.ReactNode => {
    const indent = { paddingLeft: `${8 + depth * 12}px` };

    if (node.type === 'dir') {
      const expanded = state.expandedDirs[node.path] ?? false;
      const isDropTarget = dropTarget === node.path;
      return (
        <React.Fragment key={node.path}>
          <div
            role="treeitem"
            aria-expanded={expanded}
            aria-selected={state.selectedPaths.includes(`${node.path}/.keep`)}
            tabIndex={0}
            style={indent}
            onClick={() => dispatch({ type: 'toggle-dir', path: node.path })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                dispatch({ type: 'toggle-dir', path: node.path });
              }
            }}
            onContextMenu={(e) => openContextMenu(e, `${node.path}/.keep`)}
            draggable
            onDragStart={(e) => onRowDragStart(e, `${node.path}/.keep`)}
            onDragEnd={() => setDropTarget(null)}
            onDragOver={(e) => onDirDragOver(e, node.path)}
            onDragLeave={() => setDropTarget((cur) => (cur === node.path ? null : cur))}
            onDrop={(e) => onDrop(e, node.path)}
            className={
              isDropTarget
                ? 'flex h-[24px] cursor-pointer items-center gap-1 bg-[#24406b] pr-2 text-slate-100 outline outline-1 outline-blue-500'
                : 'flex h-[24px] cursor-pointer items-center gap-1 pr-2 text-slate-300 hover:bg-[#2a313d]'
            }
          >
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            )}
            {expanded ? (
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            ) : (
              <Folder className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            )}
            <span className="truncate text-[12px]">{node.name}</span>
          </div>
          {expanded && node.children?.map((child) => renderNode(child, depth + 1))}
        </React.Fragment>
      );
    }

    const active = state.activePath === node.path;
    const tab = state.tabs.find((t) => t.path === node.path);
    const dirty = tab !== undefined && tab.content !== tab.savedContent;
    const Icon = iconFor(node.name);

    return (
      <div
        key={node.path}
        role="treeitem"
        aria-selected={state.selectedPaths.includes(node.path)}
        tabIndex={0}
        style={indent}
        onClick={() => {
          dispatch({ type: 'select', paths: [node.path] });
          void openFile(node.path);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void openFile(node.path);
        }}
        onContextMenu={(e) => openContextMenu(e, node.path)}
        draggable
        onDragStart={(e) => onRowDragStart(e, node.path)}
        onDragEnd={() => setDropTarget(null)}
        className={
          active
            ? 'flex h-[24px] cursor-pointer items-center gap-1.5 bg-[#2f3a4d] pr-2 text-slate-100'
            : 'flex h-[24px] cursor-pointer items-center gap-1.5 pr-2 text-slate-300 hover:bg-[#2a313d]'
        }
      >
        <Icon className="h-3.5 w-3.5 shrink-0 text-slate-500" />
        <span className="truncate text-[12px]">{node.name}</span>
        {dirty && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-slate-300" />}
      </div>
    );
  };

  return (
    <div className="flex h-full flex-col" onClick={() => setMenu(null)}>
      <div className="flex h-[35px] shrink-0 items-center justify-between border-b border-[#242b36] px-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Explorer
        </span>
        <button
          title="Project settings"
          onClick={() => dispatch({ type: 'dialog', dialog: { kind: 'project-settings' } })}
          className="max-w-[140px] truncate rounded px-1.5 py-0.5 text-[11px] text-slate-500 hover:bg-[#2a313d] hover:text-slate-300"
        >
          {state.project.name}
        </button>
      </div>

      {/* Root drop zone + tree */}
      <div
        role="tree"
        aria-label="Project files"
        tabIndex={0}
        className={
          dropTarget === ''
            ? 'min-h-0 flex-1 overflow-y-auto bg-[#20304a] py-1 outline outline-1 -outline-offset-2 outline-blue-500'
            : 'min-h-0 flex-1 overflow-y-auto py-1'
        }
        onDragOver={(e) => onDirDragOver(e, '')}
        onDragLeave={() => setDropTarget((cur) => (cur === '' ? null : cur))}
        onDrop={(e) => onDrop(e, '')}
        onKeyDown={onTreeKeyDown}
      >
        {tree.length === 0 ? (
          <div className="space-y-2 px-4 py-6 text-center">
            <p className="text-[12px] text-slate-500">Empty project.</p>
            <button
              onClick={() => dispatch({ type: 'dialog', dialog: { kind: 'new-file', parentDir: '' } })}
              className="rounded-md border border-[#333c4a] px-2.5 py-1.5 text-[11px] text-slate-300 hover:border-blue-500/60 hover:text-white"
            >
              Create first file
            </button>
          </div>
        ) : (
          tree.map((node) => renderNode(node, 0))
        )}
      </div>

      {menu !== null && (
        <ExplorerContextMenu menu={menu} onClose={() => setMenu(null)} />
      )}
    </div>
  );
}

function ExplorerContextMenu({ menu, onClose }: { menu: MenuState; onClose: () => void }) {
  const { state, dispatch, openFile, duplicateFile, deleteEntries } = useWorkbench();

  React.useEffect(() => {
    const onDown = () => onClose();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const isFolder = isFolderMarker(menu.path);
  const folderPath = isFolder ? menu.path.slice(0, -'/.keep'.length) : '';
  const label = isFolder
    ? folderPath.split('/').pop() || 'folder'
    : menu.path.split('/').pop() || menu.path;

  const act = (fn: () => void) => {
    onClose();
    fn();
  };

  const itemClass = (danger = false) =>
    danger
      ? 'block w-full px-3 py-[5px] text-left text-[12px] text-red-400 hover:bg-red-500/15'
      : 'block w-full px-3 py-[5px] text-left text-[12px] text-slate-200 hover:bg-blue-600/90 hover:text-white';

  const copyPath = () => {
    const display = isFolder ? folderPath : menu.path;
    void navigator.clipboard?.writeText(display).then(
      () => dispatch({ type: 'status', message: `Copied path: ${display}` }),
      () => dispatch({ type: 'status', message: 'Clipboard unavailable.' })
    );
  };

  const dirForChildren = isFolder ? folderPath : parentDirOf(menu.path);

  return (
    <div
      role="menu"
      className="fixed z-50 min-w-[190px] rounded-md border border-[#333c4a] bg-[#222835] py-1 shadow-xl shadow-black/40"
      style={{
        left: Math.min(menu.x, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 210),
        top: Math.min(menu.y, (typeof window !== 'undefined' ? window.innerHeight : 800) - 280),
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {!isFolder && (
        <button role="menuitem" className={itemClass()} onClick={() => act(() => void openFile(menu.path))}>
          Open
        </button>
      )}
      {!isFolder && (
        <button
          role="menuitem"
          className={itemClass()}
          onClick={() => act(() => void duplicateFile(menu.path))}
        >
          Duplicate
        </button>
      )}
      <button
        role="menuitem"
        className={itemClass()}
        onClick={() => act(() => dispatch({ type: 'dialog', dialog: { kind: 'new-file', parentDir: dirForChildren } }))}
      >
        New File…
      </button>
      <button
        role="menuitem"
        className={itemClass()}
        onClick={() => act(() => dispatch({ type: 'dialog', dialog: { kind: 'new-folder', parentDir: dirForChildren } }))}
      >
        New Folder…
      </button>
      <div className="my-1 border-t border-[#333c4a]" />
      <button
        role="menuitem"
        className={itemClass()}
        onClick={() => act(() => dispatch({ type: 'dialog', dialog: { kind: 'rename', path: menu.path } }))}
      >
        Rename “{label}”… <span className="ml-2 text-[10px] text-slate-500">F2</span>
      </button>
      <button role="menuitem" className={itemClass()} onClick={() => act(copyPath)}>
        Copy Path
      </button>
      <div className="my-1 border-t border-[#333c4a]" />
      <button
        role="menuitem"
        className={itemClass(true)}
        onClick={() => act(() => void deleteEntries([menu.path]))}
      >
        {isFolder ? 'Delete Folder' : 'Delete'}{' '}
        <span className="ml-2 text-[10px] text-slate-500">Del</span>
      </button>
    </div>
  );
}
