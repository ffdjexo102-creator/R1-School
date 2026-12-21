'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Check,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SearchX,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  ConversationSearchHit,
  TutorConversation,
  searchAiConversations,
} from '@/lib/supabase/ai-tutor';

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
  /** Fatal list-load error (network/RLS) — shows the retry empty state. */
  error?: string | null;
  onRetry?: () => void;
  onNewChat: () => void;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  /** Mobile drawer visibility (desktop panel is always visible). */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Rendered under the New chat button on the desktop header only — the
   * mobile drawer keeps its exact layout. Used for the cross-navigation to
   * the Lessons Generator (the AI Assist Chat has no sidebar row of its own
   * sibling on desktop).
   */
  headerSlot?: React.ReactNode;
}

// ── Time helpers ─────────────────────────────────────────────────────────────

/** Start of a calendar day `offset` days ago (DST-safe via Date arithmetic). */
function dayStart(offset: number): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - offset);
  return d.getTime();
}

type Bucket = 'today' | 'yesterday' | 'week' | 'older';

function bucketOf(iso: string): Bucket {
  const t = new Date(iso).getTime();
  if (t >= dayStart(0)) return 'today';
  if (t >= dayStart(1)) return 'yesterday';
  if (t >= dayStart(7)) return 'week';
  return 'older';
}

const BUCKET_LABELS: Record<Bucket, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  week: 'Previous 7 days',
  older: 'Older',
};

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

