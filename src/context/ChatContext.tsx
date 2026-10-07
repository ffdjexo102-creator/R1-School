'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import * as social from '@/lib/supabase/social';
import type { SocialMessage, SocialProfile } from '@/lib/supabase/social';

// ─── Types ─────────────────────────────────────────────────────────────────────

export interface ChatContact {
  id: string;
  name: string;
  avatar: string;       // Initials like "AB"
  avatarUrl?: string;    // Optional image URL
  online: boolean;
  lastSeen?: string;     // "3 min ago", "Yesterday", etc.
  role?: 'student' | 'teacher';
}

export interface ChatRoom {
  id: string;
  isGroup: boolean;
  name: string;
  avatar: string;
  avatarUrl?: string;
  participants: ChatContact[];
  createdAt: string;
  /** Creator profile id — set for group rooms (owner-only delete). */
  creatorId?: string | null;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;      // Profile ID of the sender (legacy 'me' is normalized)
  senderName?: string;
  text: string;
  mediaUrl?: string;
  /** Local object URL / data URL shown instantly while the media upload is
   *  in flight; never persisted. Falls back to mediaUrl when absent. */
  previewMediaUrl?: string;
  isRead: boolean;
  timestamp: string;     // ISO string
  displayTime: string;   // "10:23 AM"
}

export interface ConversationPreview {
  room: ChatRoom;
  lastMessage: string;
  lastMessageTime: string;
  unreadCount: number;
}

export interface ChatUserLite {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string;
}

interface ChatContextType {
  contacts: ChatContact[];
  rooms: ChatRoom[];
  messages: ChatMessage[];
  activeRoomId: string | null;
  setActiveRoomId: (id: string | null, reason?: string) => void;
  getMessagesForRoom: (roomId: string) => ChatMessage[];
  getConversationPreviews: () => ConversationPreview[];
  sendMessage: (roomId: string, text: string, mediaUrl?: string, previewMediaUrl?: string) => Promise<void>;
  markRoomAsRead: (roomId: string) => void;
  createDirectRoom: (contact: ChatContact) => Promise<string>;
  openConversationWithUser: (userId: string, name?: string, avatar?: string, avatarUrl?: string) => Promise<string>;
  createGroupRoom: (name: string, members: { id: string; name: string }[]) => Promise<string>;
  deleteRoom: (roomId: string) => Promise<void>;
  deleteMessage: (messageId: string, roomId: string, mediaUrl?: string | null) => Promise<void>;
  searchConversations: (query: string) => ConversationPreview[];
  getContactById: (id: string) => ChatContact | undefined;
  isContactOnline: (roomId: string) => boolean;
  // Real-backend helpers
  byRealtime: boolean;
  onlineUserIds: Set<string>;
  allUsers: ChatUserLite[];
  refreshAllUsers: () => Promise<void>;
  friendUsers: ChatUserLite[];
  refreshFriends: () => Promise<void>;
}

// ─── Storage keys (offline fallback only) ─────────────────────────────────────

const STORAGE_KEY_CONTACTS = 'r1_school_chat_contacts_v3';
const STORAGE_KEY_ROOMS = 'r1_school_chat_rooms_v3';
const STORAGE_KEY_MESSAGES = 'r1_school_chat_messages_v3';
const LOCAL_PRESENCE_KEY = 'r1_school_local_presence_v1';
const PRESENCE_TTL_MS = 45000;

// ─── Context ───────────────────────────────────────────────────────────────────

const ChatContext = createContext<ChatContextType | undefined>(undefined);

