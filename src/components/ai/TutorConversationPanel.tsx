'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { TutorConversation } from '@/lib/supabase/ai-tutor';

const COLLAPSED_STORAGE_KEY = 'r1_ai_tutor_panel_collapsed';

/** Desktop panel collapse state, persisted across sessions. */
function usePanelCollapsed() {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(COLLAPSED_STORAGE_KEY) === '1';
  });

  const toggle = () =>
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(COLLAPSED_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Storage unavailable (private mode etc.) — the UI still toggles.
      }
      return next;
    });

  return { collapsed, toggle };
}

interface TutorConversationPanelProps {
  conversations: TutorConversation[];
  activeId: string | null;
  loading: boolean;
  onNewChat: () => void;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  /** Mobile drawer visibility (desktop panel is always visible). */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function formatRelativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function ConversationList({
  conversations,
  activeId,
  loading,
  onNewChat,
  onSelect,
  onRename,
  onDelete,
  open,
  onOpenChange,
}: TutorConversationPanelProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const renameCommittedRef = useRef(false);
  const { collapsed, toggle } = usePanelCollapsed();

  useEffect(() => {
    if (renamingId) renameInputRef.current?.select();
  }, [renamingId]);

  const recent = conversations.filter(
    (c) => Date.now() - new Date(c.updated_at).getTime() < 7 * 24 * 60 * 60 * 1000
  );
  const older = conversations.filter(
    (c) => Date.now() - new Date(c.updated_at).getTime() >= 7 * 24 * 60 * 60 * 1000
  );

  // Enter commits; the input then unmounts and its blur handler fires once
  // more — swallow that second call so the rename is only saved once.
  const commitRename = (id: string) => {
    if (renameCommittedRef.current) {
      renameCommittedRef.current = false;
      return;
    }
    renameCommittedRef.current = true;
    const title = draftTitle.trim();
    setRenamingId(null);
    if (title) onRename(id, title);
  };

  const renderItem = (conv: TutorConversation) => {
    const isActive = conv.id === activeId;
    const isRenaming = renamingId === conv.id;
    const isDeleting = deletingId === conv.id;

    if (isRenaming) {
      return (
        <div key={conv.id} className="px-2 pb-1.5">
          <input
            ref={renameInputRef}
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename(conv.id);
              if (e.key === 'Escape') setRenamingId(null);
            }}
            onBlur={() => commitRename(conv.id)}
            aria-label="Conversation title"
            className="w-full rounded-lg border border-blue-400/70 bg-white px-2 py-1.5 text-xs font-medium text-slate-900 outline-none ring-4 ring-blue-500/10 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
      );
    }

