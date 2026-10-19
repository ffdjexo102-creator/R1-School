/**
 * Session storage.
 *
 * The pure chunking rules are tested directly; the adapter is then exercised
 * against the in-memory keystore stub from `jest.setup.ts`, which proves the
 * parts the pure functions cannot: that a large session round-trips, that a
 * shrinking session leaves no stale chunk behind, and that removal clears
 * everything.
 *
 * On web the adapter uses AsyncStorage instead of the keystore, so the
 * keystore-backed cases are skipped there rather than asserted falsely.
 */

import { beforeEach, describe, expect, it } from '@jest/globals';

import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

import {
  CHUNK_SIZE,
  CHUNK_SUFFIX,
  chunkValue,
  joinChunks,
  readSessionValue,
  removeSessionValue,
  secureAuthStorage,
  writeSessionValue,
} from '../auth-storage';

const keystore = (SecureStore as unknown as { __store: Map<string, string> }).__store;
const describeNative = Platform.OS === 'web' ? describe.skip : describe;

const KEY = 'sb-r1-auth-token';

function repeat(unit: string, times: number): string {
  return unit.repeat(times);
}

describe('chunkValue', () => {
  it('keeps a short value as a single chunk', () => {
    expect(chunkValue('abc')).toEqual(['abc']);
  });

  it('returns a single empty chunk for an empty value', () => {
    expect(chunkValue('')).toEqual(['']);
  });

  it('splits at the default boundary', () => {
    const value = repeat('a', CHUNK_SIZE + 1);
    const chunks = chunkValue(value);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toHaveLength(CHUNK_SIZE);
    expect(chunks[1]).toHaveLength(1);
    expect(chunks.join('')).toBe(value);
  });

  it('handles an exact multiple without an empty trailing chunk', () => {
    const chunks = chunkValue(repeat('a', CHUNK_SIZE * 2));
    expect(chunks).toHaveLength(2);
    expect(chunks.join('')).toBe(repeat('a', CHUNK_SIZE * 2));
  });

  it('honours a custom size and rejects a non-positive one', () => {
    expect(chunkValue('abcde', 2)).toEqual(['ab', 'cd', 'e']);
    expect(() => chunkValue('abc', 0)).toThrow();
    expect(() => chunkValue('abc', -1)).toThrow();
  });
});

describe('joinChunks', () => {
  it('reassembles a complete set', () => {
    expect(joinChunks(['ab', 'cd'], 2)).toBe('abcd');
  });

  it('returns null when the manifest says nothing is stored', () => {
    expect(joinChunks([], 0)).toBeNull();
    expect(joinChunks(['ab'], -1)).toBeNull();
  });

  it('returns null when any chunk is missing rather than a truncated value', () => {
    expect(joinChunks(['ab', null], 2)).toBeNull();
    expect(joinChunks([null, 'cd'], 2)).toBeNull();
  });
});

describeNative('secure store adapter (native)', () => {
  beforeEach(() => {
    keystore.clear();
  });

  it('round-trips a session larger than one chunk', async () => {
    const session = repeat('x', CHUNK_SIZE * 2 + 37);
    await writeSessionValue(KEY, session);
    await expect(readSessionValue(KEY)).resolves.toBe(session);

    // 3 chunks: two full and a remainder.
    expect(keystore.get(KEY)).toBe('3');
    expect(keystore.get(`${KEY}${CHUNK_SUFFIX}0`)).toHaveLength(CHUNK_SIZE);
    expect(keystore.get(`${KEY}${CHUNK_SUFFIX}2`)).toHaveLength(37);
  });

  it('reads back a value written as a single chunk', async () => {
    await writeSessionValue(KEY, 'small');
    expect(keystore.get(KEY)).toBe('1');
    await expect(readSessionValue(KEY)).resolves.toBe('small');
  });

  it('returns null when nothing was ever written', async () => {
    await expect(readSessionValue(KEY)).resolves.toBeNull();
  });

  it('drops stale chunks when the session shrinks', async () => {
    await writeSessionValue(KEY, repeat('x', CHUNK_SIZE * 3));
    expect(keystore.has(`${KEY}${CHUNK_SUFFIX}2`)).toBe(true);

    await writeSessionValue(KEY, 'tiny');
    expect(keystore.get(KEY)).toBe('1');
    expect(keystore.has(`${KEY}${CHUNK_SUFFIX}1`)).toBe(false);
    expect(keystore.has(`${KEY}${CHUNK_SUFFIX}2`)).toBe(false);
    await expect(readSessionValue(KEY)).resolves.toBe('tiny');
  });

  it('treats a non-numeric manifest as a whole legacy value', async () => {
    keystore.set(KEY, 'not-a-count');
    await expect(readSessionValue(KEY)).resolves.toBe('not-a-count');
  });

  it('removes the manifest and every chunk', async () => {
    await writeSessionValue(KEY, repeat('x', CHUNK_SIZE * 2));
    await removeSessionValue(KEY);
    expect(keystore.has(KEY)).toBe(false);
    expect(keystore.has(`${KEY}${CHUNK_SUFFIX}0`)).toBe(false);
    expect(keystore.has(`${KEY}${CHUNK_SUFFIX}1`)).toBe(false);
    await expect(readSessionValue(KEY)).resolves.toBeNull();
  });

  it('exposes the auth-js storage interface', async () => {
    await secureAuthStorage.setItem(KEY, 'via-adapter');
    await expect(secureAuthStorage.getItem(KEY)).resolves.toBe('via-adapter');
    await secureAuthStorage.removeItem(KEY);
    await expect(secureAuthStorage.getItem(KEY)).resolves.toBeNull();
  });

  it('serialises concurrent writes to the same key (no interleaved chunks)', async () => {
    const first = repeat('a', CHUNK_SIZE + 10);
    const second = repeat('b', CHUNK_SIZE + 20);
    await Promise.all([writeSessionValue(KEY, first), writeSessionValue(KEY, second)]);
    // Whichever order the queue chose, the stored session must be exactly one
    // of the two values — never a mixture.
    await expect(readSessionValue(KEY)).resolves.toMatch(/^a+$|^b+$/);
  });
});