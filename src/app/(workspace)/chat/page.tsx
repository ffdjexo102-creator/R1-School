'use client';

import React, { useState, useRef, useEffect, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Search,
  Send,
  MoreHorizontal,
  Pencil,
  Plus,
  X,
  Users,
  UserPlus,
  Trash2,
  Check,
  CheckCheck,
  Smile,
  Paperclip,
  ArrowLeft,
  MessageSquarePlus,
  User,
  AlertCircle,
  Mic,
  Loader2,
  Play,
  Pause,
  RotateCw,
  ImageIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { R1Error } from '@/components/r1/R1';
import { cn } from '@/lib/utils';
import { useChat, ChatContact } from '@/context/ChatContext';
import { useAuth } from '@/context/AuthContext';
import { getAllRegisteredAccounts } from '@/lib/user-registry';
import { uploadChatAudio, getChatAudioUrl, uploadChatImage, getChatImageUrl, isChatImageMedia, isChatRoomId } from '@/lib/supabase/social';
import ChatAvatar, { getInitials } from '@/components/chat/ChatAvatar';
import Lightbox from '@/components/ui/Lightbox';
import { MAX_IMAGES_PER_MESSAGE, validateChatImage } from '@/lib/ai/gemini';
import { useKeyboardOverlap } from '@/lib/hooks/useKeyboardOverlap';
import { detectContentDir } from '@/lib/i18n/direction';
import { useHideMobileBottomNav } from '@/components/mobile';
import { prefersReducedMotion } from '@/lib/mobile-navigation';

/** Back-swipe timing for the mobile conversation → list transition (ms). */
const CHAT_BACK_ANIM_MS = 160;

interface ImageAttachment {
  id: string;
  file: File;
  dataUrl: string;
}

// ─── Auto-growing composer textarea ───────────────────────────────────────────
// Enter = send, Shift + Enter = newline (Messenger/WhatsApp behaviour). The
// field grows with its content up to ~5 lines, then scrolls internally.

const AutoGrowTextarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(function AutoGrowTextarea({ className, value, ...props }, ref) {
  const innerRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [value]);

  const setRefs = (node: HTMLTextAreaElement | null) => {
    innerRef.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) (ref as React.MutableRefObject<HTMLTextAreaElement | null>).current = node;
  };

  return (
    <textarea
      ref={setRefs}
      value={value}
      rows={1}
      spellCheck
      className={cn(
        'max-h-24 min-h-[34px] w-full resize-none rounded-2xl border border-[var(--color-border)] bg-[var(--color-background-surface)] px-3.5 py-[6px] text-[13.5px] leading-[1.35] text-[var(--color-text-primary)] placeholder:text-[var(--color-text-disabled)] transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]',
        className,
      )}
      {...props}
    />
  );
});

// ─── New Chat / Add Contact Modal ──────────────────────────────────────────────────

function NewChatModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const { openConversationWithUser, createGroupRoom, refreshFriends, friendUsers, byRealtime } = useChat();
  const { user } = useAuth();
  const [contactSearch, setContactSearch] = useState('');
  const [registeredUsers, setRegisteredUsers] = useState<any[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [modalMode, setModalMode] = useState<'dm' | 'group'>('dm');
  const [groupName, setGroupName] = useState('');
  const [selectedMembers, setSelectedMembers] = useState<Set<string>>(new Set());
  const [creatingGroup, setCreatingGroup] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setModalMode('dm');
    setGroupName('');
    setSelectedMembers(new Set());
    if (!byRealtime) {
      // Offline demo mode: show registered local accounts only.
      setRegisteredUsers(getAllRegisteredAccounts());
      return;
    }
    // Real mode: wait for the REAL accepted friends from the database.
    // (No stale snapshot - the modal only renders rows that actually loaded.)
    setListLoading(true);
    setRegisteredUsers([]);
    refreshFriends()
      .catch(() => {
        /* friend load failures surface on the next effect run */
      })
      .finally(() => setListLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, byRealtime]);

  useEffect(() => {
    if (isOpen && byRealtime) {
      setRegisteredUsers(friendUsers);
    }
  }, [friendUsers, isOpen, byRealtime]);

  const handleStartDM = async (targetUser: any) => {
    const name =
      targetUser.displayName ||
      targetUser.display_name ||
      targetUser.name ||
      targetUser.username ||
      'Student';
    const initials = getInitials(name);
    setErrorMsg('');
    try {
      // Shared DM flow: create/get the room, make it the active conversation.
      await openConversationWithUser(
        targetUser.id,
        name,
        initials,
        targetUser.avatarUrl || targetUser.avatar_url,
      );
      onClose();
    } catch (err) {
      // Surface the ORIGINAL error verbatim (Supabase status/code/message) so
      // the real cause is visible — never hide it behind a generic message.
      const real = (err as Error)?.message || String(err);
      console.error('Failed to start direct chat:', err);
      setErrorMsg(real);
    }
  };

  const handleAddCustomContact = async () => {
    if (!contactSearch.trim()) return;
    const name = contactSearch.trim();
    setErrorMsg('');
    try {
      await openConversationWithUser(`contact_custom_${Date.now()}`, name);
      setContactSearch('');
      onClose();
    } catch (err) {
      const real = (err as Error)?.message || String(err);
      console.error('Failed to start direct chat:', err);
      setErrorMsg(real);
    }
  };

  const toggleMember = (id: string) => {
    setSelectedMembers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreateGroup = async () => {
    const name = groupName.trim();
    if (!name) {
      setErrorMsg('Give the group a name.');
      return;
    }
    if (selectedMembers.size === 0) {
      setErrorMsg('Select at least one member.');
      return;
    }
    setCreatingGroup(true);
    setErrorMsg('');
    try {
      const members = filteredUsers
        .filter((u: any) => selectedMembers.has(u.id))
        .map((u: any) => {
          const n =
            u.displayName || u.display_name || u.name || u.username || 'Student';
          return { id: u.id, name: n };
        });
      await createGroupRoom(name, members);
      onClose();
    } catch (err) {
      const real = (err as Error)?.message || String(err);
      console.error('Failed to create group chat:', err);
      setErrorMsg(real);
    } finally {
      setCreatingGroup(false);
    }
  };

  if (!isOpen) return null;

  const currentUserId = user?.id;
  const filteredUsers = registeredUsers.filter((u: any) => {
    if (u.id === currentUserId) return false;
    if (!contactSearch.trim()) return true;
    const q = contactSearch.toLowerCase();
    return (
      (u.displayName || u.display_name || '').toLowerCase().includes(q) ||
      (u.username || '').toLowerCase().includes(q)
    );
  });

  return (
    // Bottom sheet on a phone (thumb reach), centered card on desktop. The
    // safe-area padding keeps the Create/Chat actions clear of the home
    // indicator; the sheet scrolls internally so the contact list stays
    // reachable above the open keyboard.
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 pb-[env(safe-area-inset-bottom)] backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="relative flex max-h-[92dvh] w-full max-w-md flex-col space-y-4 rounded-t-[var(--radius-container,16px)] border border-b-0 border-[var(--color-border)] bg-[var(--color-background-card)] p-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] shadow-[var(--shadow-high)] sm:max-h-[85vh] sm:rounded-[var(--radius-container,16px)] sm:border-b sm:pb-6">
        <button
          onClick={onClose}
          aria-label="Close dialog"
          className="absolute right-2.5 top-2.5 flex h-10 w-10 items-center justify-center rounded-full text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)] sm:h-8 sm:w-8"
        >
          <X className="h-4 w-4" />
        </button>

        <div>
          <p className="r1-kicker text-[var(--color-accent)]">R1 University · Messages</p>
          <h3 className="r1-display mt-1 text-[22px] text-[var(--color-text-primary)]">
            {modalMode === 'group' ? 'Create a group chat' : 'Start new conversation'}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--color-text-secondary)]">
            {modalMode === 'group'
              ? byRealtime
                ? 'Pick friends to add — you become the group creator.'
                : 'Select registered users to add to the group.'
              : byRealtime
              ? 'Select an accepted friend to start chatting. Add new friends from the Community page.'
              : 'Select a registered user to start chatting or invite a contact by email/name.'}
          </p>
        </div>

        {/* Mode tabs */}
        <div className="flex rounded-full border border-[var(--color-border)] bg-[var(--color-background-surface)] p-1 text-xs font-semibold">
          {(['dm', 'group'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setModalMode(m);
                setErrorMsg('');
              }}
              aria-pressed={modalMode === m}
              className={cn(
                'flex-1 rounded-full py-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]',
                modalMode === m
                  ? 'bg-[var(--color-background-card)] text-[var(--color-text-primary)] shadow-[var(--shadow-low)]'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]',
              )}
            >
              {m === 'dm' ? 'Direct message' : 'New group'}
            </button>
          ))}
        </div>

        {errorMsg && <R1Error message={errorMsg} />}

        {/* Group name input */}
        {modalMode === 'group' && (
          <div>
            <Input
              placeholder="Group name (e.g. Math Study Group)…"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              aria-label="Group name"
              className="h-10 text-[13px]"
            />
            <p className="mt-1 text-[11px] tabular-nums text-[var(--color-text-disabled)]">
              {selectedMembers.size > 0
                ? `${selectedMembers.size} member${selectedMembers.size === 1 ? '' : 's'} selected`
                : 'Select members below'}
            </p>
          </div>
        )}

        {/* Contact search */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-disabled)]" aria-hidden="true" />
          <Input
            placeholder="Search by name or username (@username)..."
            value={contactSearch}
            onChange={(e) => setContactSearch(e.target.value)}
            aria-label="Search contacts"
            className="h-10 rounded-full border-[var(--color-border)] bg-[var(--color-background-surface)] pl-10 text-[13px]"
          />
        </div>

        {/* Contact list — fills the modal body via flex; the modal's own
            max-height bounds it, so no arbitrary height cap is needed. */}
        <div className="flex-1 overflow-y-auto min-h-0 pr-1">
          {filteredUsers.length > 0 ? (
            filteredUsers.map((regUser: any) => {
              const name =
                regUser.displayName ||
                regUser.display_name ||
                regUser.name ||
                regUser.username ||
                'Student';
              return (
                <button
                  key={regUser.id}
                  type="button"
                  onClick={() => modalMode === 'dm' ? handleStartDM(regUser) : toggleMember(regUser.id)}
                  className="flex w-full items-center justify-between gap-3 rounded-[var(--radius-element,12px)] px-2 py-2.5 text-left transition-colors hover:bg-[var(--color-background-hover)]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <ChatAvatar
                      name={name}
                      avatarUrl={regUser.avatarUrl || regUser.avatar_url}
                      className="h-10 w-10 text-xs"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-semibold text-[var(--color-text-primary)]">
                        {name}
                      </p>
                      <p className="truncate text-xs text-[var(--color-text-secondary)]">
                        @{regUser.username || 'student'}
                      </p>
                    </div>
                  </div>

                  {modalMode === 'dm' ? (
                    <span className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[var(--color-accent)] px-3.5 text-xs font-semibold text-[var(--color-on-accent)]">
                      <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" /> Chat
                    </span>
                  ) : (
                    <span
                      aria-label={`Toggle ${name}`}
                      aria-pressed={selectedMembers.has(regUser.id)}
                      className={cn(
                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
                        selectedMembers.has(regUser.id)
                          ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent)]'
                          : 'border-[var(--color-border-control)] text-transparent hover:border-[var(--color-accent)]',
                      )}
                    >
                      <Check className="h-4 w-4" />
                    </span>
                  )}
                </button>
              );
            })
          ) : listLoading ? (
            <div className="text-center py-6 space-y-2">
              <User className="h-8 w-8 text-[var(--color-text-disabled)] mx-auto animate-pulse" />
              <p className="text-xs text-[var(--color-text-secondary)]">Loading your friends...</p>
            </div>
          ) : (
            <div className="text-center py-6 space-y-2">
              <User className="h-8 w-8 text-[var(--color-text-disabled)] mx-auto" />
              <p className="text-xs text-[var(--color-text-secondary)]">
                {contactSearch.trim()
                  ? `No accepted friend found matching "${contactSearch}"`
                  : byRealtime
                  ? "You don't have any friends yet. Send an invitation from the Community page first."
                  : 'No registered accounts available'}
              </p>
            </div>
          )}
        </div>

        {/* Custom invitation option (only in offline mode - real users must be registered) */}
        {modalMode === 'dm' && contactSearch.trim() && !byRealtime && (
          <div className="border-t border-[var(--color-border)] pt-3">
            <Button
              onClick={handleAddCustomContact}
              className="h-10 w-full gap-2 rounded-full text-xs font-semibold"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" /> Start Direct Chat with "{contactSearch.trim()}"
            </Button>
          </div>
        )}

        {/* Group footer */}
        {modalMode === 'group' && (
          <div className="border-t border-[var(--color-border)] pt-3">
            <Button
              onClick={handleCreateGroup}
              disabled={creatingGroup || !groupName.trim() || selectedMembers.size === 0}
              className="w-full h-10 rounded-full font-semibold text-xs gap-2"
            >
              {creatingGroup ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Creating group…
                </>
              ) : (
                <>
                  <Users className="h-4 w-4" /> Create Group ({selectedMembers.size} member
                  {selectedMembers.size === 1 ? '' : 's'})
                </>
              )}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Emoji Picker ───────────────────────────────────────────────────────────────

const EMOJI_LIST = [
  '😊', '😂', '❤️', '🎉', '👍', '🔥', '💪', '🙏',
  '📝', '✅', '🎯', '⭐', '💡', '📚', '✨', '👏',
  '🤔', '😎', '🥳', '💯', '🚀', '🧮', '📐', '🔬',
];

function EmojiPicker({
  isOpen,
  onSelect,
  onClose,
}: {
  isOpen: boolean;
  onSelect: (emoji: string) => void;
  onClose: () => void;
}) {
  if (!isOpen) return null;
  return (
    // Anchored to the composer's full width (not the 36px trigger) so it can
    // never overflow the viewport, and given a touch-friendly 6-up grid on a
    // phone — 8 columns of 44px would be wider than a 360px screen.
    <div className="absolute bottom-full inset-x-0 z-50 mb-2 rounded-[var(--radius-container,16px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-3 shadow-[var(--shadow-high)]">
      <div className="mb-2 flex items-center justify-between border-b border-[var(--color-border)] pb-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-disabled)]">Emoji</span>
        <button onClick={onClose} aria-label="Close emoji picker" className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--color-text-secondary)] hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)] sm:h-7 sm:w-7">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-6 gap-1 sm:grid-cols-8">
        {EMOJI_LIST.map((em) => (
          <button
            key={em}
            onClick={() => {
              onSelect(em);
              onClose();
            }}
            className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-element,8px)] text-base transition-colors hover:bg-[var(--color-background-hover)] sm:h-8 sm:w-8"
          >
            {em}
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── Chat Room Menu ────────────────────────────────────────────────────────────

function RoomMenu({
  isOpen,
  onClose,
  onDelete,
  room,
  currentUserId,
}: {
  isOpen: boolean;
  onClose: () => void;
  onDelete: () => void;
  room: { isGroup: boolean; participants: ChatContact[]; creatorId?: string | null };
  currentUserId?: string | null;
}) {
  if (!isOpen) return null;
  const isOwner = !room.isGroup || (!!room.creatorId && room.creatorId === currentUserId);
  return (
    <div className="absolute right-0 top-full z-50 mt-1.5 w-56 overflow-hidden rounded-[var(--radius-element,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] py-1.5 shadow-[var(--shadow-high)]">
      <div className="mb-1 border-b border-[var(--color-border)] px-3.5 py-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-text-disabled)]">
          {room.isGroup ? 'Group Options' : 'Chat Options'}
        </p>
        {room.isGroup && (
          <p className="text-[10px] text-[var(--color-text-disabled)] mt-0.5">
            {isOwner ? 'You created this group' : 'Only the creator can delete this group'}
          </p>
        )}
      </div>
      <button
        onClick={() => {
          onDelete();
          onClose();
        }}
        disabled={!isOwner}
        className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium text-[var(--color-error)] hover:bg-[var(--color-error-muted)] transition-colors text-left disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed"
      >
        <Trash2 className="h-3.5 w-3.5 text-[var(--color-error)]" /> Delete {room.isGroup ? 'Group' : 'Conversation'}
      </button>
    </div>
  );
}

// ─── Voice Message Player ────────────────────────────────────────────────────

// Only one voice message may be audible at a time (WhatsApp-style).
let activeVoiceEl: HTMLAudioElement | null = null;

const formatClock = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
};