    return (
      <div
        key={conv.id}
        role="button"
        tabIndex={0}
        onClick={() => {
          onSelect(conv.id);
          onOpenChange(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            onSelect(conv.id);
            onOpenChange(false);
          }
        }}
        className={cn(
          'group relative flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors',
          isActive
            ? 'bg-blue-100/80 dark:bg-blue-950/50'
            : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
        )}
      >
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              'truncate text-xs font-medium',
              isActive ? 'text-blue-900 dark:text-blue-200' : 'text-slate-700 dark:text-slate-200'
            )}
          >
            {conv.title || 'New chat'}
          </p>
          <p className="mt-0.5 text-[10px] font-medium text-slate-400 dark:text-slate-500">
            {formatRelativeTime(conv.updated_at)}
          </p>
        </div>

        {isDeleting ? (
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <span className="mr-1 text-[10px] font-semibold text-red-500">Delete?</span>
            <button
              type="button"
              onClick={() => {
                onDelete(conv.id);
                setDeletingId(null);
              }}
              aria-label="Confirm delete"
              className="flex h-6 w-6 items-center justify-center rounded-md bg-red-500 text-white transition-colors hover:bg-red-600"
            >
              <Check className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setDeletingId(null)}
              aria-label="Cancel delete"
              className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-600 dark:hover:bg-slate-700"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ) : (
          <div
            className="flex shrink-0 items-center gap-0.5 transition-opacity md:pointer-events-none md:opacity-0 md:group-hover:pointer-events-auto md:group-hover:opacity-100"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                setRenamingId(conv.id);
                setDraftTitle(conv.title);
              }}
              aria-label="Rename conversation"
              title="Rename"
              className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
            >
              <Pencil className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setDeletingId(conv.id)}
              aria-label="Delete conversation"
              title="Delete"
              className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/40"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderSections = () => (
    <>
      {loading && (
        <div className="space-y-2 px-3 py-4">
          <div className="h-9 animate-pulse rounded-lg bg-slate-200/70 dark:bg-slate-800" />
          <div className="h-9 animate-pulse rounded-lg bg-slate-200/70 dark:bg-slate-800" />
          <div className="h-9 animate-pulse rounded-lg bg-slate-200/70 dark:bg-slate-800" />
        </div>
      )}

      {!loading && conversations.length === 0 && (
        <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-200/70 dark:bg-slate-800">
            <MessageSquare className="h-5 w-5 text-slate-400" />
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            No conversations yet.
          </p>
          <p className="text-[11px] text-slate-400 dark:text-slate-500">
            Send your first message to start one.
          </p>
        </div>
      )}

      {recent.length > 0 && (
        <div className="mb-1 px-3 pt-3 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          Recent
        </div>
      )}
      {recent.map(renderItem)}

      {older.length > 0 && (
        <div className="mb-1 px-3 pt-3 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          Older
        </div>
      )}
      {older.map(renderItem)}
    </>
  );

  return (
    <>
      {/* ══════════ DESKTOP PANEL — persistent left column (collapsible) ══════════ */}
      <aside
        className={cn(
          'hidden min-h-0 shrink-0 flex-col border-r border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/70 md:flex',
          collapsed ? 'w-12' : 'w-64 xl:w-72'
        )}
      >
        {collapsed ? (
          /* Collapsed rail — expand toggle + quick actions */
          <div className="flex flex-col items-center gap-1.5 py-3">
            <button
              type="button"
              onClick={toggle}
              aria-label="Maximize conversation list"
              title="Show conversations"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onNewChat}
              aria-label="Start a new conversation"
              title="New chat"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white shadow-sm transition-colors hover:bg-primary-dark"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <>
          <div className="safe-pt flex items-center justify-between gap-2 px-3 pb-2 pt-3.5">
              <span className="text-[13px] font-bold text-slate-800 dark:text-slate-100">
                AI Tutor
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={toggle}
                  aria-label="Minimize conversation list"
                  title="Hide conversations"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <PanelLeftClose className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onNewChat}
                  className="inline-flex items-center gap-1 rounded-lg bg-primary px-2 py-1.5 text-[11px] font-semibold text-white shadow-sm transition-colors hover:bg-primary-dark"
                  title="Start a new conversation"
                >
                  <Plus className="h-3.5 w-3.5" /> New chat
                </button>
              </div>
            </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {renderSections()}
            </div>
          </>
        )}
      </aside>

      {/* ══════════ MOBILE DRAWER — slide-in overlay ══════════ */}
      <div
        className={cn(
          'fixed inset-0 z-50 md:hidden',
          open ? 'pointer-events-auto' : 'pointer-events-none'
        )}
        aria-hidden={!open}
      >
        <div
          className={cn(
            'absolute inset-0 bg-slate-900/40 transition-opacity duration-200',
            open ? 'opacity-100' : 'opacity-0'
          )}
          onClick={() => onOpenChange(false)}
        />
        <div
          className={cn(
            'absolute inset-y-0 left-0 flex w-[280px] flex-col bg-white shadow-2xl transition-transform duration-200 ease-out dark:bg-slate-900',
            open ? 'translate-x-0' : '-translate-x-full'
          )}
        >
          <div className="flex items-center justify-between gap-2 px-3 pb-2 pt-3.5">
            <span className="text-[13px] font-bold text-slate-800 dark:text-slate-100">
              AI Tutor
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onNewChat}
                className="inline-flex items-center gap-1 rounded-lg bg-primary px-2 py-1.5 text-[11px] font-semibold text-white shadow-sm transition-colors hover:bg-primary-dark"
                title="Start a new conversation"
              >
                <Plus className="h-3.5 w-3.5" /> New chat
              </button>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label="Close conversation list"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-3">
            {renderSections()}
          </div>
        </div>
      </div>
    </>
  );
}

export function TutorConversationPanel(props: TutorConversationPanelProps) {
  return <ConversationList {...props} />;
}
