'use client';

/**
 * R1 Studio — modal dialogs.
 *
 * Small, keyboard-accessible prompts used by commands (new file/folder,
 * rename, go-to-line, new project) plus informational dialogs (welcome,
 * shortcuts, about). Every dialog is real: Enter confirms, Escape cancels.
 */

import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useWorkbench } from './store';

export function Dialogs() {
  const { state, dispatch } = useWorkbench();
  const close = () => dispatch({ type: 'dialog', dialog: null });

  if (state.dialog?.kind === 'shortcuts') {
    return <ShortcutsDialog onClose={close} />;
  }
  if (state.dialog?.kind === 'about') {
    return <AboutDialog onClose={close} />;
  }
  if (state.dialog?.kind === 'welcome') {
    return <WelcomeDialog onClose={close} />;
  }
  if (state.dialog?.kind === 'close-dirty') {
    return <CloseDirtyDialog paths={state.dialog.paths} onClose={close} />;
  }
  if (state.dialog?.kind === 'delete') {
    return <DeleteConfirmDialog paths={state.dialog.paths} onClose={close} />;
  }
  if (state.dialog?.kind === 'project-settings') {
    return <ProjectSettingsDialog onClose={close} />;
  }

  const input = state.dialog;
  if (!input) return null;

  return (
    <InputDialog
      key={input.kind + ('path' in input ? input.path : '') + ('parentDir' in input ? input.parentDir : '')}
      request={input}
      onClose={close}
    />
  );
}

type InputRequest = Exclude<
  NonNullable<import('./store').WorkbenchState['dialog']>,
  { kind: 'close-dirty'; paths: string[] }
  | { kind: 'delete'; paths: string[] }
  | { kind: 'about' }
  | { kind: 'welcome' }
  | { kind: 'shortcuts' }
  | { kind: 'project-settings' }
>;