function VoiceMessagePlayer({
  mediaUrl,
  isMe,
  previewMediaUrl,
}: {
  mediaUrl: string;
  isMe: boolean;
  previewMediaUrl?: string;
}) {
  const [src, setSrc] = useState('');
  const [duration, setDuration] = useState(0);
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  // Whether the source currently loaded came from the optimistic blob preview,
  // which the sender revokes after it is committed. Once it is revoked the
  // audio element errors forever unless we fall back to the persisted URL.
  const usingPreviewRef = useRef(false);

  // When a local preview URL exists (message just sent, upload still in
  // flight) the bubble renders instantly instead of waiting on the signed URL.
  useEffect(() => {
    if (previewMediaUrl) {
      usingPreviewRef.current = true;
      setStatus('ready');
      setSrc(previewMediaUrl);
      return;
    }
    usingPreviewRef.current = false;
    let cancelled = false;
    setStatus('loading');
    getChatAudioUrl(mediaUrl)
      .then((u) => {
        if (cancelled) return;
        urlRef.current = u.startsWith('blob:') ? u : null;
        setSrc(u);
      })
      .catch((err) => {
        console.error('[chat:audio] signed url failed', err);
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [mediaUrl, previewMediaUrl, attempt]);

  // Revoke a blob URL (if any) on unmount
  useEffect(() => {
    return () => {
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = null;
      }
    };
  }, []);

  // Model the playback element; React state mirrors its events
  useEffect(() => {
    if (!src) return;
    const el = new Audio();
    el.preload = 'metadata';
    const onMeta = () => {
      if (Number.isFinite(el.duration)) setDuration(el.duration);
      setStatus('ready');
    };
    const onTime = () => setCurrent(el.currentTime);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => {
      setPlaying(false);
      setCurrent(0);
    };
    const onError = () => {
      console.error('[chat:audio] playback error', el.error);
      // A revoked/dead blob preview previously left this player stuck on the
      // broken object URL (the retry loop always preferred it). Fall back to
      // the persisted audio URL once instead of failing for the session.
      if (usingPreviewRef.current && mediaUrl) {
        usingPreviewRef.current = false;
        setStatus('loading');
        setPlaying(false);
        getChatAudioUrl(mediaUrl)
          .then((u) => {
            urlRef.current = u.startsWith('blob:') ? u : null;
            setSrc(u);
          })
          .catch((err) => {
            console.error('[chat:audio] signed url fallback failed', err);
            setStatus('error');
          });
        return;
      }
      setStatus('error');
      setPlaying(false);
    };
    el.addEventListener('loadedmetadata', onMeta);
    el.addEventListener('canplay', onMeta);
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('ended', onEnded);
    el.addEventListener('error', onError);
    audioRef.current = el;
    // keep 'loading' until metadata/error arrives
    el.src = src;
    el.load();
    return () => {
      el.removeEventListener('loadedmetadata', onMeta);
      el.removeEventListener('canplay', onMeta);
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('ended', onEnded);
      el.removeEventListener('error', onError);
      el.pause();
      el.removeAttribute('src');
      el.load();
      if (activeVoiceEl === el) activeVoiceEl = null;
      audioRef.current = null;
    };
    // `mediaUrl` is read by onError's signed-URL fallback; `usingPreviewRef`
    // is a ref so it does not need to retrigger this effect.
  }, [src, mediaUrl]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !el.src) return;
    if (!el.paused) {
      el.pause();
      return;
    }
    if (activeVoiceEl && activeVoiceEl !== el) {
      activeVoiceEl.pause();
    }
    activeVoiceEl = el;
    // play() returns a promise that can reject (autoplay/media error); an
    // unhandled rejection used to leave the bubble stuck on the spinner.
    el.play().catch((err) => {
      console.error('[chat:audio] play failed', err);
      setPlaying(false);
      if (activeVoiceEl === el) activeVoiceEl = null;
    });
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = audioRef.current;
    const track = trackRef.current;
    if (!el || !track || el.readyState < 1) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    el.currentTime = ratio * el.duration;
    setCurrent(el.currentTime);
  };

  // The ONLY visual representation of audio progress — one horizontal line.
  // Width comes from the real element's currentTime; `timeupdate` fires ~4Hz
  // so a light width transition makes movement look continuous.
  const progressPct =
    duration > 0 ? Math.min(100, (current / duration) * 100) : 0;

  return (
    <div className="flex box-border w-[200px] min-w-0 max-w-full items-center gap-2.5 select-none py-0.5 sm:w-[240px]">
      <button
        type="button"
        onClick={togglePlay}
        disabled={status !== 'ready'}
        aria-label={playing ? 'Pause voice message' : 'Play voice message'}
        className={cn(
          'h-9 w-9 shrink-0 rounded-full flex items-center justify-center transition-all active:scale-95',
          isMe
            ? 'bg-[color-mix(in_srgb,var(--color-on-accent)_20%,transparent)] text-[var(--color-on-accent)] hover:bg-[color-mix(in_srgb,var(--color-on-accent)_30%,transparent)]'
            : 'bg-[var(--color-accent)] text-[var(--color-on-accent)] hover:bg-[var(--color-accent-hover)]',
          status !== 'ready' && 'opacity-60',
        )}
      >
        {status === 'loading' ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : playing ? (
          <Pause className="h-3.5 w-3.5 fill-current" />
        ) : (
          <Play className="h-3.5 w-3.5 fill-current ml-px" />
        )}
      </button>

      <div className="flex-1 min-w-0">
        {status === 'error' ? (
          <div className={cn('flex items-center gap-1 text-[10px] py-1', isMe ? 'text-[var(--color-on-accent)]' : 'text-[var(--color-error)]')}>
            <AlertCircle className="h-3 w-3 shrink-0" />
            <span className="truncate">Playback unavailable</span>
            <button
              type="button"
              onClick={() => setAttempt((a) => a + 1)}
              className="ml-auto flex items-center gap-1 font-semibold underline-offset-2 hover:underline"
            >
              <RotateCw className="h-2.5 w-2.5" /> Retry
            </button>
          </div>
        ) : (
          <>
            <div
              ref={trackRef}
              onClick={handleSeek}
              title={status === 'ready' ? 'Seek' : undefined}
              className={cn(
                'flex h-7 w-full min-w-0 flex-1 items-center gap-[2px]',
                status === 'ready' ? 'cursor-pointer' : 'cursor-default',
                status === 'loading' && 'animate-pulse',
              )}
            >
              {[9, 14, 20, 12, 17, 24, 11, 18, 22, 15, 9, 19, 26, 13, 18, 10, 22, 16, 9, 20, 14, 24, 11, 17].map(
                (h, i, arr) => {
                  const filled =
                    status === 'ready' && ((i + 1) / arr.length) * 100 <= progressPct;
                  return (
                    <span
                      key={i}
                      aria-hidden
                      className={cn(
                        'min-w-[2px] flex-1 rounded-full transition-colors duration-150',
                        isMe
                          ? filled
                            ? 'bg-[var(--color-on-accent)]'
                            : 'bg-[var(--color-on-accent)] opacity-35'
                          : filled
                          ? 'bg-[var(--color-text-primary)]'
                          : 'bg-[var(--color-border-emphasized)]',
                      )}
                      style={{ height: `${h}px` }}
                    />
                  );
                },
              )}
            </div>
            <div className="mt-1 flex items-center text-[10px] tabular-nums">
              <span className={isMe ? 'text-[var(--color-on-accent)] opacity-80' : 'text-[var(--color-text-disabled)]'}>
                {status === 'ready'
                  ? `${formatClock(current)} / ${formatClock(duration)}`
                  : '--:--'}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ─── Chat Image Bubble (private bucket → signed URL display) ─────────────────

function ChatImageBubble({
  mediaUrl,
  isMe,
  previewMediaUrl,
}: {
  mediaUrl: string;
  isMe: boolean;
  previewMediaUrl?: string;
}) {
  const [src, setSrc] = useState('');
  const [maximized, setMaximized] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Local preview URL → show instantly while the upload finishes.
    if (previewMediaUrl) {
      setSrc(previewMediaUrl);
      setStatus('ready');
      return;
    }
    let cancelled = false;
    setStatus('loading');
    getChatImageUrl(mediaUrl)
      .then((u) => {
        if (cancelled) return;
        setSrc(u);
        setStatus('ready');
      })
      .catch((err) => {
        console.error('[chat:image] signed url failed', err);
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [mediaUrl, previewMediaUrl, attempt]);

  if (status === 'error') {
    return (
      <div className={cn('w-52 flex items-center gap-1.5 py-1 text-[10px]', isMe ? 'text-[var(--color-on-accent)]' : 'text-[var(--color-error)]')}>
        <AlertCircle className="h-3 w-3 shrink-0" />
        <span className="truncate">Image unavailable</span>
        <button
          type="button"
          onClick={() => setAttempt((a) => a + 1)}
          className="ml-auto flex items-center gap-1 font-semibold underline-offset-2 hover:underline"
        >
          <RotateCw className="h-2.5 w-2.5" /> Retry
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      {status === 'loading' ? (
        <div className="flex h-40 w-52 animate-pulse items-center justify-center rounded-[var(--radius-element,6px)] bg-[var(--color-background-surface)] sm:w-60">
          <ImageIcon
            className={cn(
              'h-6 w-6',
              isMe ? 'text-[var(--color-on-accent)] opacity-70' : 'text-[var(--color-text-disabled)]',
            )}
          />
        </div>
      ) : (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt="Shared image"
            onClick={() => setMaximized(true)}
            title="Click to maximize"
            className={cn(
              'max-h-72 w-full max-w-[280px] cursor-zoom-in rounded-[var(--radius-element,6px)] object-cover transition-transform hover:scale-[1.01]',
              isMe
                ? 'border border-[color-mix(in_srgb,var(--color-on-accent)_25%,transparent)]'
                : 'border border-[var(--color-border)]',
            )}
          />
          <Lightbox
            src={maximized ? src : null}
            alt="Shared image"
            onClose={() => setMaximized(false)}
          />
        </>
      )}
    </div>
  );
}

// ─── Main Chat Page Component ──────────────────────────────────────────────────

export default function ChatPage() {
  return (
    <Suspense fallback={null}>
      <ChatPageInner />
    </Suspense>
  );
}

function ChatPageInner() {
  const { user } = useAuth();
  // Soft-keyboard overlap (iOS): lifts the composer above the keyboard.
  const keyboardOverlap = useKeyboardOverlap();
  const {
    activeRoomId,
    setActiveRoomId,
    openConversationWithUser,
    getMessagesForRoom,
    getConversationPreviews,
    sendMessage,
    markRoomAsRead,
    deleteRoom,
    deleteMessage,
    searchConversations,
    isContactOnline,
    rooms,
    friendUsers,
    byRealtime,
  } = useChat();

  const router = useRouter();
  const searchParams = useSearchParams();

  // ── Forensic page-side instrumentation (same flag as ChatContext) ───────────
  const pageDebug = useRef(false);
  useEffect(() => {
    pageDebug.current =
      (typeof window !== 'undefined' &&
        (window.location.search.includes('debug=1') ||
          localStorage.getItem('r1_chat_debug') === '1')) ||
      false;
    if (pageDebug.current) {
      console.log(`[chat:page] mounted t=${performance.now() | 0}ms`);
    }
    return () => {
      if (pageDebug.current) console.log(`[chat:page] unmounted t=${performance.now() | 0}ms`);
    };
  }, []);
  const pdbg = useCallback((...args: unknown[]) => {
    if (pageDebug.current) console.log(`[chat:page]`, ...args);
  }, []);

  // Mobile bar policy: the five-item bottom bar belongs to the conversation
  // LIST. An open thread is a full-screen surface (the route alone can never
  // express it — the URL stays /chat), so the page asks for the bar to hide
  // while a room is open and the context restores it on the way back.
  useHideMobileBottomNav(!!activeRoomId);

  const [messageInput, setMessageInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [roomMenuOpen, setRoomMenuOpen] = useState(false);

  // Conversation → list transition: the thread plays its slide-out before the
  // state flips, so Back reads as the exact mirror of opening a room. A ref,
  // not state, guards against double-taps (no re-render needed to block one).
  const [closingThread, setClosingThread] = useState(false);
  const backTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (backTimerRef.current) clearTimeout(backTimerRef.current);
    },
    [],
  );

  // ── Image attachments (≤ 20 MB each, max 4 per send) ──────────────────────
  const [imageAttachments, setImageAttachments] = useState<ImageAttachment[]>([]);
  const [imageSending, setImageSending] = useState(false);
  const [imageError, setImageError] = useState('');
  const imageInputRef = useRef<HTMLInputElement>(null);

  const handleImageFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || !activeRoomId) return;
    setImageError('');
    const pending: File[] = [];
    for (const file of Array.from(files)) {
      const err = validateChatImage(file);
      if (err) {
        setImageError(err);
        continue;
      }
      pending.push(file);
    }
    pending.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== 'string') return;
        setImageAttachments((prev) => {
          if (prev.length >= MAX_IMAGES_PER_MESSAGE) {
            setImageError(`Maximum ${MAX_IMAGES_PER_MESSAGE} images per message.`);
            return prev;
          }
          return [
            ...prev,
            { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, file, dataUrl: reader.result as string },
          ];
        });
      };
      reader.readAsDataURL(file);
    });
    if (imageInputRef.current) imageInputRef.current.value = '';
  };

  const removeImageAttachment = (id: string) => {
    setImageAttachments((prev) => {
      const next = prev.filter((a) => a.id !== id);
      if (next.length === 0) setImageError('');
      return next;
    });
  };

  const handleSendImages = async (caption = '') => {
    if (!activeRoomId || imageSending || imageAttachments.length === 0) return;
    setImageSending(true);
    setImageError('');
    const batch = [...imageAttachments];
    setImageAttachments([]);
    // Parallel uploads — no sequential wait, each image slides into its own
    // bubble instantly via the local data-URL preview.
    const results = await Promise.all(
      batch.map(async (att) => {
        try {
          return { att, mediaUrl: await uploadChatImage(activeRoomId, att.file) };
        } catch (err) {
          console.error('[chat:image] upload failed', err);
          return { att, mediaUrl: null };
        }
      }),
    );
    const failed = results
      .filter((r) => !r.mediaUrl)
      .map((r) => r.att);
    for (const [i, r] of results.filter((r) => r.mediaUrl).entries()) {
      try {
        await sendMessage(activeRoomId, i === 0 ? caption : '', r.mediaUrl!, r.att.dataUrl);
      } catch (err) {
        console.error('[chat:image] send failed', err);
        failed.push(r.att);
      }
    }
    if (failed.length > 0) {
      setImageError(`Failed to send ${failed.length} image${failed.length > 1 ? 's' : ''}. Try again.`);
      setImageAttachments((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...failed.filter((f) => !seen.has(f.id))];
      });
    }
    setImageSending(false);
  };

  // ── Voice message recording ────────────────────────────────────────────────
  const [isRecording, setIsRecording] = useState(false);
  const [recordingError, setRecordingError] = useState('');
  const [audioSending, setAudioSending] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const discardRef = useRef(false);
  // Room the current recording was started in. `recorder.onstop` fires
  // asynchronously (seconds after `handleMicClick`), so it must use this
  // snapshot — never the live `activeRoomId` closure, which may already
  // point at a different conversation if the user switched rooms
  // mid-recording or a pending DM creation just resolved.
  const recordingRoomIdRef = useRef<string | null>(null);
  // Live mirror of the active room. `handleMicClick` awaits getUserMedia
  // (the permission prompt can take seconds), so the render-time
  // `activeRoomId` closure may be stale by the time the recorder is created.
  // Always re-read the room from this ref after awaits, and snapshot the
  // post-await value — never send audio into a room that moved on.
  const activeRoomIdLiveRef = useRef<string | null>(null);
  activeRoomIdLiveRef.current = activeRoomId;

  // Live recording timer
  useEffect(() => {
    if (!isRecording) return;
    const start = Date.now();
    setRecSeconds(0);
    const id = window.setInterval(() => {
      setRecSeconds(Math.floor((Date.now() - start) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [isRecording]);

  // Release mic resources when the component unmounts
  useEffect(() => {
    return () => {
      audioChunksRef.current = [];
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
      recorderRef.current = null;
      recordingRoomIdRef.current = null;
    };
  }, []);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Open a direct chat referenced from another page (Community → Message,
  // or a direct link). This makes the SAME shared DM flow usable from the URL:
  //   /chat?user=<userId>     → create/get room with that user + open it
  //   /chat?room=<roomId>     → open the existing room
  // The parameter is consumed once, then removed from the URL.
  useEffect(() => {
    const roomParam = searchParams.get('room');
    const userParam = searchParams.get('user');
    if (!roomParam && !userParam) return;
    // Wait until the session/profile is hydrated before touching rooms.
    if (!user?.id) return;
    let cancelled = false;
    pdbg(`url:param room=${roomParam ?? 'null'} user=${userParam ?? 'null'} byRealtime=${byRealtime} uid=${user.id}`);

    (async () => {
      try {
        if (roomParam) {
          pdbg('url:setting-room', roomParam);
          setActiveRoomId(roomParam, 'url:room');
        } else if (userParam) {
          const target = user.id
            ? friendUsers.find((f) => f.id === userParam)
            : undefined;
          pdbg('url:opening-user', userParam, target?.displayName);
          await openConversationWithUser(userParam, target?.displayName);
        }
        if (!cancelled) router.replace('/chat');
      } catch (err) {
        console.error('Failed to open conversation from link:', err);
        if (!cancelled) router.replace('/chat');
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, byRealtime, user?.id]);

  // Derived data
  const activeRoom = rooms.find((r) => r.id === activeRoomId);
  const activeMessages = activeRoomId ? getMessagesForRoom(activeRoomId) : [];
  const senderAvatarUrl = (senderId: string) =>
    activeRoom?.participants.find((p) => p.id === senderId)?.avatarUrl;
  const previews = searchQuery
    ? searchConversations(searchQuery)
    : getConversationPreviews();
  const totalUnread = getConversationPreviews().reduce(
    (acc, p) => acc + p.unreadCount,
    0,
  );

  // Forensic: what the render actually derived (filtering/dedup/sort boundary)
  useEffect(() => {
    if (!pageDebug.current) return;
    const t = performance.now() | 0;
    const ids = activeMessages.map((m) => m.id).join(',');
    console.log(
      `[chat:page] +${t}ms render | active=${activeRoomId ?? 'null'} roomFound=${!!activeRoom} msgs=${activeMessages.length} ids=[${ids}]`,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoomId, activeMessages, activeRoom, byRealtime, pageDebug]);

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length]);

  // Mark room as read when opened
  useEffect(() => {
    if (activeRoomId) {
      markRoomAsRead(activeRoomId);
    }
  }, [activeRoomId, markRoomAsRead]);

  // Focus input when room changes
  useEffect(() => {
    if (activeRoomId) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [activeRoomId]);

  const handleSend = () => {
    if (!messageInput.trim() || !activeRoomId) return;
    sendMessage(activeRoomId, messageInput);
    setMessageInput('');
    setEmojiOpen(false);
  };

  // Unified send: text alone, or pending images with the typed caption.
  const handleSubmit = () => {
    if (imageAttachments.length === 0) {
      handleSend();
      return;
    }
    const caption = messageInput.trim();
    setMessageInput('');
    void handleSendImages(caption);
  };

  // Enter = send · Shift + Enter = newline
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (messageInput.trim() || imageAttachments.length > 0) handleSubmit();
    }
  };

  const handleEmojiSelect = (emoji: string) => {
    setMessageInput((prev) => prev + emoji);
    inputRef.current?.focus();
  };

  // Mobile Back: mirror image of opening a room. The thread slides out toward
  // the inline-end edge (RTL-aware, see `.r1-chat-thread-out`), THEN the list
  // returns — so the state flip happens after the animation, and reduced
  // motion skips straight to the flip. Desktop never reaches this: the button
  // is `md:hidden` and the list/thread sit side by side.
  const handleBackToList = useCallback(() => {
    if (backTimerRef.current) return;
    if (prefersReducedMotion()) {
      setActiveRoomId(null);
      return;
    }
    setClosingThread(true);
    backTimerRef.current = setTimeout(() => {
      backTimerRef.current = null;
      setClosingThread(false);
      setActiveRoomId(null);
    }, CHAT_BACK_ANIM_MS);
  }, [setActiveRoomId]);

  // Voice message recording: mic → MediaRecorder → stop → upload → send
  // Select the first MIME type the browser can actually record. Safari needs
  // mp4/aac, Chrome/Firefox prefer webm/opus. Hard-coding `audio/webm` breaks
  // Safari and causes empty blobs or NotSupportedError.
  const pickSupportedMimeType = (): string => {
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
    const candidates = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4;codecs=mp4a.40.2',
      'audio/mp4',
      'audio/ogg;codecs=opus',
      'audio/ogg',
      'audio/wav',
    ];
    for (const t of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(t)) return t;
      } catch {
        // ignore
      }
    }
    return '';
  };

  const handleMicClick = async () => {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      discardRef.current = false;
      try {
        recorderRef.current.stop();
      } catch {
        // ignore if already stopped
      }
      return;
    }
    if (!activeRoomId || audioSending) return;
    setRecordingError('');
    // Voice notes upload into the room's storage folder, which requires a
    // real server-issued room id. Offline/local conversations (`room_dm_*`)
    // have none — fail fast here instead of recording audio that can never
    // be sent.
    if (!isChatRoomId(activeRoomId)) {
      setRecordingError('Voice messages need an online conversation. Reconnect and try again.');
      return;
    }
    // Secure-context and API availability checks (getUserMedia requires HTTPS)
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setRecordingError('Audio recording not supported in this browser.');
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setRecordingError('MediaRecorder not supported in this browser.');
      return;
    }
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      // Re-validate against the LIVE room: the permission prompt above may
      // have taken seconds, during which the user could switch rooms, delete
      // the room, or a pending DM creation could have resolved. Starting a
      // recorder against the stale click-time room would capture audio that
      // can never be sent (or worse, send it into the wrong conversation).
      const liveRoomId = activeRoomIdLiveRef.current;
      if (!liveRoomId || !isChatRoomId(liveRoomId)) {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        setRecordingError(
          liveRoomId
            ? 'Voice messages need an online conversation. Reconnect and try again.'
            : 'Voice message failed to send. Select a conversation and try again.',
        );
        return;
      }
      const mimeType = pickSupportedMimeType();
      let recorder: MediaRecorder;
      try {
        recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      } catch (e) {
        // Fallback without mimeType if the selected one still throws (e.g. Safari quirk)
        try {
          recorder = new MediaRecorder(stream);
        } catch (inner) {
          stream.getTracks().forEach((t) => t.stop());
          mediaStreamRef.current = null;
          throw inner;
        }
      }
      recorderRef.current = recorder;
      audioChunksRef.current = [];
      // Snapshot the validated post-permission room (see above): onstop fires
      // long after this click, and activeRoomId may have moved on (room
      // switch / DM creation resolving). A fresh press always arms a fresh
      // recording — clear any stale discard flag from a prior cancel.
      recordingRoomIdRef.current = liveRoomId;
      discardRef.current = false;
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onerror = (ev: Event) => {
        console.error('[chat:audio] recorder error', ev);
        setRecordingError('Recording failed. Try again.');
      };
      recorder.onstop = async () => {
        // Capture mimeType before clearing the ref — recorderRef is nulled below
        const mime = recorder.mimeType || mimeType || 'audio/webm';
        recorderRef.current = null;
        // Use the room snapshot from recording start, not the live closure.
        const roomId = recordingRoomIdRef.current;
        recordingRoomIdRef.current = null;
        mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        setIsRecording(false);
        const parts = audioChunksRef.current;
        audioChunksRef.current = [];
        const discarded = discardRef.current;
        discardRef.current = false;
        const blob = new Blob(parts, { type: mime });
        if (discarded) return;
        if (!roomId || !isChatRoomId(roomId)) {
          setRecordingError('Voice message failed to send. Try again.');
          return;
        }
        if (blob.size === 0) {
          setRecordingError('Recording too short or empty. Hold the mic and try again.');
          return;
        }
        // 10 MB client-side guard mirrors uploadChatAudio
        if (blob.size > 10 * 1024 * 1024) {
          setRecordingError('Recording too large (max 10 MB). Try a shorter message.');
          return;
        }
        // Local blob URL → the bubble renders instantly; the storage upload +
        // commit continue in the background and the player transparently swaps
        // to the persisted audio once the optimistic message is committed.
        const previewUrl = URL.createObjectURL(blob);
        setAudioSending(true);
        let uploadedPath: string | null = null;
        try {
          uploadedPath = await uploadChatAudio(roomId, blob);
          await sendMessage(roomId, '', uploadedPath, previewUrl);
        } catch (err) {
          console.error('[chat:audio] upload/send failed', err);
          // Orphan cleanup: if upload succeeded but send failed, remove the object
          if (uploadedPath) {
            try {
              const { deleteChatAudio } = await import('@/lib/supabase/social');
              await deleteChatAudio(uploadedPath);
            } catch {
              // ignore cleanup failure
            }
          }
          const msg = (err as Error)?.message || '';
          if (/permission|not allowed/i.test(msg)) {
            setRecordingError('Microphone permission denied. Allow access in browser settings.');
          } else if (/too large/i.test(msg)) {
            setRecordingError(msg);
          } else {
            setRecordingError('Voice message failed to send. Try again.');
          }
        } finally {
          setAudioSending(false);
          setTimeout(() => URL.revokeObjectURL(previewUrl), 120000);
        }
      };
      recorder.start();
      setIsRecording(true);
    } catch (err) {
      // Cleanup stream if we acquired it but failed to start recorder
      if (stream) {
        try { stream.getTracks().forEach((t) => t.stop()); } catch {}
        mediaStreamRef.current = null;
      }
      recorderRef.current = null;
      recordingRoomIdRef.current = null;
      setIsRecording(false);
      const e = err as Error & { name?: string };
      const name = e?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setRecordingError('Microphone permission denied. Allow access in browser settings and try again.');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setRecordingError('No microphone found. Connect a microphone and try again.');
      } else if (name === 'NotSupportedError' || name === 'TypeError') {
        setRecordingError('Audio recording not supported in this browser.');
      } else if (name === 'NotReadableError' || name === 'AbortError') {
        setRecordingError('Microphone busy or unavailable. Close other apps using the mic.');
      } else {
        setRecordingError('Microphone unavailable. Check browser permissions.');
      }
    }
  };

  // Discard the current recording without sending
  const handleCancelRecording = () => {
    discardRef.current = true;
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    }
  };

  // ── Date separators ───────────────────────────────────────────────────────
  const getDateLabel = (isoString: string): string => {
    const d = new Date(isoString);
    const today = new Date();
    const yesterday = new Date(Date.now() - 86400000);
    if (d.toDateString() === today.toDateString()) return 'Today';
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return d.toLocaleDateString([], {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });
  };

  const shouldShowDateSeparator = (idx: number): boolean => {
    if (idx === 0) return true;
    const cur = new Date(activeMessages[idx].timestamp).toDateString();
    const prev = new Date(activeMessages[idx - 1].timestamp).toDateString();
    return cur !== prev;
  };

  // ── Messenger-style run grouping ──────────────────────────────────────────
  // Consecutive messages from one sender collapse into a run: avatars and
  // timestamps render only on the run's boundary, so the thread stays dense
  // instead of repeating the same meta on every line.
  const GROUP_GAP_MS = 5 * 60 * 1000;

  const isFirstInRun = (idx: number): boolean => {
    if (idx === 0) return true;
    const cur = activeMessages[idx];
    const before = activeMessages[idx - 1];
    if (before.senderId !== cur.senderId) return true;
    return new Date(cur.timestamp).getTime() - new Date(before.timestamp).getTime() > GROUP_GAP_MS;
  };

  const isLastInRun = (idx: number): boolean => {
    const cur = activeMessages[idx];
    const after = activeMessages[idx + 1];
    if (!after) return true;
    if (after.senderId !== cur.senderId) return true;
    return new Date(after.timestamp).getTime() - new Date(cur.timestamp).getTime() > GROUP_GAP_MS;
  };

  const hasComposerInput = messageInput.trim().length > 0 || imageAttachments.length > 0;

  return (
    <>
      <div
        className="flex h-full w-full overflow-hidden bg-[var(--color-background-body)] workspace-mobile-bottom"
        style={keyboardOverlap > 0 ? { paddingBottom: `${keyboardOverlap}px` } : undefined}
      >
        {/* ═══════════ LEFT — CONVERSATIONS ═══════════ */}
        <aside
          className={cn(
            'h-full w-full flex-col border-r border-[var(--color-border)] bg-[var(--color-background-card)] md:flex md:w-[340px] md:shrink-0',
            activeRoomId ? 'hidden md:flex' : 'flex',
          )}
        >
          {/* Sidebar Header */}
          <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2.5 pt-3.5">
            <div className="flex items-center gap-2">
              <h2 className="text-[16px] font-semibold tracking-tight text-[var(--color-text-primary)]">
                Messages
              </h2>
              {totalUnread > 0 && (
                <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--color-accent)] px-1 text-[10px] font-bold tabular-nums text-[var(--color-on-accent)]">
                  {totalUnread}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setNewChatOpen(true)}
              title="Start a new conversation"
              aria-label="Start a new conversation"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-accent-muted)] hover:text-[var(--color-accent)]"
            >
              <Pencil className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          </div>

          {/* Conversation Search */}
          <div className="shrink-0 px-3 pb-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-disabled)]" aria-hidden="true" />
              <input
                type="search"
                placeholder="Search conversations"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search conversations"
                className="h-9 w-full rounded-full border border-[var(--color-border)] bg-[var(--color-background-surface)] pl-9 pr-3 text-[13px] text-[var(--color-text-primary)] placeholder:text-[var(--color-text-disabled)] transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
              />
            </div>
          </div>

          {/* Conversations List */}
          <div className="flex-1 overflow-y-auto pb-2">
            {previews.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[var(--radius-container,16px)] bg-[var(--color-accent-muted)] text-[var(--color-accent)]">
                  <MessageSquarePlus className="h-6 w-6" aria-hidden="true" />
                </div>
                <p className="mt-3 text-[13.5px] font-semibold text-[var(--color-text-primary)]">
                  No conversations yet
                </p>
                <p className="mt-1 text-[12px] text-[var(--color-text-secondary)]">
                  Start a chat with a friend or classmate.
                </p>
                <button
                  type="button"
                  onClick={() => setNewChatOpen(true)}
                  className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--color-accent)] px-4 text-[12.5px] font-semibold text-[var(--color-on-accent)] transition-colors hover:bg-[var(--color-accent-hover)]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> New conversation
                </button>
              </div>
            ) : (
              previews.map(({ room, lastMessage, lastMessageTime, unreadCount }) => {
                const isActive = room.id === activeRoomId;
                const online = isContactOnline(room.id);

                return (
                  <button
                    key={room.id}
                    onClick={() => setActiveRoomId(room.id)}
                    aria-current={isActive ? 'true' : undefined}
                    className={cn(
                      'relative flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors',
                      isActive
                        ? 'bg-[var(--color-accent-muted)]'
                        : 'hover:bg-[var(--color-background-hover)]',
                    )}
                  >
                    {isActive && (
                      <span
                        aria-hidden
                        className="absolute inset-y-0 left-0 w-[3px] rounded-r-full bg-[var(--color-accent)]"
                      />
                    )}

                    {/* Room Avatar */}
                    <ChatAvatar
                      name={room.name}
                      avatarUrl={room.avatarUrl}
                      className="h-11 w-11 text-[13px]"
                      online={!room.isGroup && online}
                    />

                    {/* Room Info */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-[13.5px] font-semibold text-[var(--color-text-primary)]">
                          {room.name}
                        </p>
                        <span className="shrink-0 text-[11px] tabular-nums text-[var(--color-text-disabled)]">
                          {lastMessageTime}
                        </span>
                      </div>

                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p
                          className={cn(
                            'truncate text-[12.5px]',
                            unreadCount > 0
                              ? 'font-medium text-[var(--color-text-primary)]'
                              : 'text-[var(--color-text-secondary)]',
                          )}
                        >
                          {lastMessage}
                        </p>
                        {unreadCount > 0 && (
                          <span className="flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-[var(--color-accent)] px-1 text-[10px] font-bold tabular-nums text-[var(--color-on-accent)]">
                            {unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* ═══════════ RIGHT — CONVERSATION THREAD ═══════════ */}
        {activeRoom ? (
          <section
            className={cn(
              'flex h-full min-w-0 flex-1 flex-col bg-[var(--color-background-surface)]',
              // Open slides in from the inline-end edge; Back mirrors it with
              // the slide-out. Both animations are mobile-only and disabled
              // under reduced motion (see globals.css).
              closingThread ? 'r1-chat-thread-out' : 'r1-chat-thread-in',
            )}
          >
            {/* Header */}
            <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-[var(--color-border)] bg-[var(--color-background-card)] px-2 sm:px-4">
              <button
                onClick={handleBackToList}
                aria-label="Back to conversations"
                className="-ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)] md:hidden"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>

              <ChatAvatar
                name={activeRoom.name}
                avatarUrl={activeRoom.avatarUrl}
                className="h-9 w-9 text-[12px]"
                online={!activeRoom.isGroup && isContactOnline(activeRoom.id)}
              />

              <div className="min-w-0 flex-1">
                <h3 className="truncate text-[14.5px] font-semibold text-[var(--color-text-primary)]">
                  {activeRoom.name}
                </h3>
                <p className="truncate text-[11.5px]">
                  {activeRoom.isGroup ? (
                    <span className="text-[var(--color-text-secondary)]">
                      {activeRoom.participants.length} members
                    </span>
                  ) : isContactOnline(activeRoom.id) ? (
                    <span className="font-medium text-[var(--color-success)]">
                      Active now
                    </span>
                  ) : (
                    <span className="text-[var(--color-text-disabled)]">Offline</span>
                  )}
                </p>
              </div>

              {/* Room Actions */}
              <div className="relative flex items-center">
                <button
                  type="button"
                  onClick={() => setRoomMenuOpen(!roomMenuOpen)}
                  aria-label="Conversation options"
                  aria-expanded={roomMenuOpen}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)]"
                >
                  <MoreHorizontal className="h-5 w-5" />
                </button>
                <RoomMenu
                  isOpen={roomMenuOpen}
                  onClose={() => setRoomMenuOpen(false)}
                  onDelete={() => deleteRoom(activeRoom.id)}
                  room={activeRoom}
                  currentUserId={user?.id}
                />
              </div>
            </header>

            {/* Messages Area */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-4 sm:px-5">
              {activeMessages.map((msg, idx) => {
                const isMe = user?.id ? msg.senderId === user.id : msg.senderId === 'me';
                const showDate = shouldShowDateSeparator(idx);
                const firstInRun = isFirstInRun(idx);
                const lastInRun = isLastInRun(idx);
                const sameSenderAsPrev =
                  idx > 0 && activeMessages[idx - 1].senderId === msg.senderId;
                const isImage = !!msg.mediaUrl && isChatImageMedia(msg.mediaUrl);

                return (
                  <React.Fragment key={msg.id}>
                    {showDate && (
                      <div className="flex justify-center py-3">
                        <span className="rounded-full border border-[var(--color-border)] bg-[var(--color-background-card)] px-3 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
                          {getDateLabel(msg.timestamp)}
                        </span>
                      </div>
                    )}

                    <div
                      className={cn(
                        'flex items-end gap-2',
                        isMe ? 'justify-end' : 'justify-start',
                        sameSenderAsPrev ? 'mt-1' : 'mt-3.5',
                      )}
                    >
                      {!isMe &&
                        (lastInRun ? (
                          <ChatAvatar
                            name={msg.senderName || activeRoom.name}
                            avatarUrl={senderAvatarUrl(msg.senderId)}
                            className="h-7 w-7 text-[10px]"
                          />
                        ) : (
                          <span className="h-7 w-7 shrink-0" aria-hidden />
                        ))}

                      <div
                        className={cn(
                          'flex min-w-0 max-w-[82%] flex-col sm:max-w-[68%]',
                          isMe ? 'items-end' : 'items-start',
                        )}
                      >
                        {activeRoom.isGroup && !isMe && firstInRun && msg.senderName && (
                          <span className="mb-1 px-1 text-[11px] font-semibold text-[var(--color-text-secondary)]">
                            {msg.senderName}
                          </span>
                        )}

                        <div className="group/msg relative w-fit max-w-full">
                          {isMe && (
                            <button
                              type="button"
                              onClick={() => deleteMessage(msg.id, activeRoomId!, msg.mediaUrl)}
                              className="absolute -right-1.5 -top-1.5 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-background-card)] text-[var(--color-text-disabled)] opacity-70 shadow-[var(--shadow-low)] transition-all hover:border-[var(--color-border-error)] hover:text-[var(--color-error)] active:opacity-100 sm:h-6 sm:w-6 md:opacity-0 md:group-hover/msg:opacity-100"
                              title="Delete message"
                              aria-label="Delete message"
                            >
                              <Trash2 className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                            </button>
                          )}

                          <div
                            className={cn(
                              'relative min-w-0 max-w-full text-[13.5px] leading-[1.45] whitespace-pre-line break-words',
                              isImage ? 'p-1' : 'px-3 py-[7px]',
                              isMe
                                ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)] rounded-[16px] rounded-br-[5px]'
                                : 'bg-[var(--color-background-card)] text-[var(--color-text-primary)] border border-[var(--color-border)] rounded-[16px] rounded-bl-[5px]',
                            )}
                          >
                            {isImage ? (
                              <ChatImageBubble
                                mediaUrl={msg.mediaUrl!}
                                isMe={isMe}
                                previewMediaUrl={msg.previewMediaUrl}
                              />
                            ) : (
                              msg.mediaUrl && (
                                <VoiceMessagePlayer
                                  mediaUrl={msg.mediaUrl}
                                  isMe={isMe}
                                  previewMediaUrl={msg.previewMediaUrl}
                                />
                              )
                            )}
                            {msg.text && (
                              <p
                                dir={detectContentDir(msg.text)}
                                className={msg.mediaUrl ? 'mt-1.5 px-1 pb-0.5' : ''}
                              >
                                {msg.text}
                              </p>
                            )}
                          </div>
                        </div>

                        {lastInRun && (
                          <div
                            className={cn(
                              'mt-1 flex items-center gap-1 px-1 text-[10.5px] tabular-nums text-[var(--color-text-disabled)]',
                              isMe ? 'flex-row-reverse' : 'flex-row',
                            )}
                          >
                            <span>{msg.displayTime}</span>
                            {isMe &&
                              (msg.isRead ? (
                                <CheckCheck
                                  className="h-3 w-3 text-[var(--color-success)]"
                                  aria-label="Read"
                                />
                              ) : (
                                <Check className="h-3 w-3" aria-label="Sent" />
                              ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </React.Fragment>
                );
              })}

              <div ref={messagesEndRef} />
            </div>

            {/* Compact WhatsApp-inspired R1 Composer */}
            <div className="shrink-0 border-t border-[var(--color-border)] bg-[var(--color-background-card)] px-2 py-1.5 sm:px-3 sm:py-2">
              {/* Image previews */}
{imageAttachments.length > 0 && (
              <div className="mb-2 flex flex-wrap items-start gap-3 sm:gap-2">
                {imageAttachments.map((a) => (
                  <div key={a.id} className="group/att relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={a.dataUrl}
                      alt={a.file.name}
                      className="h-16 w-16 rounded-[var(--radius-element,8px)] border border-[var(--color-border)] object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removeImageAttachment(a.id)}
                      className="absolute -right-1.5 -top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent)] transition-colors hover:bg-[var(--color-error)] sm:h-5 sm:w-5"
                      title="Remove image"
                      aria-label="Remove image"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
                  <span className="text-[10.5px] font-medium text-[var(--color-text-disabled)]">
                    {imageAttachments.length}/{MAX_IMAGES_PER_MESSAGE} images · each under 20 MB
                  </span>
                </div>
              )}
              {imageError && <R1Error message={imageError} />}

              {isRecording ? (
                <div className="flex h-11 items-center gap-3 rounded-full border border-[var(--color-border-error)] bg-[var(--color-error-muted)] px-3">
                  <span className="relative flex h-2.5 w-2.5 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--color-error)] opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[var(--color-error)]" />
                  </span>
                  <div className="flex items-end gap-[3px] h-4 shrink-0" aria-hidden>
                    {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                      <span
                        key={i}
                        className="eq-bar-fast w-[3px] h-full bg-[var(--color-error)] rounded-full"
                        style={{
                          animationDelay: `${(i % 4) * 0.15}s`,
                          animationDuration: `${0.5 + (i % 3) * 0.18}s`,
                        }}
                      />
                    ))}
                  </div>
                  <span className="text-xs font-bold text-[var(--color-on-error-muted)] tabular-nums shrink-0">
                    {formatClock(recSeconds)}
                  </span>
                  <span className="hidden sm:inline-block text-[10px] font-medium uppercase tracking-widest text-[var(--color-on-error-muted)] opacity-90 shrink-0">
                    Recording
                  </span>
                  <span className="flex-1" />
                  <button
                    type="button"
                    onClick={handleCancelRecording}
                    title="Discard recording"
                    aria-label="Discard recording"
                    className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--color-on-error-muted)] hover:opacity-80 transition-opacity shrink-0"
                  >
                    <X className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleMicClick}
                    title="Stop and send"
                    aria-label="Stop and send"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-error)] text-[var(--color-on-error)] transition-all active:scale-95"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                // The composer row is the picker's positioning context: anchoring
                // it here (inset-x-0) instead of to the 36px trigger guarantees
                // it can never extend past the viewport edge.
                <div className="relative flex items-end gap-1">
                  {/* Attach images (≤ 20 MB each, max 4) */}
                  <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      hidden
                      onChange={(e) => handleImageFiles(e.target.files)}
                    />
                    <button
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                      disabled={imageSending || imageAttachments.length >= MAX_IMAGES_PER_MESSAGE}
                      title="Attach images (max 4, each under 20 MB)"
                      aria-label="Attach images"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)] disabled:pointer-events-none disabled:opacity-40"
                    >
                      <Paperclip className="h-[17px] w-[17px]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setEmojiOpen(!emojiOpen)}
                      title="Emoji"
                      aria-label="Emoji"
                      aria-expanded={emojiOpen}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)]"
                    >
                      <Smile className="h-[17px] w-[17px]" />
                    </button>
                    <EmojiPicker
                      isOpen={emojiOpen}
                      onSelect={handleEmojiSelect}
                      onClose={() => setEmojiOpen(false)}
                    />

                    <AutoGrowTextarea
                      ref={inputRef}
                      value={messageInput}
                      onChange={(e) => setMessageInput(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder={audioSending ? 'Sending voice message…' : 'Message…'}
                      readOnly={audioSending}
                      aria-label="Type a message"
                      className="flex-1"
                    />

                    {hasComposerInput ? (
                      <button
                        type="button"
                        onClick={handleSubmit}
                        disabled={imageSending}
                        title={
                          imageAttachments.length > 0
                            ? `Send ${imageAttachments.length} image${imageAttachments.length > 1 ? 's' : ''}`
                            : 'Send'
                        }
                        aria-label="Send"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent)] shadow-[var(--shadow-low)] transition-all hover:bg-[var(--color-accent-hover)] active:scale-95 disabled:pointer-events-none disabled:opacity-50"
                      >
                        {imageSending ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Send className="h-4 w-4 translate-x-px" />
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleMicClick}
                        disabled={audioSending}
                        title="Record a voice message"
                        aria-label="Record a voice message"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)] disabled:pointer-events-none disabled:opacity-50"
                      >
                        {audioSending ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Mic className="h-[17px] w-[17px]" />
                        )}
                      </button>
                    )}
                  </div>
              )}
              {recordingError && <R1Error message={recordingError} />}
            </div>
          </section>
        ) : (
          /* Empty Active State — desktop only (mobile shows the list full-bleed) */
          <div className="hidden flex-1 flex-col items-center justify-center bg-[var(--color-background-surface)] px-8 text-center md:flex">
            <div className="flex h-14 w-14 items-center justify-center rounded-[var(--radius-container,16px)] bg-[var(--color-accent-muted)] text-[var(--color-accent)]">
              <MessageSquarePlus className="h-7 w-7" aria-hidden="true" />
            </div>
            <div className="mt-4 max-w-sm space-y-1.5">
              <p className="r1-kicker text-[var(--color-text-disabled)]">R1 University · Messages</p>
              <h3 className="r1-display text-[22px] text-[var(--color-text-primary)]">Your messages</h3>
              <p className="text-[12.5px] leading-relaxed text-[var(--color-text-secondary)]">
                Select a conversation from the list, or start a new chat to message a friend or classmate.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setNewChatOpen(true)}
              className="mt-5 inline-flex h-10 items-center gap-2 rounded-full bg-[var(--color-accent)] px-5 text-[13px] font-semibold text-[var(--color-on-accent)] transition-colors hover:bg-[var(--color-accent-hover)]"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" /> Start new conversation
            </button>
          </div>
        )}
      </div>

      {/* New Conversation Modal */}
      <NewChatModal
        isOpen={newChatOpen}
        onClose={() => setNewChatOpen(false)}
      />
    </>
  );
}
