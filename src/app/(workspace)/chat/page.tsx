'use client';

import React, { useState, useRef, useEffect, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Search,
  Send,
  Phone,
  Video,
  MoreHorizontal,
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
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { useChat, ChatContact } from '@/context/ChatContext';
import { useAuth } from '@/context/AuthContext';
import { getAllRegisteredAccounts } from '@/lib/user-registry';
import { uploadChatAudio, getChatAudioUrl, uploadChatImage, getChatImageUrl, isChatImageMedia } from '@/lib/supabase/social';
import ChatAvatar, { getInitials } from '@/components/chat/ChatAvatar';
import Lightbox from '@/components/ui/Lightbox';
import { MAX_IMAGES_PER_MESSAGE, validateChatImage } from '@/lib/ai/gemini';
import { useKeyboardOverlap } from '@/lib/hooks/useKeyboardOverlap';
import { detectContentDir } from '@/lib/i18n/direction';

interface ImageAttachment {
  id: string;
  file: File;
  dataUrl: string;
}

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
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-md w-full space-y-5 border border-slate-200 dark:border-slate-800 shadow-elevated relative animate-in fade-in zoom-in-95 max-h-[85vh] flex flex-col">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
        >
          <X className="h-5 w-5" />
        </button>

        <div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {modalMode === 'group' ? 'Create a Group Chat' : 'Start New Conversation'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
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
        <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold">
          {(['dm', 'group'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setModalMode(m);
                setErrorMsg('');
              }}
              className={cn(
                'flex-1 py-2 rounded-lg transition-colors',
                modalMode === m
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200',
              )}
            >
              {m === 'dm' ? 'Direct message' : 'New group'}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-400 text-xs flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Group name input */}
        {modalMode === 'group' && (
          <div>
            <Input
              placeholder="Group name (e.g. Math Study Group)…"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              className="h-11 text-xs bg-slate-50 dark:bg-slate-800 dark:border-slate-700"
            />
            <p className="text-[10px] text-slate-400 mt-1">
              {selectedMembers.size > 0
                ? `${selectedMembers.size} member${selectedMembers.size === 1 ? '' : 's'} selected`
                : 'Select members below'}
            </p>
          </div>
        )}

        {/* Contact search */}
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Search by name or username (@username)..."
            value={contactSearch}
            onChange={(e) => setContactSearch(e.target.value)}
            className="pl-10 h-11 text-xs bg-slate-50 dark:bg-slate-800 dark:border-slate-700"
          />
        </div>

        {/* Contact list */}
        <div className="flex-1 overflow-y-auto space-y-2 min-h-0 max-h-64 pr-1">
          {filteredUsers.length > 0 ? (
            filteredUsers.map((regUser: any) => {
              const name =
                regUser.displayName ||
                regUser.display_name ||
                regUser.name ||
                regUser.username ||
                'Student';
              return (
                <div
                  key={regUser.id}
                  className="flex items-center justify-between p-3 rounded-2xl border border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-all"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <ChatAvatar
                      name={name}
                      avatarUrl={regUser.avatarUrl || regUser.avatar_url}
                      className="h-10 w-10 text-xs"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        @{regUser.username || 'student'}
                      </p>
                    </div>
                  </div>

                  {modalMode === 'dm' ? (
                    <Button
                      size="sm"
                      onClick={() => handleStartDM(regUser)}
                      className="h-9 text-xs font-semibold px-3 gap-1 bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" /> Start Chat
                    </Button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleMember(regUser.id)}
                      aria-label="Toggle member"
                      className={cn(
                        'h-8 w-8 rounded-lg border-2 flex items-center justify-center shrink-0 transition-colors',
                        selectedMembers.has(regUser.id)
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'border-slate-300 dark:border-slate-600 text-transparent hover:border-indigo-400',
                      )}
                    >
                      <Check className="h-4 w-4" />
                    </button>
                  )}
                </div>
              );
            })
          ) : listLoading ? (
            <div className="text-center py-6 space-y-2">
              <User className="h-8 w-8 text-slate-400 mx-auto animate-pulse" />
              <p className="text-xs text-slate-500 dark:text-slate-400">Loading your friends...</p>
            </div>
          ) : (
            <div className="text-center py-6 space-y-2">
              <User className="h-8 w-8 text-slate-400 mx-auto" />
              <p className="text-xs text-slate-500 dark:text-slate-400">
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
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button
              onClick={handleAddCustomContact}
              className="w-full h-10 font-semibold text-xs gap-2"
            >
              <UserPlus className="h-4 w-4" /> Start Direct Chat with "{contactSearch.trim()}"
            </Button>
          </div>
        )}

        {/* Group footer */}
        {modalMode === 'group' && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button
              onClick={handleCreateGroup}
              disabled={creatingGroup || !groupName.trim() || selectedMembers.size === 0}
              className="w-full h-10 font-semibold text-xs gap-2"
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
    <div className="absolute bottom-full mb-2 left-0 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-elevated p-3 w-64 z-50">
      <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Emoji</span>
        <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-8 gap-1">
        {EMOJI_LIST.map((em) => (
          <button
            key={em}
            onClick={() => {
              onSelect(em);
              onClose();
            }}
            className="h-8 w-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-base transition-colors"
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
    <div className="absolute right-0 top-full mt-1 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-elevated p-2 w-52 z-50 space-y-1">
      <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 mb-1">
        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
          {room.isGroup ? 'Group Options' : 'Chat Options'}
        </p>
        {room.isGroup && (
          <p className="text-[10px] text-slate-400 mt-0.5">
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
        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors text-left disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed"
      >
        <Trash2 className="h-3.5 w-3.5 text-red-500" /> Delete {room.isGroup ? 'Group' : 'Conversation'}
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

  // When a local preview URL exists (message just sent, upload still in
  // flight) the bubble renders instantly instead of waiting on the signed URL.
  useEffect(() => {
    if (previewMediaUrl) {
      setStatus('ready');
      setSrc(previewMediaUrl);
      return;
    }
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
  }, [src]);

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
    void el.play();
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
    <div className="flex items-center gap-2.5 select-none min-w-[200px] sm:min-w-[240px]">
      <button
        type="button"
        onClick={togglePlay}
        disabled={status !== 'ready'}
        aria-label={playing ? 'Pause voice message' : 'Play voice message'}
        className={cn(
          'h-9 w-9 shrink-0 rounded-full flex items-center justify-center transition-all active:scale-95',
          isMe
            ? 'bg-white/25 text-white hover:bg-white/35 backdrop-blur-sm'
            : 'bg-primary text-white shadow-sm hover:bg-primary/90',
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
          <div className="flex items-center gap-1 text-[10px] text-red-400 py-1">
            <AlertCircle className="h-3 w-3 shrink-0" />
            <span className="truncate">Playback unavailable</span>
            <button
              type="button"
              onClick={() => setAttempt((a) => a + 1)}
              className="ml-auto flex items-center gap-1 font-semibold text-red-500 hover:text-red-400"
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
                'relative h-5 flex items-center',
                status === 'ready' ? 'cursor-pointer' : 'cursor-default',
              )}
            >
              <div
                className={cn(
                  'relative w-full h-1.5 rounded-full overflow-visible',
                  status === 'loading' &&
                    'bg-white/15 dark:bg-slate-600/40 animate-pulse',
                  status === 'ready' &&
                    (isMe
                      ? 'bg-white/25'
                      : 'bg-slate-200 dark:bg-slate-600'),
                )}
              >
                {status === 'ready' && (
                  <>
                    <div
                      className={cn(
                        'absolute inset-y-0 left-0 rounded-full h-full',
                        isMe ? 'bg-white' : 'bg-primary dark:bg-blue-400',
                      )}
                      style={{ width: `${progressPct}%`, transition: 'width 0.15s linear' }}
                    />
                    <div
                      className={cn(
                        'absolute top-1/2 -translate-y-1/2 rounded-full shadow-sm',
                        isMe ? 'bg-white' : 'bg-primary dark:bg-blue-400',
                      )}
                      style={{
                        left: `${progressPct}%`,
                        transform: 'translate(-50%, -50%)',
                        width: 8,
                        height: 8,
                      }}
                    />
                  </>
                )}
              </div>
            </div>
            <div className="flex justify-between text-[9px] tabular-nums mt-0.5">
              <span className={isMe ? 'text-white/75' : 'text-slate-400 dark:text-slate-500'}>
                {status === 'ready' ? formatClock(current) : '--:--'}
              </span>
              <span
                className={cn(
                  isMe ? 'text-white/75' : 'text-slate-400 dark:text-slate-500',
                  status !== 'ready' && 'opacity-0',
                )}
              >
                {formatClock(duration)}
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
      <div className="w-52 flex items-center gap-1.5 py-1 text-[10px] text-red-400">
        <AlertCircle className="h-3 w-3 shrink-0" />
        <span className="truncate">Image unavailable</span>
        <button
          type="button"
          onClick={() => setAttempt((a) => a + 1)}
          className="ml-auto flex items-center gap-1 font-semibold text-red-500 hover:text-red-400"
        >
          <RotateCw className="h-2.5 w-2.5" /> Retry
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      {status === 'loading' ? (
        <div className="w-52 sm:w-60 h-40 rounded-xl bg-slate-200 dark:bg-slate-700 animate-pulse flex items-center justify-center">
          <ImageIcon
            className={cn(
              'h-6 w-6',
              isMe ? 'text-white/60' : 'text-slate-400 dark:text-slate-500',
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
              'max-h-72 w-full max-w-[280px] object-cover rounded-xl border cursor-zoom-in transition-transform hover:scale-[1.01]',
              isMe
                ? 'border-white/20'
                : 'border-slate-200 dark:border-slate-700',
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

  const [messageInput, setMessageInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [roomMenuOpen, setRoomMenuOpen] = useState(false);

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

  // Kill any active recording when the room changes or the component unmounts
  useEffect(() => {
    return () => {
      audioChunksRef.current = [];
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
      recorderRef.current = null;
    };
  }, []);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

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

  const handleEmojiSelect = (emoji: string) => {
    setMessageInput((prev) => prev + emoji);
    inputRef.current?.focus();
  };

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
        mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        setIsRecording(false);
        const parts = audioChunksRef.current;
        audioChunksRef.current = [];
        const discarded = discardRef.current;
        discardRef.current = false;
        const blob = new Blob(parts, { type: mime });
        if (discarded) return;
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
          uploadedPath = await uploadChatAudio(activeRoomId, blob);
          await sendMessage(activeRoomId, '', uploadedPath, previewUrl);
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

  return (
    <>
      <div
  className="h-full flex bg-white dark:bg-slate-900 overflow-hidden workspace-mobile-bottom"
  style={keyboardOverlap > 0 ? { paddingBottom: `${keyboardOverlap}px` } : undefined}
>
        {/* ═══════════ LEFT SIDEBAR ═══════════ */}
        <div
          className={cn(
            'w-80 border-r border-slate-200 dark:border-slate-800 flex flex-col bg-white dark:bg-slate-900 shrink-0 transition-all',
            activeRoomId ? 'hidden md:flex' : 'flex w-full md:w-80',
          )}
        >
          {/* Sidebar Header with Prominent Blue New Chat Button */}
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-3 shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-slate-900 dark:text-slate-100 text-base">Messages</h2>
                {totalUnread > 0 && (
                  <span className="h-5 min-w-[20px] px-1 rounded-full bg-primary text-white text-[10px] font-bold flex items-center justify-center">
                    {totalUnread}
                  </span>
                )}
              </div>

              {/* Blue New Chat Button */}
              <Button
                onClick={() => setNewChatOpen(true)}
                className="bg-primary hover:bg-blue-700 text-white font-semibold text-xs gap-1.5 px-3 py-1.5 rounded-xl shadow-sm"
              >
                <Plus className="h-3.5 w-3.5" /> New Chat
              </Button>
            </div>

            {/* Conversation Search Input */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <Input
                type="search"
                placeholder="Search conversations..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 h-9 text-xs bg-slate-50 dark:bg-slate-800 dark:border-slate-700"
              />
            </div>
          </div>

          {/* Conversations List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {previews.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-xs text-slate-400">No conversations yet.</p>
                <Button
                  size="sm"
                  onClick={() => setNewChatOpen(true)}
                  className="text-xs font-semibold gap-1.5 bg-primary text-white"
                >
                  <Plus className="h-3.5 w-3.5" /> Start First Chat
                </Button>
              </div>
            ) : (
              previews.map(({ room, lastMessage, lastMessageTime, unreadCount }) => {
                const isActive = room.id === activeRoomId;
                const online = isContactOnline(room.id);

                return (
                  <button
                    key={room.id}
                    onClick={() => setActiveRoomId(room.id)}
                    className={cn(
                      'w-full p-3.5 flex items-start gap-3 text-left transition-colors relative',
                      isActive
                        ? 'bg-blue-50/70 dark:bg-blue-950/40 border-l-4 border-primary'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50 border-l-4 border-transparent',
                    )}
                  >
                    {/* Room Avatar */}
                    <ChatAvatar
                      name={room.name}
                      avatarUrl={room.avatarUrl}
                      className="h-10 w-10 text-xs"
                      online={!room.isGroup && online}
                    />

                    {/* Room Info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-0.5">
                        <p className="font-semibold text-slate-900 dark:text-slate-100 text-xs truncate">
                          {room.name}
                        </p>
                        <span className="text-[10px] text-slate-400 shrink-0 ml-2">
                          {lastMessageTime}
                        </span>
                      </div>

                      <div className="flex items-center justify-between">
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate pr-2">
                          {lastMessage}
                        </p>
                        {unreadCount > 0 && (
                          <span className="h-4 min-w-[16px] px-1 rounded-full bg-primary text-white text-[9px] font-bold flex items-center justify-center shrink-0">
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
        </div>

        {/* ═══════════ MAIN CHAT THREAD ═══════════ */}
        {activeRoom ? (
          <div className="flex-1 flex flex-col bg-slate-50/30 dark:bg-slate-950/30 min-w-0">
            {/* Header */}
            <div className="h-16 px-6 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  onClick={() => setActiveRoomId(null)}
                  className="md:hidden text-slate-400 hover:text-slate-600 mr-1"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <ChatAvatar
                  name={activeRoom.name}
                  avatarUrl={activeRoom.avatarUrl}
                  className="h-9 w-9 text-xs"
                  online={!activeRoom.isGroup && isContactOnline(activeRoom.id)}
                />
                <div className="min-w-0">
                  <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm truncate">
                    {activeRoom.name}
                  </h3>
                  <p className="text-[10px] text-slate-400 truncate">
                    {activeRoom.isGroup
                      ? `${activeRoom.participants.length} members`
                      : isContactOnline(activeRoom.id)
                      ? 'Online'
                      : 'Offline'}
                  </p>
                </div>
              </div>

              {/* Room Actions */}
              <div className="flex items-center gap-1 relative">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-slate-400 hover:text-slate-600"
                  onClick={() => setRoomMenuOpen(!roomMenuOpen)}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
                <RoomMenu
                  isOpen={roomMenuOpen}
                  onClose={() => setRoomMenuOpen(false)}
                  onDelete={() => deleteRoom(activeRoom.id)}
                  room={activeRoom}
                  currentUserId={user?.id}
                />
              </div>
            </div>

            {/* Messages Area */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {activeMessages.map((msg, idx) => {
                const isMe = user?.id ? msg.senderId === user.id : msg.senderId === 'me';
                const showDate = shouldShowDateSeparator(idx);

                return (
                  <React.Fragment key={msg.id}>
                    {showDate && (
                      <div className="flex items-center justify-center my-4">
                        <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-1 rounded-full uppercase tracking-wider">
                          {getDateLabel(msg.timestamp)}
                        </span>
                      </div>
                    )}

                    <div
                      className={cn(
                        'flex gap-2.5 max-w-[80%] group/message',
                        isMe ? 'ml-auto flex-row-reverse' : '',
                      )}
                    >
                      {!isMe && (
                        <ChatAvatar
                          name={msg.senderName || activeRoom.name}
                          avatarUrl={senderAvatarUrl(msg.senderId)}
                          className="h-7 w-7 text-[10px] mt-1"
                        />
                      )}

                      <div className="space-y-1">
                        {isMe && (
                          <button
                            type="button"
                            onClick={() => deleteMessage(msg.id, activeRoomId!, msg.mediaUrl)}
                            className="float-right -mt-0.5 -mr-1 md:opacity-0 md:group-hover/message:opacity-100 text-slate-400 hover:text-red-500 transition-opacity p-1"
                            title="Delete message"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
<div
                            className={cn(
                              'p-3.5 rounded-2xl text-xs leading-relaxed shadow-xs',
                              isMe
                                ? 'bg-primary text-white rounded-br-none'
                                : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-100 dark:border-slate-700 rounded-bl-none',
                            )}
                          >
                            {msg.mediaUrl && isChatImageMedia(msg.mediaUrl) ? (
                              <ChatImageBubble
                                mediaUrl={msg.mediaUrl}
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
                              <p dir={detectContentDir(msg.text)} className="whitespace-pre-line break-words">
                                {msg.text}
                              </p>
                            )}
                          </div>
                        <div
                          className={cn(
                            'flex items-center gap-1 text-[9px] text-slate-400',
                            isMe ? 'justify-end' : '',
                          )}
                        >
                          <span>{msg.displayTime}</span>
                          {isMe && (
                            <CheckCheck className="h-3 w-3 text-blue-300" />
                          )}
                        </div>
                      </div>
                      {isMe && (
                        <ChatAvatar
                          name={user?.displayName || 'You'}
                          avatarUrl={user?.avatarUrl}
                          className="h-7 w-7 text-[10px] mt-1"
                        />
                      )}
                    </div>
                  </React.Fragment>
                );
              })}

              <div ref={messagesEndRef} />
            </div>

            {/* Input Bar */}
            <div className="p-4 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 shrink-0">
              {/* Image previews */}
              {imageAttachments.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pb-2.5">
                  {imageAttachments.map((a) => (
                    <div key={a.id} className="relative group/att">
                      <img
                        src={a.dataUrl}
                        alt={a.file.name}
                        className="h-14 w-14 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                      />
                      <button
                        type="button"
                        onClick={() => removeImageAttachment(a.id)}
                        className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-slate-900/80 text-white flex items-center justify-center hover:bg-red-600 transition-colors"
                        title="Remove image"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                  <span className="text-[10px] text-slate-400 font-medium">
                    {imageAttachments.length}/{MAX_IMAGES_PER_MESSAGE} images • each under 20 MB
                  </span>
                </div>
              )}
              {imageError && (
                <p className="pb-2 text-[10px] text-red-500 flex items-center gap-1">
                  <AlertCircle className="h-3 w-3" /> {imageError}
                </p>
              )}

              <div className="flex items-center gap-2 relative">
                <div className="relative">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-10 w-10 text-slate-400 hover:text-slate-600"
                    onClick={() => setEmojiOpen(!emojiOpen)}
                  >
                    <Smile className="h-5 w-5" />
                  </Button>
                  <EmojiPicker
                    isOpen={emojiOpen}
                    onSelect={handleEmojiSelect}
                    onClose={() => setEmojiOpen(false)}
                  />
                </div>

                {/* Attach images (≤ 20 MB each, max 4) */}
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={(e) => handleImageFiles(e.target.files)}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-10 w-10 text-slate-400 hover:text-slate-600"
                  title="Send images (max 4, each under 20 MB)"
                  onClick={() => imageInputRef.current?.click()}
                  disabled={isRecording || imageSending || imageAttachments.length >= MAX_IMAGES_PER_MESSAGE}
                >
                  <Paperclip className="h-5 w-5" />
                </Button>

                {isRecording ? (
                  <div className="flex-1 flex items-center gap-3 h-12 px-4 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900/70 shadow-sm">
                    <span className="relative flex h-2.5 w-2.5 shrink-0">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500" />
                    </span>
                    <div className="flex items-end gap-[3px] h-4 shrink-0" aria-hidden>
                      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                        <span
                          key={i}
                          className="eq-bar-fast w-[3px] h-full bg-red-500 rounded-full"
                          style={{
                            animationDelay: `${(i % 4) * 0.15}s`,
                            animationDuration: `${0.5 + (i % 3) * 0.18}s`,
                          }}
                        />
                      ))}
                    </div>
                    <span className="text-xs font-bold text-red-600 dark:text-red-400 tabular-nums shrink-0">
                      {formatClock(recSeconds)}
                    </span>
                    <span className="hidden sm:inline-block text-[10px] font-medium uppercase tracking-widest text-red-500/90 shrink-0">
                      Recording
                    </span>
                    <span className="flex-1" />
                    <button
                      type="button"
                      onClick={handleCancelRecording}
                      title="Discard recording"
                      className="h-8 w-8 rounded-full flex items-center justify-center text-red-400 hover:text-red-600 hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors shrink-0"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleMicClick}
                      title="Stop and send"
                      className="h-9 w-9 rounded-full bg-red-500 text-white hover:bg-red-600 shadow-sm active:scale-95 transition-all flex items-center justify-center shrink-0"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <Input
                      ref={inputRef}
                      value={messageInput}
                      onChange={(e) => setMessageInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                      placeholder={
                        audioSending
                          ? 'Sending voice message…'
                          : 'Type a message...'
                      }
                      readOnly={audioSending}
                      className="flex-1 h-10 bg-slate-50 dark:bg-slate-800 dark:border-slate-700 text-xs"
                    />

                    <Button
                      onClick={handleMicClick}
                      variant="outline"
                      size="icon"
                      title="Record a voice message"
                      disabled={audioSending}
                      className="h-10 w-10 shrink-0 border-slate-200 dark:border-slate-700 text-primary dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-primary"
                    >
                      {audioSending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Mic className="h-4 w-4" />
                      )}
                    </Button>

                    <Button
                      onClick={() => {
                        if (imageAttachments.length === 0) {
                          handleSend();
                          return;
                        }
                        const caption = messageInput.trim();
                        setMessageInput('');
                        void handleSendImages(caption);
                      }}
                      title={imageAttachments.length > 0 ? 'Send images (and text)' : 'Send'}
                      disabled={
                        (!messageInput.trim() && imageAttachments.length === 0) ||
                        imageSending
                      }
                      className="h-10 px-4 font-semibold text-xs gap-1.5 shadow-sm"
                    >
                      {imageSending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}{' '}
                      {imageAttachments.length > 0
                        ? `Send ${imageAttachments.length}`
                        : 'Send'}
                    </Button>
                  </>
                )}
              </div>
              {recordingError && (
                <p className="mt-2 text-[10px] text-red-500 flex items-center gap-1">
                  <AlertCircle className="h-3 w-3" /> {recordingError}
                </p>
              )}
            </div>
          </div>
        ) : (
          /* Empty Active State */
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4 bg-slate-50/30 dark:bg-slate-950/30">
            <div className="h-16 w-16 rounded-3xl bg-blue-50 dark:bg-blue-950 text-primary dark:text-blue-400 border border-blue-100 dark:border-blue-900 flex items-center justify-center shadow-subtle">
              <MessageSquarePlus className="h-8 w-8" />
            </div>
            <div className="space-y-1 max-w-sm">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Your Messages</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Select a conversation from the sidebar or click <span className="font-semibold text-primary">+ New Chat</span> to message a registered user.
              </p>
            </div>
            <Button
              onClick={() => setNewChatOpen(true)}
              className="font-semibold text-xs gap-2 bg-primary text-white shadow-sm"
            >
              <Plus className="h-4 w-4" /> Start New Conversation
            </Button>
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