function bucketMeta(iso: string, bucket: Bucket): string {
  const d = new Date(iso);
  if (bucket === 'today') return formatRelativeTime(iso);
  if (bucket === 'yesterday') {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  if (bucket === 'week') return d.toLocaleDateString([], { weekday: 'short' });
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

// ── Search highlight ─────────────────────────────────────────────────────────

function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  const parts: React.ReactNode[] = [];
  let i = 0;
  let key = 0;
  while (i < text.length) {
    const idx = lower.indexOf(needle, i);
    if (idx < 0) {
      parts.push(text.slice(i));
      break;
    }
    if (idx > i) parts.push(text.slice(i, idx));
    parts.push(
      <mark key={key++} className="r1-hl">
        {text.slice(idx, idx + q.length)}
      </mark>
    );
    i = idx + q.length;
  }
  return <>{parts}</>;
}

// ── Context menu (portaled, fixed-positioned — never clipped by scroll) ──────

interface MenuState {
  conv: TutorConversation;
  top: number;
  left: number;
  trigger: HTMLElement;
}

const MENU_WIDTH = 160;
const MENU_HEIGHT = 76;

// ── Panel ────────────────────────────────────────────────────────────────────

function ConversationList({
  conversations,
  activeId,
  loading,
  error,
  onRetry,
  onNewChat,
  onSelect,
  onRename,
  onDelete,
  open,
  onOpenChange,
  headerSlot,
}: TutorConversationPanelProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const renameCommittedRef = useRef(false);
  const renameCancelRef = useRef(false);
  const { collapsed, toggle } = usePanelCollapsed();

  // Single interactive surface: desktop aside OR mobile drawer (never both),
  // so rename/search refs always point at the visible instance.
  const [isDesktop, setIsDesktop] = useState(true);

  // Search state
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [serverResults, setServerResults] = useState<ConversationSearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const searchTokenRef = useRef(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;

  // Context menu
  const [menu, setMenu] = useState<MenuState | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => setIsDesktop(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (renamingId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renamingId]);

  const trimmedQuery = query.trim();

  // Debounced server search over titles + message content (full history).
  useEffect(() => {
    if (!searchOpen || !trimmedQuery) {
      searchTokenRef.current += 1;
      setServerResults(null);
      setSearching(false);
      return;
    }
    const token = ++searchTokenRef.current;
    // Fresh cycle: drop the previous query's server rows so only instant
    // title matches show until this query's results land.
    setServerResults(null);
    setSearching(true);
    const timer = setTimeout(() => {
      searchAiConversations(trimmedQuery, conversationsRef.current)
        .then((hits) => {
          if (token === searchTokenRef.current) setServerResults(hits);
        })
        .catch(() => {
          if (token === searchTokenRef.current) setServerResults([]);
        })
        .finally(() => {
          if (token === searchTokenRef.current) setSearching(false);
        });
    }, 180);
    return () => clearTimeout(timer);
  }, [trimmedQuery, searchOpen]);

  // Instant title matches shown while the server search is in flight.
  const clientMatches = useMemo<ConversationSearchHit[] | null>(() => {
    if (!searchOpen || !trimmedQuery) return null;
    const q = trimmedQuery.toLowerCase();
    return conversations
      .filter((c) => (c.title || '').toLowerCase().includes(q))
      .map((c) => ({ conversation: c, titleMatch: true, snippet: null }));
  }, [searchOpen, trimmedQuery, conversations]);

  const searchActive = searchOpen && trimmedQuery.length > 0;
  const hits: ConversationSearchHit[] | null = searchActive
    ? (serverResults ?? clientMatches)
    : null;

  const searchInput = (
    <div className="relative r1-anim-search">
      <Search
        className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500"
        aria-hidden="true"
      />
      <input
        ref={searchInputRef}
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            if (query) setQuery('');
            else closeSearch();
          }
        }}
        placeholder="Search conversations…"
        aria-label="Search conversations"
        className="h-8 w-full rounded-[6px] border border-slate-300 bg-white pl-8 pr-8 text-[13px] text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
      />
      <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center">
        {searching && (
          <Loader2
            className="mr-0.5 h-3.5 w-3.5 animate-spin text-slate-400"
            aria-label="Searching"
          />
        )}
        <button
          type="button"
          onClick={() => {
            if (query) setQuery('');
            else closeSearch();
          }}
          aria-label={query ? 'Clear search query' : 'Close search'}
          className="flex h-6 w-6 items-center justify-center rounded-[4px] text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );

  const searchSlot = searchOpen ? (
    searchInput
  ) : (
    <button
      type="button"
      onClick={() => setSearchOpen(true)}
      className="flex h-8 w-full items-center gap-2 rounded-[6px] border border-slate-200 bg-slate-50 px-2.5 text-[12px] font-medium text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-300"
    >
      <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      Search conversations
    </button>
  );

  function openSearch() {
    setSearchOpen(true);
    requestAnimationFrame(() => searchInputRef.current?.focus());
  }

  function closeSearch() {
    setSearchOpen(false);
    setQuery('');
    setServerResults(null);
    setSearching(false);
    searchTokenRef.current += 1;
  }

  // ── Context menu behavior ────────────────────────────────────────────────
  const closeMenu = (restoreFocus = false) => {
    setMenu((prev) => {
      if (restoreFocus && prev) prev.trigger.focus();
      return null;
    });
  };

  useEffect(() => {
    if (!menu) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();

    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        closeMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeMenu(true);
      }
    };
    // Any scroll (capture — list scrolls in nested containers) or resize
    // invalidates the anchored position.
    const onDismiss = () => closeMenu(false);

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', onDismiss, true);
    window.addEventListener('resize', onDismiss);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', onDismiss, true);
      window.removeEventListener('resize', onDismiss);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menu]);

  const openMenu = (conv: TutorConversation, trigger: HTMLElement) => {
    const rect = trigger.getBoundingClientRect();
    let top = rect.bottom + 4;
    if (top + MENU_HEIGHT > window.innerHeight - 8) top = rect.top - MENU_HEIGHT - 4;
    let left = rect.right - MENU_WIDTH;
    left = Math.max(8, Math.min(left, window.innerWidth - MENU_WIDTH - 8));
    setMenu({ conv, top, left, trigger });
  };

  // ── Rename / delete ──────────────────────────────────────────────────────
  const startRename = (conv: TutorConversation) => {
    closeMenu(false);
    setDeletingId(null);
    setDraftTitle(conv.title);
    renameCancelRef.current = false;
    renameCommittedRef.current = false;
    setRenamingId(conv.id);
  };

  // Enter commits; the input then unmounts and its blur handler fires once
  // more — swallow that second call so the rename is only saved once.
  const commitRename = (id: string) => {
    if (renameCancelRef.current) {
      renameCancelRef.current = false;
      renameCommittedRef.current = false;
      return;
    }
    if (renameCommittedRef.current) {
      renameCommittedRef.current = false;
      return;
    }
    renameCommittedRef.current = true;
    const title = draftTitle.trim();
    setRenamingId(null);
    if (title) onRename(id, title);
  };

  const cancelRename = () => {
    renameCancelRef.current = true;
    setRenamingId(null);
  };

  // ── Sorted conversations + time buckets ──────────────────────────────────
  const sorted = useMemo(
    () =>
      [...conversations].sort(
        (a, b) =>
          new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
      ),
    [conversations]
  );

  const groups = useMemo(() => {
    const result: { bucket: Bucket; items: TutorConversation[] }[] = [];
    const buckets: Record<Bucket, TutorConversation[]> = {
      today: [],
      yesterday: [],
      week: [],
      older: [],
    };
    for (const conv of sorted) buckets[bucketOf(conv.updated_at)].push(conv);
    for (const bucket of ['today', 'yesterday', 'week', 'older'] as const) {
      if (buckets[bucket].length > 0) result.push({ bucket, items: buckets[bucket] });
    }
    return result;
  }, [sorted]);

  // ── Row rendering ────────────────────────────────────────────────────────
  const renderRow = (conv: TutorConversation) => {
    const isActive = conv.id === activeId;
    const isRenaming = renamingId === conv.id;
    const isDeleting = deletingId === conv.id;
    const title = conv.title || 'New chat';

    if (isRenaming) {
      return (
        <div key={conv.id} className="px-1 py-1">
          <input
            ref={renameInputRef}
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename(conv.id);
              if (e.key === 'Escape') cancelRename();
            }}
            onBlur={() => commitRename(conv.id)}
            aria-label="Conversation title"
            maxLength={120}
            className="h-8 w-full rounded-[6px] border border-slate-300 bg-white px-2 text-[13px] font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <span className="sr-only">Press Enter to save, Escape to cancel.</span>
        </div>
      );
    }

    if (isDeleting) {
      return (
        <div
          key={conv.id}
          className="flex items-center gap-1.5 rounded-[6px] bg-red-50 px-2.5 py-2 dark:bg-red-950/30"
        >
          <p className="min-w-0 flex-1 truncate text-[12px] font-medium text-red-600 dark:text-red-400">
            Delete “{title}”?
          </p>
          <button
            type="button"
            onClick={() => {
              onDelete(conv.id);
              setDeletingId(null);
            }}
            aria-label="Confirm delete"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] bg-red-500 text-white transition-colors hover:bg-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Check className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setDeletingId(null)}
            aria-label="Cancel delete"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-red-500 transition-colors hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:bg-red-950/60"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      );
    }

    return (
      <div key={conv.id} className="r1-row group relative">
        <button
          type="button"
          onClick={() => {
            onSelect(conv.id);
            onOpenChange(false);
          }}
          aria-current={isActive ? 'true' : undefined}
          className={cn(
            'flex w-full flex-col items-start rounded-[6px] py-2 pl-3 pr-9 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            isActive
              ? 'bg-slate-200 dark:bg-slate-800'
              : 'hover:bg-slate-100 dark:hover:bg-slate-900'
          )}
        >
          {isActive && (
            <span
              className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-full bg-primary"
              aria-hidden="true"
            />
          )}
          <span
            className={cn(
              'w-full truncate text-[13px] leading-5',
              isActive
                ? 'font-semibold text-slate-900 dark:text-slate-100'
                : 'font-medium text-slate-700 dark:text-slate-200'
            )}
          >
            {title}
          </span>
          <span className="w-full truncate text-[11px] leading-4 tabular-nums text-slate-500 dark:text-slate-400">
            {bucketMeta(conv.updated_at, bucketOf(conv.updated_at))}
          </span>
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (menu?.conv.id === conv.id) closeMenu(true);
            else openMenu(conv, e.currentTarget);
          }}
          aria-label={`Actions for ${title}`}
          aria-haspopup="menu"
          aria-expanded={menu?.conv.id === conv.id}
          className={cn(
            'absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[6px] text-slate-400 transition-all hover:bg-slate-200 hover:text-slate-600 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:bg-slate-700 dark:hover:text-slate-200',
            menu?.conv.id === conv.id
              ? 'opacity-100'
              : 'opacity-100 md:opacity-0 md:group-hover:opacity-100'
          )}
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  };

  // ── Search result row (title + snippet with highlight) ───────────────────
  const renderSearchHit = (hit: ConversationSearchHit) => {
    const conv = hit.conversation;
    const meta = hit.snippet
      ? hit.snippet
      : bucketMeta(conv.updated_at, bucketOf(conv.updated_at));
    return (
      <div key={conv.id} className="r1-row group relative">
        <button
          type="button"
          onClick={() => {
            onSelect(conv.id);
            onOpenChange(false);
          }}
          aria-current={conv.id === activeId ? 'true' : undefined}
          className={cn(
            'flex w-full flex-col items-start rounded-[6px] py-2 pl-3 pr-9 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            conv.id === activeId
              ? 'bg-slate-200 dark:bg-slate-800'
              : 'hover:bg-slate-100 dark:hover:bg-slate-900'
          )}
        >
          <span
            className={cn(
              'w-full truncate text-[13px] leading-5',
              conv.id === activeId
                ? 'font-semibold text-slate-900 dark:text-slate-100'
                : 'font-medium text-slate-700 dark:text-slate-200'
            )}
          >
            <Highlight text={conv.title || 'New chat'} query={trimmedQuery} />
          </span>
          <span className="w-full truncate text-[11px] leading-4 text-slate-500 dark:text-slate-400">
            {hit.snippet ? <Highlight text={meta} query={trimmedQuery} /> : meta}
          </span>
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (menu?.conv.id === conv.id) closeMenu(true);
            else openMenu(conv, e.currentTarget);
          }}
          aria-label={`Actions for ${conv.title || 'New chat'}`}
          aria-haspopup="menu"
          aria-expanded={menu?.conv.id === conv.id}
          className={cn(
            'absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[6px] text-slate-400 transition-all hover:bg-slate-200 hover:text-slate-600 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:bg-slate-700 dark:hover:text-slate-200',
            menu?.conv.id === conv.id
              ? 'opacity-100'
              : 'opacity-100 md:opacity-0 md:group-hover:opacity-100'
          )}
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  };

  // ── List body (scroll region) ────────────────────────────────────────────
  const renderBody = () => {
    // Search results mode
    if (searchActive) {
      const awaitingServer = searching && serverResults === null;
      const showResults = hits !== null && hits.length > 0;
      return (
        <>
          <div className="r1-section-label flex items-center gap-2 px-3 pb-1 pt-4 text-slate-500 dark:text-slate-400">
            {awaitingServer && hits !== null && hits.length > 0 && (
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            )}
            {showResults
              ? `${hits!.length} result${hits!.length === 1 ? '' : 's'}`
              : awaitingServer
                ? 'Searching…'
                : `${hits?.length ?? 0} results`}
          </div>
          {showResults ? (
            <div className="space-y-0.5 px-2">
              {hits!.map(renderSearchHit)}
            </div>
          ) : (
            !awaitingServer && (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-[8px] border border-slate-200 dark:border-slate-800">
                  <SearchX className="h-5 w-5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                </div>
                <p className="text-[13px] font-semibold text-slate-700 dark:text-slate-300">
                  No matches for “{trimmedQuery}”.
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Try a different word, or search by message content.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={closeSearch}
                  className="mt-1 h-7 gap-1 px-2.5 text-[11px]"
                >
                  Clear search
                </Button>
              </div>
            )
          )}
          {awaitingServer && !showResults && (
            <div className="space-y-0.5 px-2 pt-1">
              <div className="h-12 animate-pulse rounded-[6px] bg-slate-200/70 dark:bg-slate-800" />
            </div>
          )}
        </>
      );
    }

    // Loading skeleton — only before the first payload (never alongside rows)
    if (loading && conversations.length === 0) {
      return (
        <div className="space-y-1.5 px-2 pt-3" aria-label="Loading conversations" role="status">
          <div className="h-12 animate-pulse rounded-[6px] bg-slate-200/70 dark:bg-slate-800" />
          <div className="h-12 animate-pulse rounded-[6px] bg-slate-200/70 dark:bg-slate-800" />
          <div className="h-12 animate-pulse rounded-[6px] bg-slate-200/70 dark:bg-slate-800" />
          <span className="sr-only">Loading conversations…</span>
        </div>
      );
    }

    // Error state
    if (error && !loading) {
      return (
        <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-[8px] border border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40">
            <AlertCircle className="h-5 w-5 text-red-500 dark:text-red-400" aria-hidden="true" />
          </div>
          <p className="text-[13px] font-semibold text-slate-700 dark:text-slate-300">
            Couldn’t load conversations.
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">{error}</p>
          {onRetry && (
            <Button
              size="sm"
              variant="outline"
              onClick={onRetry}
              className="mt-1 h-7 gap-1.5 px-2.5 text-[11px]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" /> Retry
            </Button>
          )}
        </div>
      );
    }

    // Empty state
    if (conversations.length === 0) {
      return (
        <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-surface)]">
            <MessageSquare className="h-5 w-5 text-[color:var(--color-text-secondary)]" aria-hidden="true" />
          </div>
          <p className="text-[13px] font-semibold text-[color:var(--color-text-primary)]">
            No conversations yet.
          </p>
          <p className="text-[11px] text-[color:var(--color-text-secondary)]">
            Send your first message to start one.
          </p>
          <Button size="sm" onClick={onNewChat} className="mt-1 h-7 gap-1 px-2.5 text-[11px]">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> New chat
          </Button>
        </div>
      );
    }

    // Time-grouped list
    return (
      <>
        {groups.map(({ bucket, items }) => (
          <div key={bucket}>
            <div className="r1-section-label px-3 pb-1 pt-4 text-[color:var(--color-text-secondary)]">
              {BUCKET_LABELS[bucket]}
            </div>
            <div className="space-y-0.5 px-2">{items.map(renderRow)}</div>
          </div>
        ))}
        <div className="h-2" />
      </>
    );
  };

  const listRegion = (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-smooth pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {renderBody()}
    </div>
  );

  const header = (variant: 'desktop' | 'drawer') => (
    <div className="safe-pt shrink-0 border-b border-[var(--color-border)] px-3 pb-3 pt-3">
      <div className="flex items-center justify-between gap-2">
        <span className="r1-kicker text-[color:var(--color-text-secondary)]">Study Assistant</span>
        <div className="flex items-center gap-1">
          {variant === 'desktop' ? (
            <button
              type="button"
              onClick={toggle}
              aria-label="Minimize conversation list"
              title="Hide conversations"
              className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-element,6px)] text-[color:var(--color-text-secondary)] transition-colors hover:bg-[var(--color-overlay-hover)] hover:text-[color:var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
            >
              <PanelLeftClose className="h-4 w-4 rtl:rotate-180" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Close conversation list"
              className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-element,6px)] text-[color:var(--color-text-secondary)] transition-colors hover:bg-[var(--color-overlay-hover)] hover:text-[color:var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
      <Button
        size="sm"
        onClick={onNewChat}
        className="mt-2.5 w-full justify-center gap-1.5"
        title="Start a new conversation"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" /> New chat
      </Button>
      {/* Desktop-only cross-navigation slot (the drawer skips it). */}
      {variant === 'desktop' && headerSlot && <div className="mt-2">{headerSlot}</div>}
      <div className="mt-2">{searchSlot}</div>
    </div>
  );

  const menuPortal =
    menu && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="Conversation actions"
            style={{ top: menu.top, left: menu.left, width: MENU_WIDTH }}
            className="r1-anim-menu fixed z-[70] overflow-hidden rounded-[var(--radius-container,10px)] border border-[var(--color-border-emphasized)] bg-[var(--color-background-popover)] p-1 shadow-[var(--shadow-high)]"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => startRename(menu.conv)}
              className="flex w-full items-center gap-2 rounded-[var(--radius-element,6px)] px-2 py-1.5 text-[12px] font-medium text-[color:var(--color-text-primary)] transition-colors hover:bg-[var(--color-overlay-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
            >
              <Pencil className="h-3.5 w-3.5 text-[color:var(--color-icon-secondary)]" aria-hidden="true" />
              Rename
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closeMenu(false);
                setRenamingId(null);
                setDeletingId(menu.conv.id);
              }}
              className="flex w-full items-center gap-2 rounded-[var(--radius-element,6px)] px-2 py-1.5 text-[12px] font-medium text-[color:var(--color-text-error)] transition-colors hover:bg-[var(--color-error-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete
            </button>
          </div>,
          document.body
        )
      : null;

  // ── Single surface: desktop aside OR mobile drawer ───────────────────────
  if (!isDesktop) {
    return (
      <>
        <div
          className={cn(
            'fixed inset-0 z-50 md:hidden',
            open ? 'pointer-events-auto' : 'pointer-events-none'
          )}
          aria-hidden={!open}
        >
          <div
            className={cn(
              'absolute inset-0 bg-[var(--color-overlay)] transition-opacity duration-200 ease-out motion-reduce:transition-none',
              open ? 'opacity-100' : 'opacity-0'
            )}
            onClick={() => onOpenChange(false)}
          />
          <div
            className={cn(
              'absolute inset-y-0 start-0 flex w-[280px] max-w-[85vw] flex-col border-e border-[var(--color-border)] bg-[var(--color-background-surface)] text-[color:var(--color-text-primary)] shadow-[var(--shadow-high)] transition-transform duration-200 ease-out motion-reduce:transition-none',
              open ? 'translate-x-0' : 'ltr:-translate-x-full rtl:translate-x-full'
            )}
            role={open ? 'dialog' : undefined}
            aria-label={open ? 'Conversation history' : undefined}
          >
            {header('drawer')}
            {listRegion}
          </div>
        </div>
        {menuPortal}
      </>
    );
  }

  return (
    <>
      <aside
        className={cn(
          'hidden min-h-0 shrink-0 flex-col overflow-hidden border-e border-[var(--color-border)] bg-[var(--color-background-surface)] text-[color:var(--color-text-primary)] transition-[width,background-color,border-color] duration-200 ease-out motion-reduce:transition-none md:flex',
          collapsed ? 'w-12' : 'w-64 xl:w-72'
        )}
        aria-label="Conversation history"
      >
        {collapsed ? (
          <div className="r1-anim-panel flex flex-col items-center gap-1.5 py-3">
            <button
              type="button"
              onClick={toggle}
              aria-label="Maximize conversation list"
              title="Show conversations"
              className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-element,6px)] text-[color:var(--color-text-secondary)] transition-colors hover:bg-[var(--color-overlay-hover)] hover:text-[color:var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
            >
              <PanelLeftOpen className="h-4 w-4 rtl:rotate-180" />
            </button>
            <Button
              size="sm"
              onClick={onNewChat}
              aria-label="Start a new conversation"
              title="New chat"
              className="h-8 w-8 p-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ) : (
          <div className="r1-anim-panel flex min-h-0 flex-1 flex-col">
            {header('desktop')}
            {listRegion}
          </div>
        )}
      </aside>
      {menuPortal}
    </>
  );
}

export function TutorConversationPanel(props: TutorConversationPanelProps) {
  return <ConversationList {...props} />;
}
