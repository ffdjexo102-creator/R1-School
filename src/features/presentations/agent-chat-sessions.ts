// ─── R1 Presentation Studio: multi-chat session persistence per deck ─────────
// Manages Antigravity-style multiple conversation threads scoped per
// presentationId inside localStorage so switching chats or decks never mixes
// transcripts or crashes when storage is restricted/full.

export type PersistedAgentTurn =
  | { id: string; kind: 'user'; text: string; mode: 'ask' | 'execute' }
  | {
      id: string;
      kind: 'agent';
      text: string;
      proposal?: { intent: string; steps: string[]; destructive: boolean };
      needsInput?: string;
    }
  | {
      id: string;
      kind: 'done';
      lines: string[];
      counts: { created: number; modified: number; deleted: number };
    }
  | {
      id: string;
      kind: 'preview';
      lines: string[];
      counts: { created: number; modified: number; deleted: number };
      destructive: boolean;
      operations: unknown[];
    }
  | {
      id: string;
      kind: 'error';
      messages: string[];
      retryText: string;
      mode: 'ask' | 'execute';
    };

export interface AgentChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  turns: PersistedAgentTurn[];
}

interface StoredChatPayload {
  version: 1;
  activeId: string;
  sessions: AgentChatSession[];
}

const MAX_SESSIONS_PER_DECK = 24;
const MAX_TURNS_PER_SESSION = 60;

export function chatSessionsStorageKey(presentationId: string): string {
  const safeId = (presentationId || 'default').replace(/[^A-Za-z0-9_-]/g, '_');
  return `r1-studio-agent-chats-v1:${safeId}`;
}

export function createChatSession(title = 'New chat', now = Date.now()): AgentChatSession {
  const rand = Math.random().toString(36).slice(2, 8);
  return {
    id: `chat-${now.toString(36)}-${rand}`,
    title: title.trim() || 'New chat',
    createdAt: now,
    updatedAt: now,
    turns: [],
  };
}

export function deriveSessionTitle(firstPrompt: string, maxLen = 42): string {
  const clean = String(firstPrompt ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'New chat';
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLen * 0.45) ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[,;:\-—–.]+$/, '').trim()}…`;
}

export function filterPersistableTurns(turns: readonly { kind: string }[]): PersistedAgentTurn[] {
  const out: PersistedAgentTurn[] = [];
  for (const t of turns) {
    if (
      t.kind === 'user' ||
      t.kind === 'agent' ||
      t.kind === 'done' ||
      t.kind === 'preview' ||
      t.kind === 'error'
    ) {
      out.push(t as unknown as PersistedAgentTurn);
    }
  }
  return out.length > MAX_TURNS_PER_SESSION
    ? out.slice(out.length - MAX_TURNS_PER_SESSION)
    : out;
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    const s = window.localStorage;
    if (!s || typeof s.getItem !== 'function' || typeof s.setItem !== 'function') return null;
    return s;
  } catch {
    return null;
  }
}

export function loadChatSessions(presentationId: string): {
  sessions: AgentChatSession[];
  activeId: string;
} {
  const fallback = createChatSession();
  const storage = getSafeStorage();
  if (!storage || !presentationId) {
    return { sessions: [fallback], activeId: fallback.id };
  }
  try {
    const raw = storage.getItem(chatSessionsStorageKey(presentationId));
    if (!raw) return { sessions: [fallback], activeId: fallback.id };
    const parsed = JSON.parse(raw) as Partial<StoredChatPayload> | null;
    if (!parsed || !Array.isArray(parsed.sessions) || parsed.sessions.length === 0) {
      return { sessions: [fallback], activeId: fallback.id };
    }
    const valid = parsed.sessions
      .filter(
        (s): s is AgentChatSession =>
          Boolean(s && typeof s.id === 'string' && typeof s.title === 'string' && Array.isArray(s.turns)),
      )
      .slice(0, MAX_SESSIONS_PER_DECK)
      .map((s) => ({
        ...s,
        turns: filterPersistableTurns(s.turns),
      }));
    if (valid.length === 0) {
      return { sessions: [fallback], activeId: fallback.id };
    }
    const active = valid.some((s) => s.id === parsed.activeId) ? String(parsed.activeId) : valid[0].id;
    return { sessions: valid, activeId: active };
  } catch {
    return { sessions: [fallback], activeId: fallback.id };
  }
}

export function saveChatSessions(
  presentationId: string,
  sessions: readonly AgentChatSession[],
  activeId: string,
): void {
  const storage = getSafeStorage();
  if (!storage || !presentationId) return;
  try {
    const capped = sessions.slice(0, MAX_SESSIONS_PER_DECK).map((s) => ({
      ...s,
      turns: filterPersistableTurns(s.turns),
    }));
    const payload: StoredChatPayload = {
      version: 1,
      activeId,
      sessions: capped,
    };
    storage.setItem(chatSessionsStorageKey(presentationId), JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private mode failures cleanly
  }
}

export function deleteChatSession(
  sessions: readonly AgentChatSession[],
  idToDelete: string,
  activeId: string,
): { sessions: AgentChatSession[]; activeId: string } {
  const remaining = sessions.filter((s) => s.id !== idToDelete);
  if (remaining.length === 0) {
    const fresh = createChatSession();
    return { sessions: [fresh], activeId: fresh.id };
  }
  const nextActive = remaining.some((s) => s.id === activeId) ? activeId : remaining[0].id;
  return { sessions: remaining, activeId: nextActive };
}
