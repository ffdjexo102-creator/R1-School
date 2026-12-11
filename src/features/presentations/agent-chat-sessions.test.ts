// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  chatSessionsStorageKey,
  createChatSession,
  deleteChatSession,
  deriveSessionTitle,
  filterPersistableTurns,
  loadChatSessions,
  saveChatSessions,
} from './agent-chat-sessions';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const memoryStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: memoryStorage,
  });
}

beforeEach(() => {
  if (typeof window.localStorage?.clear !== 'function') {
    installMemoryLocalStorage();
  }
  window.localStorage.clear();
});

afterEach(() => {
  window.localStorage?.clear?.();
});

describe('agent multi-chat session persistence', () => {
  it('derives clean concise titles on word boundaries', () => {
    expect(deriveSessionTitle('')).toBe('New chat');
    expect(deriveSessionTitle('   Build hero slide   ')).toBe('Build hero slide');
    const longTitle = deriveSessionTitle(
      'Create a comprehensive university lecture presentation about thermodynamics and entropy',
      36,
    );
    expect(longTitle.endsWith('…')).toBe(true);
    expect(longTitle.length).toBeLessThanOrEqual(36);
  });

  it('filters out transient run turns and caps persisted history', () => {
    const kept = filterPersistableTurns([
      { kind: 'run' },
      { kind: 'user', text: 'Hi', mode: 'ask' } as never,
      { kind: 'agent', text: 'Hello' } as never,
      { kind: 'done', lines: ['1 slide'], counts: { created: 1, modified: 0, deleted: 0 } } as never,
    ]);
    expect(kept.map((t) => t.kind)).toEqual(['user', 'agent', 'done']);

    const many = Array.from({ length: 80 }, (_, i) => ({
      id: `u-${i}`,
      kind: 'user',
      text: `msg ${i}`,
      mode: 'ask' as const,
    }));
    const capped = filterPersistableTurns(many);
    expect(capped).toHaveLength(60);
    expect(capped[0]?.id).toBe('u-20');
  });

  it('saves and reloads separate multi-chat sessions isolated per presentationId', () => {
    const s1 = createChatSession('Physics cover');
    s1.turns = [{ id: 't1', kind: 'user', text: 'Make cover', mode: 'execute' }];
    const s2 = createChatSession('Charts polish');

    saveChatSessions('deck-a', [s1, s2], s2.id);

    const loadedA = loadChatSessions('deck-a');
    expect(loadedA.sessions).toHaveLength(2);
    expect(loadedA.activeId).toBe(s2.id);
    expect(loadedA.sessions[0]?.turns).toHaveLength(1);

    const loadedB = loadChatSessions('deck-b');
    expect(loadedB.sessions).toHaveLength(1);
    expect(loadedB.sessions[0]?.turns).toEqual([]);
  });

  it('deletes sessions safely and creates a fresh fallback when removing the last chat', () => {
    const s1 = createChatSession('One');
    const s2 = createChatSession('Two');

    const step1 = deleteChatSession([s1, s2], s2.id, s2.id);
    expect(step1.sessions).toHaveLength(1);
    expect(step1.activeId).toBe(s1.id);

    const step2 = deleteChatSession(step1.sessions, s1.id, s1.id);
    expect(step2.sessions).toHaveLength(1);
    expect(step2.sessions[0]?.title).toBe('New chat');
    expect(step2.activeId).toBe(step2.sessions[0]?.id);
  });

  it('recovers gracefully from corrupt localStorage JSON', () => {
    window.localStorage.setItem(chatSessionsStorageKey('deck-bad'), '{broken-json');
    const loaded = loadChatSessions('deck-bad');
    expect(loaded.sessions).toHaveLength(1);
    expect(loaded.sessions[0]?.title).toBe('New chat');
    expect(loaded.activeId).toBe(loaded.sessions[0]?.id);
  });
});
