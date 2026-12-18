'use client';

/**
 * Work Mode — Files panel: project tree, file CRUD, and a minimal text
 * editor. This is a file sidebar, not an IDE: no tabs, no minimap, no
 * terminal, no build output.
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ConfirmDialog, useConfirm } from '@/components/ui/useConfirm';
import { useI18n } from '@/lib/i18n/provider';
import { cn } from '@/lib/utils';
import type { TreeNode } from '@/features/work/types';
import {
  createWorkFile,
  createWorkFolder,
  deleteWorkFile,
  fetchTree,
  moveWorkFile,
  readWorkFile,
  updateWorkFile,
} from '@/features/work/api';

function iconFor(path: string, open: boolean): React.ReactNode {
  if (path.endsWith('/')) return open ? <FolderOpen className="h-3.5 w-3.5" /> : <Folder className="h-3.5 w-3.5" />;
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico'].includes(ext)) {
    return <ImageIcon className="h-3.5 w-3.5" />;
  }
  if (['html', 'css', 'js', 'mjs', 'json'].includes(ext)) {
    return <FileCode2 className="h-3.5 w-3.5" />;
  }
  return <FileText className="h-3.5 w-3.5" />;
}

interface Props {
  projectId: string;
  tree: TreeNode[];
  onTree: (tree: TreeNode[]) => void;
  onFilesChanged: () => void;
}

export function FilesPanel({ projectId, tree, onTree, onFilesChanged }: Props) {
  const { t } = useI18n();
  const { open, dialogProps, confirm, close } = useConfirm();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(['']));
  const [openPath, setOpenPath] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState<'file' | 'folder' | null>(null);
  const [newName, setNewName] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const res = await fetchTree(projectId);
    if (res.tree) {
      onTree(res.tree);
      onFilesChanged();
    }
  }, [projectId, onTree, onFilesChanged]);

  useEffect(() => {
    setOpenPath(null);
    setContent('');
    setDirty(false);
    setError(null);
    setExpanded(new Set(['']));
  }, [projectId]);

  const confirmDiscard = useCallback(
    (next: () => void) => {
      if (dirty && openPath) {
        confirm({
          title: t('work.discardTitle'),
          message: t('work.discardConfirm'),
          confirmLabel: t('common.delete'),
          destructive: true,
          onConfirm: next,
        });
        return;
      }
      next();
    },
    [dirty, openPath, confirm, t],
  );

  const openFile = useCallback(
    async (path: string) => {
      confirmDiscard(async () => {
        setLoading(true);
        setError(null);
        const res = await readWorkFile(projectId, path);
        setLoading(false);
        if (res.error) {
          setError(res.error.message);
          return;
        }
        setOpenPath(path);
        setContent(res.content ?? '');
        setDirty(false);
      });
    },
    [projectId, confirmDiscard],
  );

  const saveFile = useCallback(async () => {
    if (!openPath) return;
    setSaving(true);
    setError(null);
    const res = await updateWorkFile(projectId, openPath, content);
    setSaving(false);
    if (res.error) {
      setError(res.error.message);
      return;
    }
    setDirty(false);
    void refresh();
  }, [projectId, openPath, content, refresh]);

  const submitCreate = useCallback(async () => {
    const name = newName.trim().replace(/^\/+|\/+$/g, '');
    if (!name || !creating) return;
    setError(null);
    const res =
      creating === 'file' ? await createWorkFile(projectId, name, '') : await createWorkFolder(projectId, name);
    if (res.error) {
      setError(res.error.message);
      return;
    }
    setCreating(null);
    setNewName('');
    await refresh();
    if (creating === 'file') void openFile(name);
  }, [newName, creating, projectId, refresh, openFile]);

  const submitRename = useCallback(
    async (from: string) => {
      const to = renameValue.trim().replace(/^\/+|\/+$/g, '');
      if (!to || to === from) {
        setRenaming(null);
        return;
      }
      setError(null);
      const res = await moveWorkFile(projectId, from, to);
      if (res.error) {
        setError(res.error.message);
        return;
      }
      setRenaming(null);
      if (openPath === from) setOpenPath(to);
      await refresh();
    },
    [renameValue, projectId, openPath, refresh]
  );

  const submitDelete = useCallback(
    async (path: string) => {
      setError(null);
      const res = await deleteWorkFile(projectId, path);
      if (res.error) {
        setError(res.error.message);
        return;
      }
      setConfirmDelete(null);
      if (openPath === path) {
        setOpenPath(null);
        setContent('');
        setDirty(false);
      }
      await refresh();
    },
    [projectId, openPath, refresh]
  );

  const toggleDir = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const renderNode = (node: TreeNode, depth: number): React.ReactNode => {
    const isDir = node.type === 'dir';
    const isOpen = isDir ? expanded.has(node.path) : openPath === node.path;
    return (
      <li key={node.path || node.name}>
        <div
          className={cn(
            'group flex items-center gap-1.5 rounded-md px-1.5 py-1.5 text-[13px]',
            !isDir && isOpen
              ? 'bg-[var(--color-accent)] font-medium text-[var(--color-on-accent)]'
              : 'text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)]'
          )}
          style={{ paddingLeft: `${depth * 12 + 6}px` }}
        >
          {isDir && (
            <button
              type="button"
              onClick={() => toggleDir(node.path)}
              aria-label={isOpen ? `Collapse ${node.name}` : `Expand ${node.name}`}
              className="flex h-4 w-4 shrink-0 items-center justify-center"
            >
              {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => (isDir ? toggleDir(node.path) : void openFile(node.path))}
            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
            title={node.path}
          >
            <span className="shrink-0 opacity-70">{iconFor(node.path, isOpen)}</span>
            <span className="truncate">{node.name}</span>
            {!isDir && openPath === node.path && dirty && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-warning)]" title="Unsaved changes" />}
          </button>
          {!isDir && (
            <span className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
              <button
                type="button"
                aria-label={`Rename ${node.name}`}
                onClick={() => {
                  setRenaming(node.path);
                  setRenameValue(node.path);
                }}
                className="rounded p-1 hover:bg-[var(--color-overlay-hover)]"
              >
                <Pencil className="h-3 w-3" />
              </button>
              <button
                type="button"
                aria-label={`Delete ${node.name}`}
                onClick={() => setConfirmDelete(node.path)}
                className="rounded p-1 hover:bg-[var(--color-overlay-hover)] hover:text-[var(--color-text-error)]"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </span>
          )}
        </div>
        {renaming === node.path && (
          <div className="flex gap-1.5 px-2 py-1" style={{ marginLeft: `${depth * 12 + 6}px` }}>
            <Input
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void submitRename(node.path);
                if (e.key === 'Escape') setRenaming(null);
              }}
              className="h-7 text-xs"
              aria-label="New path"
            />
            <Button size="sm" className="h-7 px-2" onClick={() => void submitRename(node.path)} aria-label="Confirm rename">
              <Check className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
        {confirmDelete === node.path && (
          <div
            className="mx-2 mb-1 rounded-md border border-[var(--color-border-error)] bg-[var(--color-error-muted)] px-2 py-1.5 text-xs"
            style={{ marginLeft: `${depth * 12 + 6}px` }}
          >
            <p className="text-[var(--color-on-error-muted)]">Delete {node.name}?</p>
            <div className="mt-1.5 flex gap-1.5">
              <Button size="sm" variant="destructive" className="h-6 px-2 text-[11px]" onClick={() => void submitDelete(node.path)}>
                Delete
              </Button>
              <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => setConfirmDelete(null)}>
                Keep
              </Button>
            </div>
          </div>
        )}
        {isDir && isOpen && node.children && node.children.length > 0 && (
          <ul>{node.children.map((c) => renderNode(c, depth + 1))}</ul>
        )}
      </li>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between px-3 py-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-secondary)]">Files</h3>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => {
              setCreating('file');
              setNewName('');
            }}
            aria-label="New file"
            title="New file"
            className="rounded-md p-1.5 text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)]"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setCreating('folder');
              setNewName('');
            }}
            aria-label="New folder"
            title="New folder"
            className="rounded-md p-1.5 text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)]"
          >
            <FolderPlus className="h-4 w-4" />
          </button>
        </div>
      </div>

      {creating && (
        <div className="flex shrink-0 gap-1.5 px-3 pb-2">
          <Input
            autoFocus
            placeholder={creating === 'file' ? 'index.html' : 'pages'}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submitCreate();
              if (e.key === 'Escape') setCreating(null);
            }}
            className="h-8 text-xs"
            aria-label={creating === 'file' ? 'New file path' : 'New folder path'}
          />
          <Button size="sm" onClick={() => void submitCreate()} aria-label="Create">
            <Check className="h-4 w-4" />
          </Button>
        </div>
      )}

      {error && (
        <p role="alert" className="mx-3 mb-2 shrink-0 rounded-md bg-[var(--color-error-muted)] px-2 py-1.5 text-[11px] text-[var(--color-on-error-muted)]">
          {error}
        </p>
      )}

      <ul className="work-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {tree.length === 0 && (
          <li className="px-2 py-4 text-center text-xs text-[var(--color-text-secondary)]">
            No files yet — create one above or ask the agent to build the project.
          </li>
        )}
        {tree.map((n) => renderNode(n, 0))}
      </ul>

      {openPath && (
        <div className="flex max-h-[45%] min-h-0 shrink-0 flex-col border-t border-[var(--color-border)]">
          <div className="flex shrink-0 items-center gap-2 px-3 py-1.5">
            <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-[var(--color-text-secondary)]">{openPath}</span>
            <button
              type="button"
              onClick={saveFile}
              disabled={!dirty || saving}
              className="rounded-md px-2 py-1 text-[11px] font-semibold text-[var(--color-text-accent)] disabled:opacity-40"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => confirmDiscard(() => { setOpenPath(null); setContent(''); setDirty(false); })}
              aria-label="Close file"
              className="rounded p-1 text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {loading ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--color-text-secondary)]" />
            </div>
          ) : (
            <textarea
              value={content}
              onChange={(e) => {
                setContent(e.target.value);
                setDirty(true);
              }}
              spellCheck={false}
              aria-label={`Edit ${openPath}`}
              className="work-scroll min-h-0 flex-1 resize-none bg-[var(--color-background-surface)] px-3 py-2 font-mono text-xs leading-relaxed text-[var(--color-text-primary)] focus:outline-none"
            />
          )}
        </div>
      )}

      <ConfirmDialog {...dialogProps} open={open} onCancel={close} />
    </div>
  );
}