function InputDialog({ request, onClose }: { request: InputRequest; onClose: () => void }) {
  const { createEntry, renameEntry, createProject, state } = useWorkbench();
  const [value, setValue] = useState(() => {
    switch (request.kind) {
      case 'rename': {
        const base = request.path.split('/').pop() ?? '';
        return base === '.keep' ? '' : base;
      }
      case 'go-to-line':
        return String(state.cursor.line);
      default:
        return '';
    }
  });
  const [template, setTemplate] = useState<'starter' | 'blank'>('starter');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const title =
    request.kind === 'new-file'
      ? `New file${request.parentDir ? ` in ${request.parentDir}/` : ''}`
      : request.kind === 'new-folder'
        ? `New folder${request.parentDir ? ` in ${request.parentDir}/` : ''}`
        : request.kind === 'rename'
          ? `Rename “${request.path.split('/').pop()}”`
          : request.kind === 'go-to-line'
            ? 'Go to line'
            : 'New project';

  const submit = async () => {
    const v = value.trim();
    if (!v) return;
    let ok = true;
    if (request.kind === 'new-file') ok = await createEntry(request.parentDir, v, 'file');
    else if (request.kind === 'new-folder') ok = await createEntry(request.parentDir, v, 'folder');
    else if (request.kind === 'rename') ok = await renameEntry(request.path, v);
    else if (request.kind === 'go-to-line') {
      const line = Math.max(1, parseInt(v, 10) || 1);
      window.dispatchEvent(new CustomEvent('studio:goto-line', { detail: line }));
    } else if (request.kind === 'new-project') {
      await createProject(v, template);
    }
    if (ok !== false) onClose();
  };

  return (
    <Modal title={title} onClose={onClose} width={request.kind === 'new-project' ? 420 : 380}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={
            request.kind === 'new-project'
              ? 'My project'
              : request.kind === 'go-to-line'
                ? 'Line number'
                : 'Name…'
          }
          className="h-9 w-full rounded-md border border-[#3b4553] bg-[#161b24] px-3 text-[13px] text-slate-100 outline-none focus:border-blue-500"
        />
        {request.kind === 'new-project' && (
          <div className="mt-3 flex gap-2">
            {(['starter', 'blank'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTemplate(t)}
                className={
                  template === t
                    ? 'flex-1 rounded-md border border-blue-500 bg-blue-500/15 px-3 py-2 text-left text-[12px] text-slate-100'
                    : 'flex-1 rounded-md border border-[#333c4a] px-3 py-2 text-left text-[12px] text-slate-400 hover:border-slate-500'
                }
              >
                <span className="block font-semibold capitalize">{t}</span>
                <span className="text-[11px] text-slate-500">
                  {t === 'starter' ? 'HTML + CSS + JS demo page' : 'Single empty index.html'}
                </span>
              </button>
            ))}
          </div>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#333c4a] px-3 py-1.5 text-[12px] text-slate-300 hover:bg-[#2a313d]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!value.trim()}
            className="rounded-md bg-blue-600 px-3 py-1.5 text-[12px] font-semibold text-white disabled:opacity-40"
          >
            {request.kind === 'go-to-line' ? 'Go' : 'Create'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const rows: Array<[string, string]> = [
    ['Command Palette', 'Ctrl+Shift+P'],
    ['Quick Open File', 'Ctrl+P'],
    ['Save', 'Ctrl+S'],
    ['Close Editor', 'Ctrl+W'],
    ['Find in File', 'Ctrl+F'],
    ['Select All', 'Ctrl+A'],
    ['Toggle Explorer', 'Ctrl+B'],
    ['Toggle Terminal Panel', 'Ctrl+`'],
    ['Show Problems', 'Ctrl+Shift+M'],
    ['Show Output', 'Ctrl+Shift+U'],
    ['Go to Line', 'Ctrl+G'],
  ];
  return (
    <Modal title="Keyboard Shortcuts" onClose={onClose} width={420}>
      <div className="space-y-1.5">
        {rows.map(([label, keys]) => (
          <div key={label} className="flex items-center justify-between text-[12px]">
            <span className="text-slate-300">{label}</span>
            <kbd className="rounded border border-[#3b4553] bg-[#161b24] px-2 py-0.5 font-mono text-[11px] text-slate-300">
              {keys}
            </kbd>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-slate-500">macOS: use ⌘ in place of Ctrl.</p>
    </Modal>
  );
}

function AboutDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="About R1 Studio" onClose={onClose} width={380}>
      <div className="flex items-center gap-3">
        <span className="inline-block h-10 w-10 rounded-lg bg-blue-500" aria-hidden />
        <div>
          <p className="text-[14px] font-semibold text-slate-100">R1 Studio</p>
          <p className="text-[12px] text-slate-400">The R1 University workbench — Phase 1</p>
        </div>
      </div>
      <p className="mt-3 text-[12px] leading-relaxed text-slate-500">
        A local-first IDE: your project source lives in your browser and never leaves the device
        unless you publish. Built by R1 — not affiliated with any other editor.
      </p>
    </Modal>
  );
}

function WelcomeDialog({ onClose }: { onClose: () => void }) {
  const { state, dispatch } = useWorkbench();
  return (
    <Modal title="Welcome to R1 Studio" onClose={onClose} width={440}>
      <ul className="space-y-2 text-[12.5px] leading-relaxed text-slate-300">
        <li>• Create a project from <strong>File → New Project…</strong></li>
        <li>• Open files with <strong>Ctrl+P</strong>, run commands with <strong>Ctrl+Shift+P</strong>.</li>
        <li>• Everything is stored locally on this device.</li>
        {!state.project && (
          <li className="pt-1">
            <button
              onClick={() => {
                onClose();
                dispatch({ type: 'dialog', dialog: { kind: 'new-project' } });
              }}
              className="rounded-md bg-blue-600 px-3 py-1.5 text-[12px] font-semibold text-white"
            >
              Create your first project
            </button>
          </li>
        )}
      </ul>
    </Modal>
  );
}

/** Close tab(s) that hold unsaved work — save or discard, never silent. */
function CloseDirtyDialog({ paths, onClose }: { paths: readonly string[]; onClose: () => void }) {
  const { resolveCloseDirty } = useWorkbench();
  const label =
    paths.length === 1
      ? `“${paths[0].split('/').pop()}” has unsaved changes.`
      : `${paths.length} files have unsaved changes.`;
  return (
    <Modal title="Unsaved Changes" onClose={onClose} width={400}>
      <p className="text-[12.5px] leading-relaxed text-slate-300">{label}</p>
      <p className="mt-1 text-[12px] text-slate-500">
        Your changes are kept in the workspace until you close them — choose save or discard.
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <button
          onClick={onClose}
          className="rounded-md border border-[#333c4a] px-3 py-1.5 text-[12px] text-slate-300 hover:bg-[#2a313d]"
        >
          Cancel
        </button>
        <button
          onClick={() => {
            onClose();
            void resolveCloseDirty(paths, 'discard');
          }}
          className="rounded-md border border-red-500/50 px-3 py-1.5 text-[12px] text-red-400 hover:bg-red-500/15"
        >
          Discard
        </button>
        <button
          onClick={() => {
            onClose();
            void resolveCloseDirty(paths, 'save');
          }}
          className="rounded-md bg-blue-600 px-3 py-1.5 text-[12px] font-semibold text-white"
        >
          Save &amp; Close
        </button>
      </div>
    </Modal>
  );
}

/** Deleting entries — warns when any of them holds unsaved changes. */
function DeleteConfirmDialog({ paths, onClose }: { paths: readonly string[]; onClose: () => void }) {
  const { deleteEntries, state } = useWorkbench();

  const expand = (p: string): string[] => {
    if (!p.endsWith('/.keep')) return [p];
    const folder = p.slice(0, -'/.keep'.length);
    const prefix = `${folder}/`;
    return [p, ...state.files.filter((f) => f.path.startsWith(prefix)).map((f) => f.path)];
  };
  const affected = paths.flatMap(expand);
  const dirtyCount = state.tabs.filter(
    (t) => t.content !== t.savedContent && affected.includes(t.path)
  ).length;

  const names = paths.map((p) =>
    p.endsWith('/.keep')
      ? p.slice(0, -'/.keep'.length).split('/').pop()
      : p.split('/').pop()
  );

  return (
    <Modal title="Delete" onClose={onClose} width={420}>
      <p className="text-[12.5px] leading-relaxed text-slate-300">
        Delete {names.length === 1 ? (
          <strong>“{names[0]}”</strong>
        ) : (
          <>these {names.length} items</>
        )}
        ? This cannot be undone.
      </p>
      {dirtyCount > 0 && (
        <p className="mt-2 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
          {dirtyCount === 1
            ? 'One open file has unsaved changes that will be lost.'
            : `${dirtyCount} open files have unsaved changes that will be lost.`}
        </p>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <button
          onClick={onClose}
          className="rounded-md border border-[#333c4a] px-3 py-1.5 text-[12px] text-slate-300 hover:bg-[#2a313d]"
        >
          Cancel
        </button>
        <button
          onClick={() => {
            onClose();
            void deleteEntries([...paths], true);
          }}
          className="rounded-md bg-red-600 px-3 py-1.5 text-[12px] font-semibold text-white"
        >
          Delete
        </button>
      </div>
    </Modal>
  );
}

/** Project settings: rename + description through the real repository. */
function ProjectSettingsDialog({ onClose }: { onClose: () => void }) {
  const { state, renameProject, updateProjectDescription, dispatch } = useWorkbench();
  const project = state.project;
  const [name, setName] = useState(project?.name ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  if (!project) return null;

  const submit = async () => {
    if (name.trim() && name.trim() !== project.name) {
      const ok = await renameProject(project.id, name.trim());
      if (!ok) return;
    }
    await updateProjectDescription(project.id, description.trim());
    dispatch({ type: 'status', message: 'Project settings saved.' });
    onClose();
  };

  return (
    <Modal title={`Project Settings — ${project.name}`} onClose={onClose} width={440}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="space-y-3"
      >
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">Name</span>
          <input
            ref={inputRef}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-9 w-full rounded-md border border-[#3b4553] bg-[#161b24] px-3 text-[13px] text-slate-100 outline-none focus:border-blue-500"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">Description</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            className="w-full resize-none rounded-md border border-[#3b4553] bg-[#161b24] px-3 py-2 text-[13px] text-slate-100 outline-none focus:border-blue-500"
          />
        </label>
        <p className="text-[11px] text-slate-500">
          Created {new Date(project.createdAt).toLocaleDateString()} · stored locally in this browser.
        </p>
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#333c4a] px-3 py-1.5 text-[12px] text-slate-300 hover:bg-[#2a313d]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="rounded-md bg-blue-600 px-3 py-1.5 text-[12px] font-semibold text-white disabled:opacity-40"
          >
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Modal({
  title,
  children,
  onClose,
  width = 380,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  width?: number;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[110] flex items-start justify-center bg-black/40 pt-[14vh]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label={title}
        style={{ width }}
        className="overflow-hidden rounded-lg border border-[#3b4553] bg-[#222835] shadow-2xl shadow-black/60"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex h-10 items-center justify-between border-b border-[#333c4a] px-4">
          <h2 className="text-[12.5px] font-semibold text-slate-200">{title}</h2>
          <button
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded p-1 text-slate-500 hover:bg-[#2a313d] hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}
