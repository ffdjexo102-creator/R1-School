import React from 'react';
import { act, render } from '@testing-library/react-native';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockGetInitialURL = jest.fn<() => Promise<string | null>>();
const mockAddEventListener = jest.fn();
const mockPush = jest.fn();

jest.mock('expo-linking', () => ({
  getInitialURL: () => mockGetInitialURL(),
  addEventListener: (...args: unknown[]) => mockAddEventListener(...args),
}));

jest.mock('expo-router', () => ({
  router: {
    push: (...args: unknown[]) => mockPush(...args),
    replace: jest.fn(),
  },
}));

import { extractR1ptIntentUri, useR1ptIntentLink } from '../use-r1pt-intent-link';

function Harness() {
  useR1ptIntentLink();
  return null;
}

describe('Phase 6.1 — Android .r1pt Intent Link Handling', () => {
  let listener: ((event: { url: string }) => void) | null = null;

  beforeEach(() => {
    mockGetInitialURL.mockReset();
    mockAddEventListener.mockReset();
    mockPush.mockReset();
    listener = null;
    mockAddEventListener.mockImplementation((_ev: unknown, cb: unknown) => {
      listener = cb as (event: { url: string }) => void;
      return { remove: jest.fn() };
    });
  });

  it('accepts content://, file://...r1pt, and r1university://offline-presentation URIs while rejecting remote/unsafe links', () => {
    const contentUri = 'content://com.android.providers.downloads.documents/document/raw%3A%2Fstorage%2Flecture.r1pt';
    const fileUri = 'file:///storage/emulated/0/Download/deck.r1pt';
    const appUri = `r1university://offline-presentation?uri=${encodeURIComponent(contentUri)}`;

    expect(extractR1ptIntentUri(contentUri)).toBe(contentUri);
    expect(extractR1ptIntentUri(fileUri)).toBe(fileUri);
    expect(extractR1ptIntentUri(appUri)).toBe(contentUri);

    expect(extractR1ptIntentUri('https://example.com/malicious.r1pt')).toBeNull();
    expect(extractR1ptIntentUri('http://127.0.0.1/malicious.r1pt')).toBeNull();
    expect(extractR1ptIntentUri('javascript:alert(1)')).toBeNull();
    expect(extractR1ptIntentUri('file:///data/data/com.r1/shared_prefs/secret.xml')).toBeNull();
    expect(extractR1ptIntentUri('r1university://auth-callback?code=abc')).toBeNull();
    expect(
      extractR1ptIntentUri('r1university://offline-presentation?uri=https%3A%2F%2Fevil.example%2Fdeck.r1pt'),
    ).toBeNull();
  });

  it('routes cold-start and warm-start Android VIEW intents once into /offline-presentation', async () => {
    const coldContent = 'content://media/external/file/42';
    const warmFile = 'file:///storage/emulated/0/Download/physics.r1pt';
    mockGetInitialURL.mockResolvedValueOnce(coldContent);

    render(<Harness />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith(`/offline-presentation?uri=${encodeURIComponent(coldContent)}`);

    // Duplicate delivery of the exact same URI is ignored
    act(() => {
      listener?.({ url: coldContent });
    });
    expect(mockPush).toHaveBeenCalledTimes(1);

    // Non-r1pt auth deep link ignored cleanly; new .r1pt intent pushes once
    act(() => {
      listener?.({ url: 'r1university://auth-callback?code=xyz' });
      listener?.({ url: warmFile });
    });
    expect(mockPush).toHaveBeenCalledTimes(2);
    expect(mockPush).toHaveBeenLastCalledWith(`/offline-presentation?uri=${encodeURIComponent(warmFile)}`);
  });
});