export function ChatProvider({ children }: { children: React.ReactNode }) {
  const { user, session } = useAuth();
  const pathname = usePathname();

  // Only routes that render chat surfaces need the realtime socket. Pages like
  // /ai-tutor, /dashboard or /lab mount ChatProvider (AppShell wraps every
  // protected page) but never consume rooms/messages/presence — subscribing
  // there opens a WebSocket on every page load for nothing (and surfaces
  // connection errors on pages that don't use it).
  const REALTIME_PATHS = ['/chat', '/community', '/gamification'];
  const realtimeActive =
    !!pathname && REALTIME_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  const [contacts, setContacts] = useState<ChatContact[]>([]);
  const [roomsRaw, setRoomsRaw] = useState<ChatRoom[]>([]);
  const [messagesRaw, setMessagesRaw] = useState<ChatMessage[]>([]);
  const [activeRoomIdRaw, setActiveRoomIdRaw] = useState<string | null>(null);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [allUsers, setAllUsers] = useState<ChatUserLite[]>([]);
  const [friendUsers, setFriendUsers] = useState<ChatUserLite[]>([]);

  // True only when the active user profile is the real Supabase session user.
  // (switchAccount sets a local profile while the session may belong to another
  //  account — in that case we stay in local mode so identities never mix.)
  const byRealtime = !!session?.user && user?.id === session.user.id;
  const myId = user?.id || '';

  // Diagnostic tracing (consumers can enable with localStorage 'r1_chat_debug=1'
  // or the query param /chat?debug=1) to capture the exact message lifecycle:
  // optimistic send, INSERT result, realtime echo, reload snapshots, room merges.
  const chatDebug = useRef(false);
  useEffect(() => {
    chatDebug.current =
      (typeof window !== 'undefined' &&
        (window.location.search.includes('debug=1') ||
          localStorage.getItem('r1_chat_debug') === '1')) ||
      false;
    if (!chatDebug.current || typeof window === 'undefined') return;
    // Programmatic Network-tab capture for Supabase requests (debug only):
    // logs method + URL + HTTP status for every request to the REST/realtime
    // endpoints so the failing request is identifiable without DevTools.
    const origFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const resp = await origFetch(input, init);
      const url = String(input);
      if (url.includes('supabase.co')) {
        console.log(
          `[net] ${(init?.method || 'GET').toUpperCase()} ${url} -> ${resp.status} ${resp.statusText}`,
        );
      }
      return resp;
    };
    return () => {
      window.fetch = origFetch;
    };
  }, []);
  const trace = useCallback((tag: string, ...args: unknown[]) => {
    if (chatDebug.current) console.log(`[chat:${tag}]`, ...args);
  }, []);

  // ── Forensic instrumentation ────────────────────────────────────────────────
  // Active-room mirror so the log lines always show which conversation is
  // on screen when a message list change happens.
  const activeRoomIdRef = useRef<string | null>(activeRoomIdRaw);
  activeRoomIdRef.current = activeRoomIdRaw;
  const stateSeq = useRef(0);
  const logState = useCallback(
    (
      scope: 'messages' | 'rooms' | 'active',
      reason: string,
      prev: { id?: string }[],
      next: { id?: string }[],
    ) => {
      if (!chatDebug.current) return;
      const ids = (arr: { id?: string }[]) =>
        arr.length === 0 ? '[]' : `[${arr.map((x) => x.id ?? '?').join(',')}]`;
      const n = stateSeq.current++;
      const t = performance.now() | 0;
      console.log(
        `[chat:state#${n}] +${t}ms ${reason} | scope=${scope} active=${activeRoomIdRef.current ?? 'null'} | ${prev.length}->${next.length} | before=${ids(prev)} after=${ids(next)}`,
      );
    },
    [],
  );
  const logActive = useCallback((reason: string, next: string | null) => {
    if (!chatDebug.current) return;
    const t = performance.now() | 0;
    console.log(
      `[chat:state] +${t}ms ${reason} | scope=active | ${activeRoomIdRef.current ?? 'null'} -> ${next ?? 'null'}`,
    );
  }, []);

  // Instrumented setters: EVERY messages/rooms/activeRoomId write is logged
  // with before/after ids so the exact mutation that removes a message can be
  // pinned down from the console alone.
  const setMessages = useCallback(
    (action: React.SetStateAction<ChatMessage[]>, reason: string) => {
      setMessagesRaw((prev) => {
        const next = typeof action === 'function' ? action(prev) : action;
        logState('messages', reason, prev, next);
        return next;
      });
    },
    [logState],
  );
  const setRooms = useCallback(
    (action: React.SetStateAction<ChatRoom[]>, reason: string) => {
      setRoomsRaw((prev) => {
        const next = typeof action === 'function' ? action(prev) : action;
        logState('rooms', reason, prev, next);
        return next;
      });
    },
    [logState],
  );
  const setActiveRoomId = useCallback(
    (action: React.SetStateAction<string | null>, reason?: string) => {
      setActiveRoomIdRaw((prev) => {
        const next = typeof action === 'function' ? action(prev) : action;
        logActive(reason ?? 'setActiveRoomId:external', next);
        return next;
      });
    },
    [logActive],
  );

  // Value aliases (everything below reads plain `rooms/messages/activeRoomId`)
  const rooms = roomsRaw;
  const messages = messagesRaw;
  const activeRoomId = activeRoomIdRaw;

  // Live snapshots for realtime callbacks
  const roomsRef = useRef<ChatRoom[]>(roomsRaw);
  roomsRef.current = roomsRaw;
  const messagesRef = useRef<ChatMessage[]>(messagesRaw);
  messagesRef.current = messagesRaw;
  const contactsRef = useRef<ChatContact[]>(contacts);
  contactsRef.current = contacts;

  /**
   * Merge database messages into local state WITHOUT ever removing newer state.
   * This is the core fix for the disappearing-message race:
   * a stale reload snapshot can NEVER wipe out messages that were already
   * shown locally (optimistic messages, or rows whose realtime echo was
   * already consumed).
   */
  /**
   * Merge database rooms into local state WITHOUT ever dropping rooms that
   * already exist locally. DB rows are canonical for metadata; anything the
   * DB does NOT know yet (a room the user just opened via the RPC while an
   * older load snapshot was still in flight) is preserved.
   * This kills the disappearing-room race where a stale getMyRooms response
   * replacing the rooms array would unmount the active conversation panel
   * (and the message the user just sent with it).
   */
  const mergeRooms = useCallback((dbRooms: ChatRoom[]) => {
    setRooms((prev) => {
      const byId = new Map<string, ChatRoom>();
      for (const r of dbRooms) byId.set(r.id, r);
      for (const r of prev) if (!byId.has(r.id)) byId.set(r.id, r);
      const merged = Array.from(byId.values());
      if (merged.length === prev.length && merged.every((r, i) => r.id === prev[i].id)) {
        return prev;
      }
      return merged;
    }, 'reload:mergeRooms');
  }, [setRooms]);

  const mergeDbMessages = useCallback(
    (dbMsgs: ChatMessage[]) => {
      setMessages((prev) => {
        if (dbMsgs.length === 0 && prev.length === 0) return prev;
        const byId = new Map<string, ChatMessage>();
        // DB rows first (canonical)
        for (const m of dbMsgs) byId.set(m.id, m);
        // Keep anything local the DB doesn't know yet (pending sends / echo already applied)
        for (const m of prev) if (!byId.has(m.id)) byId.set(m.id, m);
        return Array.from(byId.values());
      }, 'reload:mergeDbMessages');
    },
    [setMessages],
  );

  // ── Small helpers ────────────────────────────────────────────────────────────

  const getInitials = (name: string) => {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return (name[0] || 'U').toUpperCase();
  };

  const formatTime = (d: Date) =>
    d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const toChatMessage = useCallback(
    (m: SocialMessage, senderNames: Map<string, string>): ChatMessage => ({
      id: m.id,
      roomId: m.room_id,
      senderId: m.sender_id,
      senderName: m.sender_id === myId ? 'You' : senderNames.get(m.sender_id) || '',
      text: m.message_text,
      mediaUrl: m.media_url || undefined,
      // The row's is_read is authoritative in BOTH directions: incoming messages
      // are unread until the room is opened, and my own sent messages stay
      // unread until the peer opens the conversation (real read receipts —
      // rendered as single/double check marks on the bubble).
      isRead: m.is_read,
      timestamp: m.created_at,
      displayTime: formatTime(new Date(m.created_at)),
    }),
    [myId],
  );

  const toUserLite = (p: any): ChatUserLite => ({
    id: p.id,
    username: p.username || '',
    displayName: p.display_name || p.username || 'Student',
    avatarUrl: p.avatar_url || '',
  });

  // ── Load every real registered profile (New Conversation / Search pickers) ──
  const refreshAllUsers = useCallback(async () => {
    if (!byRealtime) return;
    try {
      const profiles = await social.getAllProfiles();
      setAllUsers(
        profiles
          .filter((p) => p.id !== myId)
          .map(toUserLite)
          .sort((a, b) => a.displayName.localeCompare(b.displayName)),
      );
    } catch {
      // DB not ready yet - ignore
    }
  }, [byRealtime, myId]);

  // ── Load only ACCEPTED FRIENDS (Chat → New Chat picker must be friends-only) ──
  const refreshFriends = useCallback(async () => {
    if (!byRealtime) return;
    try {
      const friendProfiles = await social.getFriendsProfiles(myId);
      setFriendUsers(
        friendProfiles
          .filter((p) => p.id !== myId)
          .map(toUserLite)
          .sort((a, b) => a.displayName.localeCompare(b.displayName)),
      );
    } catch {
      setFriendUsers([]);
    }
  }, [byRealtime, myId]);

  // ── Local (offline demo) mode: shared localStorage + cross-tab sync ────────
  const loadLocal = useCallback((uid: string) => {
    try {
      const storedContacts = localStorage.getItem(STORAGE_KEY_CONTACTS);
      const storedRooms = localStorage.getItem(STORAGE_KEY_ROOMS);
      const storedMsgs = localStorage.getItem(STORAGE_KEY_MESSAGES);

      const rawContacts: ChatContact[] = storedContacts
        ? JSON.parse(storedContacts)
        : [];
      const rawRooms: ChatRoom[] = storedRooms ? JSON.parse(storedRooms) : [];
      let rawMsgs: ChatMessage[] = storedMsgs ? JSON.parse(storedMsgs) : [];

      // Normalize legacy 'me' sender id to the real current user id
      rawMsgs = rawMsgs.map((m) =>
        m.senderId === 'me' ? { ...m, senderId: uid } : m,
      );

      // Rooms visible to this user = rooms they participate in
      // (or, for old data without self in participants, any direct room)
      const myRooms = rawRooms.filter(
        (r) =>
          r.isGroup ||
          r.participants.some((p) => p.id === uid) ||
          !storedRooms,
      );

      setContacts(rawContacts);
      setRooms(myRooms, 'loadLocal:setRooms');
      setMessages(rawMsgs.filter((m) => myRooms.some((r) => r.id === m.roomId)), 'loadLocal:setMessages');
    } catch {
      setContacts([]);
      setRooms([], 'loadLocal:catchRooms');
      setMessages([], 'loadLocal:catchMessages');
    }
  }, [setRooms, setMessages]);

  // Full room/message reload used by the realtime bootstrap, room-list
  // subscriptions and group creation (createGroupRoom needs to refresh the
  // room list right after the RPC commits). Lives at component level because
  // it must be callable from actions, not only from inside the effect.
  const reloadEverything = useCallback(async () => {
    const loadStart = performance.now();
    trace('reload:start', `+${loadStart | 0}ms`);
    try {
      const dbRooms = await social.getMyRooms(myId);
      trace('reload:getMyRooms-ok', dbRooms.map((r) => r.id), `+${(performance.now() - loadStart) | 0}ms`);

      const roomIds = dbRooms.map((r) => r.id);
      const [participants, msgs] = await Promise.all([
        social.getRoomParticipants(roomIds),
        social.getMessagesForRooms(roomIds),
      ]);
      trace('reload:participants-msgs-ok', `rooms=${roomIds.length} msgs=${msgs.length} +${(performance.now() - loadStart) | 0}ms`);

      const profileIds = Array.from(new Set(participants.map((p) => p.user_id)));
      const senderNames = new Map<string, string>();
      const profileMap = new Map<string, any>();
      if (profileIds.length > 0) {
        const { data } = await social
          .getSupabase()
          .from('profiles')
          .select('id, display_name, username, bio, avatar_url, current_level, xp_total')
          .in('id', profileIds);
        (data || []).forEach((p: SocialProfile) => {
          profileMap.set(p.id, p);
          senderNames.set(p.id, p.display_name || p.username || '');
        });
      }

      const hydratedRooms: ChatRoom[] = [];
      const hydratedContacts: ChatContact[] = [];

      const toContact = (profile: any): ChatContact => {
        const name =
          profile.display_name || profile.username || 'Student';
        return {
          id: profile.id,
          name,
          avatar: getInitials(name),
          avatarUrl: profile.avatar_url || undefined,
          online: false,
          role: 'student',
        };
      };

      for (const dbRoom of dbRooms) {
        const members = participants.filter((p) => p.room_id === dbRoom.id);
        if (dbRoom.is_group) {
          // Group rooms: hydrate every participant we have a profile for.
          const memberContacts = members
            .map((m) => profileMap.get(m.user_id))
            .filter((p) => !!p)
            .map(toContact);
          if (memberContacts.length === 0) continue;
          const groupName = dbRoom.name || 'Group chat';
          hydratedRooms.push({
            id: dbRoom.id,
            isGroup: true,
            name: groupName,
            avatar: getInitials(groupName),
            creatorId: dbRoom.creator_id ?? null,
            participants: memberContacts,
            createdAt: dbRoom.created_at,
          });
          continue;
        }
        const otherId = members.find((p) => p.user_id !== myId)?.user_id;
        if (!otherId) continue;
        const profile = profileMap.get(otherId);
        if (!profile) continue;
        const contact = toContact(profile);
        hydratedRooms.push({
          id: dbRoom.id,
          isGroup: false,
          name: contact.name,
          avatar: contact.avatar,
          avatarUrl: contact.avatarUrl,
          participants: [contact],
          createdAt: dbRoom.created_at,
        });
        hydratedContacts.push(contact);
      }

      mergeRooms(hydratedRooms);
      setContacts(hydratedContacts);
      trace('reload:rooms', hydratedRooms.map((r) => r.id));
      // Merge messages via merge — DB never clobbers locally-seen messages
      mergeDbMessages(msgs.map((m) => toChatMessage(m, senderNames)));
      trace('reload:messages', msgs.map((m) => m.id), `+${(performance.now() - loadStart) | 0}ms`);
    } catch (err) {
      console.error('[chat:reload:caught]', err);
      loadLocal(myId);
    }
  }, [myId, trace, loadLocal, mergeDbMessages, mergeRooms, toChatMessage]);

  // ── Realtime mode: load everything from Supabase + subscribe ──────────────
  useEffect(() => {
    if (!byRealtime || !myId || !realtimeActive) return;
    let cancelled = false;
    const channels: { unsubscribe: () => void }[] = [];

    // Merge a realtime/made-up message into local state (dedupe by id + echo)
    const applyDbMessage = (m: SocialMessage, senderNames: Map<string, string>) => {
      const knownRooms = roomsRef.current.map((r) => r.id);
      if (!knownRooms.includes(m.room_id)) {
        // Room not hydrated yet (e.g. peer just created it). Reload the room list
        // from the DB — the committed message will be picked up by the reload.
        trace('echo:unknown-room', m.room_id, m.id);
        reloadEverything();
        return;
      }

      setMessages((prev) => {
        if (prev.some((x) => x.id === m.id)) {
          trace('echo:dup', m.id);
          // Already have this id: only refresh read state (the fresh row is
          // authoritative — this is what flips a sent message to "read").
          return prev.map((x) =>
            x.id === m.id
              ? { ...x, isRead: m.is_read }
              : x,
          );
        }
        const newMsg = toChatMessage(m, senderNames);
        trace('echo:new', m.id, m.sender_id);
        return [...prev, newMsg];
      }, 'applyDbMessage:INSERT');
    };

    const msgSub = social.subscribeToMessages(
      (payload) => {
        if (payload.eventType === 'INSERT' && payload.new?.id) {
          trace('echo:INSERT', payload.new.id, payload.new.sender_id);
          applyDbMessage(payload.new as SocialMessage, new Map());
        }
        if (payload.eventType === 'UPDATE' && payload.new?.id) {
          trace('echo:UPDATE', payload.new.id);
          setMessages((prev) =>
            prev.map((x) =>
              x.id === (payload.new as SocialMessage).id
                ? { ...x, isRead: (payload.new as SocialMessage).is_read }
                : x,
            ),
            'echo:UPDATE',
          );
        }
        if (payload.eventType === 'DELETE' && payload.old?.id) {
          trace('echo:DELETE', payload.old.id);
          setMessages((prev) => prev.filter((x) => x.id !== payload.old.id), 'echo:DELETE');
        }
      },
      () => {
        /* supabase off - stay local */
      },
    );
    channels.push(msgSub);

    const roomsSub = social.subscribeToMyChatRooms(myId, () => {
      trace('rooms:event');
      reloadEverything();
    });
    channels.push(roomsSub);

    // Profile changes (avatar / display name edits) re-hydrate rooms so the
    // new photo shows up in contacts instantly.
    const profilesSub = social.subscribeToProfiles(() => {
      trace('profiles:event');
      reloadEverything();
    });
    channels.push(profilesSub);

    const presenceSub = social.subscribeToPresence(myId, (online) => {
      setOnlineUserIds(new Set(online));
    });
    channels.push(presenceSub);

    reloadEverything();

    return () => {
      cancelled = true;
      channels.forEach((c) => c?.unsubscribe());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byRealtime, myId, realtimeActive]);

  // ── Local presence heartbeat (two windows in one browser = two live users) ──
  useEffect(() => {
    if (byRealtime || !myId) return;
    const beat = () => {
      try {
        const raw = localStorage.getItem(LOCAL_PRESENCE_KEY);
        const all: { id: string; ts: number }[] = raw ? JSON.parse(raw) : [];
        const clean = all.filter((x) => Date.now() - x.ts < PRESENCE_TTL_MS);
        const idx = clean.findIndex((x) => x.id === myId);
        if (idx >= 0) clean[idx] = { id: myId, ts: Date.now() };
        else clean.push({ id: myId, ts: Date.now() });
        localStorage.setItem(LOCAL_PRESENCE_KEY, JSON.stringify(clean));
        setOnlineUserIds(new Set(clean.map((x) => x.id)));
      } catch {
        /* ignore */
      }
    };
    beat();
    const hb = window.setInterval(beat, 15000);
    return () => window.clearInterval(hb);
  }, [byRealtime, myId]);

  // ── Cross-tab sync for local mode ──────────────────────────────────────────
  useEffect(() => {
    if (byRealtime) return;
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === STORAGE_KEY_ROOMS ||
        e.key === STORAGE_KEY_MESSAGES ||
        e.key === STORAGE_KEY_CONTACTS ||
        e.key === LOCAL_PRESENCE_KEY
      ) {
        if (myId) loadLocal(myId);
        if (e.key === LOCAL_PRESENCE_KEY) {
          try {
            const arr: { id: string; ts: number }[] = e.newValue
              ? JSON.parse(e.newValue)
              : [];
            setOnlineUserIds(
              new Set(
                arr.filter((x) => Date.now() - x.ts < PRESENCE_TTL_MS).map((x) => x.id),
              ),
            );
          } catch {
            /* ignore */
          }
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [byRealtime, myId, loadLocal]);

  // ── Mode switching / hydration ─────────────────────────────────────────────
  useEffect(() => {
    if (!myId) {
      setContacts([]);
      setRooms([], 'mode:clearNoUserRooms');
      setMessages([], 'mode:clearNoUserMessages');
      setAllUsers([]);
      setOnlineUserIds(new Set());
      return;
    }
    if (byRealtime) {
      refreshAllUsers();
      refreshFriends();
    } else {
      loadLocal(myId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byRealtime, myId]);

  // ── Store helpers ───────────────────────────────────────────────────────────

  const getMessagesForRoom = useCallback(
    (roomId: string) =>
      messages
        .filter((m) => m.roomId === roomId)
        .sort(
          (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
        ),
    [messages],
  );

  const getContactById = useCallback(
    (id: string) => contacts.find((c) => c.id === id),
    [contacts],
  );

  const isContactOnline = useCallback(
    (roomId: string) => {
      const room = rooms.find((r) => r.id === roomId);
      if (!room || room.isGroup) return false;
      return room.participants.some(
        (p) => p.id !== myId && (onlineUserIds.has(p.id) || p.online),
      );
    },
    [rooms, onlineUserIds, myId],
  );

  const getConversationPreviews = useCallback((): ConversationPreview[] => {
    const nowMs = Date.now();
    return rooms
      .map((room) => {
        const roomMsgs = getMessagesForRoom(room.id);
        const lastMsg = roomMsgs[roomMsgs.length - 1];
        const unreadCount = roomMsgs.filter(
          (m) => !m.isRead && m.senderId !== myId,
        ).length;

        let lastMsgText = 'No messages yet';
        let lastMsgTime = '';

        if (lastMsg) {
          lastMsgText = lastMsg.mediaUrl
            ? social.isChatImageMedia(lastMsg.mediaUrl)
              ? 'Photo'
              : 'Voice message'
            : lastMsg.senderId === myId
              ? `You: ${lastMsg.text}`
              : lastMsg.text;
          const diffDays = Math.floor((nowMs - new Date(lastMsg.timestamp).getTime()) / 86400000);
          if (diffDays === 0) lastMsgTime = lastMsg.displayTime;
          else if (diffDays === 1) lastMsgTime = 'Yesterday';
          else lastMsgTime = `${Math.max(1, diffDays)}d ago`;
        }

        return {
          room,
          lastMessage: lastMsgText,
          lastMessageTime: lastMsgTime,
          unreadCount,
        };
      })
      .sort((a, b) => {
        const aMsgs = getMessagesForRoom(a.room.id);
        const bMsgs = getMessagesForRoom(b.room.id);
        const aTime = aMsgs.length
          ? new Date(aMsgs[aMsgs.length - 1].timestamp).getTime()
          : 0;
        const bTime = bMsgs.length
          ? new Date(bMsgs[bMsgs.length - 1].timestamp).getTime()
          : 0;
        return bTime - aTime;
      });
  }, [rooms, getMessagesForRoom, myId]);

  const searchConversations = useCallback(
    (query: string): ConversationPreview[] => {
      const previews = getConversationPreviews();
      if (!query.trim()) return previews;
      const q = query.toLowerCase();
      return previews.filter((cp) => {
        const nameMatch = cp.room.name.toLowerCase().includes(q);
        const msgMatch = getMessagesForRoom(cp.room.id).some((m) =>
          m.text.toLowerCase().includes(q),
        );
        return nameMatch || msgMatch;
      });
    },
    [getConversationPreviews, getMessagesForRoom],
  );

  // ── Actions ───────────────────────────────────────────────────────────────

  const sendMessage = useCallback(
    async (roomId: string, text: string, mediaUrl?: string, previewMediaUrl?: string): Promise<void> => {
      if (!text.trim() && !mediaUrl) return;
      const now = new Date();

      if (byRealtime && myId) {
        // REAL message: persisted in the DB, delivered via realtime to the peer
        const optimistic: ChatMessage = {
          id: `temp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          roomId,
          senderId: myId,
          senderName: 'You',
          text: text.trim(),
          mediaUrl,
          previewMediaUrl,
          // Unread until the peer opens the conversation (single check = sent).
          isRead: false,
          timestamp: now.toISOString(),
          displayTime: formatTime(now),
        };
        setMessages((prev) => [...prev, optimistic], 'send:optimistic');
        trace('send:optimistic', optimistic.id, roomId, mediaUrl ? 'audio' : undefined);
        // If the INSERT reply is missing/late, find the committed row (matching
        // sender + text + timestamp) and adopt it so the optimistic copy turns
        // into the real row instead of being dropped or duplicated.
        const adoptMessageFromDb = async (): Promise<void> => {
          try {
            const dbMsgs = await social.getMessagesForRooms([roomId]);
            const committed = dbMsgs.find(
              (m) =>
                m.sender_id === myId &&
                m.message_text === text.trim() &&
                (m.media_url || null) === (mediaUrl || null) &&
                Math.abs(new Date(m.created_at).getTime() - now.getTime()) < 30000,
            );
            mergeDbMessages(dbMsgs.map((m) => toChatMessage(m, new Map())));
            if (committed) {
              const chatMsg = toChatMessage(committed, new Map());
              if (optimistic.previewMediaUrl) {
                // Keep blob URL previews (cheap, stable in-session); drop heavy
                // base64 data-URL previews so the committed row is the source.
                chatMsg.previewMediaUrl = optimistic.previewMediaUrl.startsWith('blob:')
                  ? optimistic.previewMediaUrl
                  : undefined;
              }
              trace('send:adopted-from-db', committed.id, committed.media_url);
              setMessages((prev) => [
                ...prev.filter(
                  (x) => x.id !== optimistic.id && x.id !== committed.id && !(
                    x.roomId === roomId && x.senderId === myId &&
                    x.text === text.trim() &&
                    x.mediaUrl === mediaUrl &&
                    Math.abs(new Date(x.timestamp).getTime() - now.getTime()) < 30000
                  ),
                ),
                chatMsg,
              ], 'send:adopt');
            }
          } catch {
            /* DB unreachable — the finally block reconciles */
          }
        };
        try {
          const saved = await social.sendMessage(roomId, myId, text, mediaUrl);
          if (saved && saved.id) {
            // Replace the optimistic copy with the persisted row — and remove any
            // duplicate the realtime echo may have added (idempotent by id).
            setMessages((prev) => [
              ...prev.filter((x) => x.id !== optimistic.id && x.id !== saved.id),
              {
                ...optimistic,
                id: saved.id,
                timestamp: saved.created_at,
                displayTime: formatTime(new Date(saved.created_at)),
                // see adoptMessageFromDb: blob previews stay, data-URL previews drop
                previewMediaUrl: optimistic.previewMediaUrl?.startsWith('blob:')
                  ? optimistic.previewMediaUrl
                  : undefined,
              },
            ], 'send:committed');
            trace('send:committed', saved.id, saved.media_url);
            return;
          }
          // INSERT responded but carried no row. Find the committed row and
          // adopt it (dedupes); if it is truly absent, keep the optimistic copy
          // rather than dropping a message the user just saw appear.
          await adoptMessageFromDb();
        } catch (err) {
          // The INSERT may still have committed even though the call failed
          // (network chop, PostgREST edge, RLS window). NEVER delete a message
          // the user just sent without checking the DB first.
          console.error('Failed to persist real message:', err);
          trace('send:error-during-insert');
          await adoptMessageFromDb();
        } finally {
          // If neither the DB nor an echo has the message, drop the live copy
          // (the send genuinely failed end-to-end).
          setMessages((prev) => {
            const hasIt = prev.some((x) => x.id === optimistic.id);
            const adopted = prev.some(
              (x) => x.id !== optimistic.id && x.roomId === roomId &&
                x.senderId === myId && x.text === text.trim() &&
                x.mediaUrl === mediaUrl &&
                Math.abs(new Date(x.timestamp).getTime() - now.getTime()) < 30000,
            );
            if (!hasIt || adopted) return prev;
            trace('send:dropping-failed-optimistic', optimistic.id);
            return prev.filter((m) => m.id !== optimistic.id);
          }, 'send:finally-drop');
        }
        return;
      }

      // Local fallback mode: persistent within the browser (shared across tabs)
      const optimistic: ChatMessage = {
        id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        roomId,
        senderId: myId,
        senderName: 'You',
        text: text.trim(),
        mediaUrl,
        previewMediaUrl,
        // Local mode has no peer to read it — "sent", never "read".
        isRead: false,
        timestamp: now.toISOString(),
        displayTime: formatTime(now),
      };
      setMessages((prev) => [...prev, optimistic], 'send:optimistic-local');
      try {
        const storedMsgs = localStorage.getItem(STORAGE_KEY_MESSAGES);
        const prev: ChatMessage[] = storedMsgs ? JSON.parse(storedMsgs) : [];
        // Persist WITHOUT the transient preview (blob URLs die with the tab).
        const persisted: ChatMessage | null = optimistic.previewMediaUrl
          ? { ...optimistic, previewMediaUrl: undefined }
          : null;
        prev.push(persisted ?? optimistic);
        localStorage.setItem(STORAGE_KEY_MESSAGES, JSON.stringify(prev));
      } catch {
        /* ignore */
      }
    },
    [byRealtime, myId, mergeDbMessages, setMessages, toChatMessage, trace],
  );

  const markRoomAsRead = useCallback(
    (roomId: string) => {
      if (byRealtime && myId) {
        social.markRoomRead(roomId, myId).catch(() => {
          /* ignore */
        });
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.roomId === roomId && !m.isRead && m.senderId !== myId
            ? { ...m, isRead: true }
            : m,
        ),
        'markRoomAsRead:markRead',
      );
    },
    [byRealtime, myId, setMessages],
  );

  const createDirectRoom = useCallback(
    async (contact: ChatContact): Promise<string> => {
      if (byRealtime && myId) {
        trace('createDirectRoom:rpc', { targetId: contact.id, myId });
        const roomId = await social.getOrCreateDirectRoom(contact.id);
        // Make sure the conversation shows up in this user's list immediately
        setRooms((prev) => {
          if (prev.some((r) => r.id === roomId)) return prev;
          return [
            {
              id: roomId,
              isGroup: false,
              name: contact.name,
              avatar: contact.avatar,
              avatarUrl: contact.avatarUrl,
              participants: [{ ...contact, online: false }],
              createdAt: new Date().toISOString(),
            },
            ...prev,
          ];
        }, 'createDirectRoom:addRoom');
        setContacts((prev) =>
          prev.some((c) => c.id === contact.id) ? prev : [...prev, { ...contact, online: false }],
        );
        return roomId;
      }

      // Local / fallback room
      const existing = roomsRef.current.find(
        (r) => !r.isGroup && r.participants.some((p) => p.id === contact.id),
      );
      if (existing) return existing.id;

      const newRoom: ChatRoom = {
        id: `room_dm_${Date.now()}`,
        isGroup: false,
        name: contact.name,
        avatar: contact.avatar,
        avatarUrl: contact.avatarUrl,
        participants: [
          {
            id: myId,
            name: 'Me',
            avatar: 'ME',
            online: false,
            role: 'student',
          },
          contact,
        ],
        createdAt: new Date().toISOString(),
      };

      setRooms((prev) => [newRoom, ...prev], 'createDirectRoom:addRoomLocal');
      setContacts((prev) =>
        prev.some((c) => c.id === contact.id) ? prev : [...prev, contact],
      );
      try {
        const storedRooms = localStorage.getItem(STORAGE_KEY_ROOMS);
        const all: ChatRoom[] = storedRooms ? JSON.parse(storedRooms) : [];
        all.push(newRoom);
        localStorage.setItem(STORAGE_KEY_ROOMS, JSON.stringify(all));
        const storedContacts = localStorage.getItem(STORAGE_KEY_CONTACTS);
        const allContacts: ChatContact[] = storedContacts
          ? JSON.parse(storedContacts)
          : [];
        if (!allContacts.some((c) => c.id === contact.id)) {
          allContacts.push(contact);
          localStorage.setItem(STORAGE_KEY_CONTACTS, JSON.stringify(allContacts));
        }
      } catch {
        /* ignore */
      }
      return newRoom.id;
    },
    [byRealtime, myId, setRooms, trace],
  );

  /**
   * UNIFIED direct-message entry point (used by Community → Message and
   * Chat → New Chat, plus the ?user= / ?room= URL handler on /chat).
   * Creates or reuses the correct 1:1 room and makes it the active
   * conversation so messages can be sent immediately.
   */
  const openConversationWithUser = useCallback(
    async (userId: string, name?: string, avatar?: string, avatarUrl?: string): Promise<string> => {
      trace('openConversationWithUser:enter', { userId, name, myId });
      if (!userId) {
        trace('openConversationWithUser:error', 'missing userId');
        throw new Error('Missing user id for direct message.');
      }
      const resolvedName =
        name ||
        getContactById(userId)?.name ||
        contactsRef.current.find((c) => c.id === userId)?.name ||
        'Student';
      const resolvedAvatarUrl =
        avatarUrl ||
        getContactById(userId)?.avatarUrl ||
        contactsRef.current.find((c) => c.id === userId)?.avatarUrl;
      try {
        const roomId = await createDirectRoom({
          id: userId,
          name: resolvedName,
          avatar: avatar || resolvedName.slice(0, 2).toUpperCase() || 'US',
          avatarUrl: resolvedAvatarUrl,
          online: false,
        });
        trace('openConversationWithUser:room', roomId);
        setActiveRoomId(roomId, 'openConversationWithUser:activate');
        return roomId;
      } catch (err) {
        trace('openConversationWithUser:error', {
          userId,
          myId,
          message: (err as Error)?.message ?? String(err),
        });
        throw err;
      }
    },
    [createDirectRoom, getContactById, myId, setActiveRoomId, trace],
  );

  const deleteRoom = useCallback(
    async (roomId: string) => {
      if (byRealtime) {
        try {
          await social.deleteChatRoom(roomId);
        } catch {
          /* DB unavailable - still remove locally */
        }
      } else {
        try {
          const storedRooms = localStorage.getItem(STORAGE_KEY_ROOMS);
          const storedMsgs = localStorage.getItem(STORAGE_KEY_MESSAGES);
          if (storedRooms) {
            const prevRooms: ChatRoom[] = JSON.parse(storedRooms);
            localStorage.setItem(
              STORAGE_KEY_ROOMS,
              JSON.stringify(prevRooms.filter((r) => r.id !== roomId)),
            );
          }
          if (storedMsgs) {
            const prevMsgs: ChatMessage[] = JSON.parse(storedMsgs);
            localStorage.setItem(
              STORAGE_KEY_MESSAGES,
              JSON.stringify(prevMsgs.filter((m) => m.roomId !== roomId)),
            );
          }
        } catch {
          /* ignore */
        }
      }
      setRooms((prev) => prev.filter((r) => r.id !== roomId), 'deleteRoom:rooms');
      setMessages((prev) => prev.filter((m) => m.roomId !== roomId), 'deleteRoom:messages');
      setActiveRoomId((curr) => (curr === roomId ? null : curr), 'deleteRoom:active');
    },
    [byRealtime, setActiveRoomId, setMessages, setRooms],
  );

  /**
   * Create a group chat room (real mode: SECURITY DEFINER RPC; local mode:
   * in-memory room persisted to localStorage). The creator is added
   * implicitly by the RPC and becomes the room owner.
   */
  const createGroupRoom = useCallback(
    async (name: string, members: { id: string; name: string }[]): Promise<string> => {
      const trimmed = name.trim();
      if (byRealtime && myId) {
        trace('createGroupRoom:rpc', { name: trimmed, members: members.length });
        const roomId = await social.createGroupRoom(trimmed, members.map((m) => m.id));
        trace('createGroupRoom:room', roomId);
        setActiveRoomId(roomId, 'createGroupRoom:activate');
        // Refresh rooms so the group (name + participants) hydrates everywhere.
        reloadEverything().catch(() => {});
        return roomId;
      }

      // Local / fallback group room
      const newRoom: ChatRoom = {
        id: `room_group_${Date.now()}`,
        isGroup: true,
        name: trimmed || 'Group chat',
        avatar: getInitials(trimmed || 'Group chat'),
        creatorId: myId || null,
        participants: [
          { id: myId, name: 'Me', avatar: 'ME', online: false, role: 'student' },
          ...members.map((m) => ({
            id: m.id,
            name: m.name,
            avatar: getInitials(m.name),
            online: false,
            role: 'student' as const,
          })),
        ],
        createdAt: new Date().toISOString(),
      };
      setRooms((prev) => [newRoom, ...prev], 'createGroupRoom:addRoomLocal');
      try {
        const storedRooms = localStorage.getItem(STORAGE_KEY_ROOMS);
        const all: ChatRoom[] = storedRooms ? JSON.parse(storedRooms) : [];
        all.push(newRoom);
        localStorage.setItem(STORAGE_KEY_ROOMS, JSON.stringify(all));
      } catch {
        /* ignore */
      }
      setActiveRoomId(newRoom.id, 'createGroupRoom:activate');
      return newRoom.id;
    },
    [byRealtime, myId, reloadEverything, setActiveRoomId, setRooms, trace],
  );

  const deleteMessage = useCallback(
    async (messageId: string, roomId: string, mediaUrl?: string | null) => {
      const removed = messagesRaw.find((m) => m.id === messageId);
      setMessages((prev) => prev.filter((m) => m.id !== messageId), 'deleteMessage:optimistic');
      try {
        if (byRealtime && myId) {
          await social.deleteChatMessage(messageId);
        } else {
          // Local mode: persist the removal across tabs.
          try {
            const storedMsgs = localStorage.getItem(STORAGE_KEY_MESSAGES);
            if (storedMsgs) {
              const prev: ChatMessage[] = JSON.parse(storedMsgs);
              localStorage.setItem(
                STORAGE_KEY_MESSAGES,
                JSON.stringify(prev.filter((m) => m.id !== messageId)),
              );
            }
          } catch {
            /* ignore */
          }
        }
        // Media objects are best-effort cleanup — the row owns the lifecycle.
        social.deleteChatMedia(mediaUrl).catch(() => {});
      } catch (err) {
        console.error('Failed to delete message:', err);
        if (removed) setMessages((prev) => [...prev, removed], 'deleteMessage:rollback');
      }
    },
    [byRealtime, myId, messagesRaw, setMessages],
  );

  return (
    <ChatContext.Provider
      value={{
        contacts,
        rooms,
        messages,
        activeRoomId,
        setActiveRoomId,
        getMessagesForRoom,
        getConversationPreviews,
        sendMessage,
        markRoomAsRead,
        createDirectRoom,
        openConversationWithUser,
        createGroupRoom,
        deleteRoom,
        deleteMessage,
        searchConversations,
        getContactById,
        isContactOnline,
        byRealtime,
        onlineUserIds,
        allUsers,
        refreshAllUsers,
        friendUsers,
        refreshFriends,
      }}
    >
      {children}
    </ChatContext.Provider>
  );
}

export function useChat() {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used within a ChatProvider');
  return ctx;
}