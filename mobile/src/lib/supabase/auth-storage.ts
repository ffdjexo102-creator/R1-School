/**
 * Session storage for Supabase Auth.
 *
 * The session (access token, refresh token, user record) is a secret: it is the
 * bearer credential for the whole backend. On native it belongs in the platform
 * keystore — `expo-secure-store` (iOS Keychain / Android Keystore) — not in
 * AsyncStorage, which is plaintext.
 *
 * Why chunking: `expo-secure-store` documents that some iOS releases reject
 * values above roughly 2048 bytes, and a Supabase session (two JWTs plus the
 * user object) routinely exceeds that. Large values are therefore split into
 * fixed-size chunks with a manifest key holding the chunk count. Readers
 * reassemble transparently; writers clear stale chunks so a shrinking session
 * never leaves a tail behind.
 *
 * On web there is no keystore, so the adapter degrades to AsyncStorage (which is
 * `localStorage` on web) — the same trust level as the web app's session cookie.
 */

import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

/** Conservative per-chunk size, comfortably under the documented ~2048 limit. */
export const CHUNK_SIZE = 1800;

/** Suffix appended to a chunk's key: `<key>.chunk.<index>`. */
export const CHUNK_SUFFIX = '.chunk.';

/** Pure: split a value into fixed-size chunks. Exported for tests. */
export function chunkValue(value: string, size: number = CHUNK_SIZE): string[] {
  if (size <= 0) throw new Error('chunk size must be positive');
  if (value.length === 0) return [''];
  const chunks: string[] = [];
  for (let i = 0; i < value.length; i += size) {
    chunks.push(value.slice(i, i + size));
  }
  return chunks;
}

/** Pure: reassemble chunks, returning null when the manifest says "nothing stored". */
export function joinChunks(chunks: (string | null)[], expected: number): string | null {
  if (expected <= 0) return null;
  let out = '';
  for (let i = 0; i < expected; i++) {
    const part = chunks[i];
    if (part === null || part === undefined) return null;
    out += part;
  }
  return out;
}

interface SecureBackend {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

const secureBackend: SecureBackend = {
  get: (key) => SecureStore.getItemAsync(key),
  set: (key, value) => SecureStore.setItemAsync(key, value),
  remove: (key) => SecureStore.deleteItemAsync(key),
};

const webBackend: SecureBackend = {
  get: (key) => AsyncStorage.getItem(key),
  set: (key, value) => AsyncStorage.setItem(key, value),
  remove: (key) => AsyncStorage.removeItem(key),
};

function backend(): SecureBackend {
  return Platform.OS === 'web' ? webBackend : secureBackend;
}

/**
 * Serialise writes per key. Supabase can fire `setItem` for the same key from
 * the auth-state listener while a refresh write is still in flight; without a
 * queue the two could interleave chunk deletes and corrupt the session.
 */
const writeQueues = new Map<string, Promise<void>>();

function enqueue(key: string, work: () => Promise<void>): Promise<void> {
  const previous = writeQueues.get(key) ?? Promise.resolve();
  const next = previous.then(work, work);
  writeQueues.set(
    key,
    next.catch(() => undefined),
  );
  return next;
}

export async function readSessionValue(key: string): Promise<string | null> {
  const store = backend();
  const manifest = await store.get(key);
  if (manifest === null) return null;

  const count = Number.parseInt(manifest, 10);
  // A non-numeric manifest means a value was written before chunking existed
  // (or by another adapter). Treat it as the value itself.
  if (!Number.isFinite(count) || count <= 0) return manifest;

  const chunks = await Promise.all(
    Array.from({ length: count }, (_, i) => store.get(`${key}${CHUNK_SUFFIX}${i}`)),
  );
  return joinChunks(chunks, count);
}

export async function writeSessionValue(key: string, value: string): Promise<void> {
  return enqueue(key, async () => {
    const store = backend();
    const chunks = chunkValue(value);
    for (let i = 0; i < chunks.length; i++) {
      await store.set(`${key}${CHUNK_SUFFIX}${i}`, chunks[i]);
    }
    // Manifest last: a crash mid-write leaves the old manifest (and therefore
    // the old, complete session) rather than a half-written new one.
    await store.set(key, String(chunks.length));
    // Drop any chunks left over from a previously longer session.
    let stale = chunks.length;
    for (;;) {
      const leftover = await store.get(`${key}${CHUNK_SUFFIX}${stale}`);
      if (leftover === null) break;
      await store.remove(`${key}${CHUNK_SUFFIX}${stale}`);
      stale += 1;
    }
  });
}

export async function removeSessionValue(key: string): Promise<void> {
  return enqueue(key, async () => {
    const store = backend();
    const manifest = await store.get(key);
    const count = manifest ? Number.parseInt(manifest, 10) : 0;
    if (Number.isFinite(count) && count > 0) {
      for (let i = 0; i < count; i++) {
        await store.remove(`${key}${CHUNK_SUFFIX}${i}`);
      }
    }
    await store.remove(key);
  });
}

/**
 * The adapter handed to `createClient({ auth: { storage } })`. Satisfies
 * auth-js's `SupportedStorage` interface.
 */
export const secureAuthStorage = {
  getItem: (key: string) => readSessionValue(key),
  setItem: (key: string, value: string) => writeSessionValue(key, value),
  removeItem: (key: string) => removeSessionValue(key),
};