/**
 * AssistantScreen UI integration tests — end-to-end error differentiation,
 * working Retry without duplicate submissions, reauth prompt, consecutive turns,
 * and account-switch state isolation.
 */

import React from 'react';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '@/design/theme';
import { AppError } from '@/lib/api/errors';
import { I18nProvider } from '@/lib/i18n/provider';
import AssistantScreen from '@/app/(app)/(tabs)/assistant';

const INITIAL_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const authState = {
  user: {
    id: 'user-a',
    email: 'a@r1.edu',
    displayName: 'Student A',
    username: 'student_a',
    bio: '',
    avatarUrl: null,
    roles: ['student'],
  } as { id: string; email: string; displayName: string; username: string; bio: string; avatarUrl: null; roles: string[] } | null,
};

const mockSignOut = jest.fn(async () => undefined);
const mockStreamTutorChat = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockCreateAiConversation = jest.fn<(...args: unknown[]) => Promise<unknown>>(async () => ({
  id: 'conv-1',
  title: 'Test',
  model_name: null,
  persona: 'tutor',
  power_mode: 'max',
  metadata: null,
  created_at: '2026-11-30T10:00:00Z',
  updated_at: '2026-11-30T10:00:00Z',
}));
const mockSaveAiMessage = jest.fn<(...args: unknown[]) => Promise<void>>(async () => undefined);
const mockListAiConversations = jest.fn<(...args: unknown[]) => Promise<unknown[]>>(async () => []);
const mockOpenBrowserAsync = jest.fn<(...args: unknown[]) => Promise<{ type: string }>>(async () => ({
  type: 'cancel',
}));

jest.mock('@/lib/auth/AuthProvider', () => ({
  useAuth: () => ({
    user: authState.user,
    signOut: mockSignOut,
  }),
}));

jest.mock('@/features/assistant/chat-stream', () => ({
  streamTutorChat: (...args: unknown[]) => mockStreamTutorChat(...args),
}));

jest.mock('@/features/assistant/AssistantMarkdown', () => {
  const { Text } = require('react-native');
  return {
    AssistantMarkdown: ({ content }: { content: string }) => <Text>{content}</Text>,
  };
});

jest.mock('@/features/assistant/useKeyboardOverlap', () => ({
  useKeyboardOverlap: () => ({
    containerRef: { current: null },
    keyboardOverlap: 0,
    keyboardVisible: false,
    onContainerLayout: () => undefined,
  }),
}));

jest.mock('@/lib/native/media', () => ({
  captureImageWithCamera: jest.fn(async () => null),
  pickImageFromLibrary: jest.fn(async () => null),
  pickPdfAsDataUrl: jest.fn(async () => null),
  imageUriToDataUrl: jest.fn(async () => ''),
  copyTextToClipboard: jest.fn(async () => true),
}));

jest.mock('expo-web-browser', () => ({
  openBrowserAsync: (...args: unknown[]) => mockOpenBrowserAsync(...args),
}));

jest.mock('@/lib/supabase/ai-tutor', () => ({
  listAiConversations: (...args: unknown[]) => mockListAiConversations(...args),
  getAiMessages: jest.fn(async () => []),
  createAiConversation: (...args: unknown[]) => mockCreateAiConversation(...args),
  saveAiMessage: (...args: unknown[]) => mockSaveAiMessage(...args),
  renameAiConversation: jest.fn(async () => undefined),
  deleteAiConversation: jest.fn(async () => undefined),
  deriveSessionTitle: (s: string) => s.slice(0, 40),
}));

jest.mock('@/lib/supabase/env', () => ({
  API_ORIGIN: 'https://r1.test',
  IS_API_ORIGIN_CONFIGURED: true,
  SUPABASE_URL: 'https://proj.supabase.co',
}));

function renderScreen() {
  return render(
    <SafeAreaProvider initialMetrics={INITIAL_METRICS}>
      <ThemeProvider>
        <I18nProvider>
          <AssistantScreen />
        </I18nProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('AssistantScreen retry, auth errors, multi-turn history, and account switch', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    authState.user = {
      id: 'user-a',
      email: 'a@r1.edu',
      displayName: 'Student A',
      username: 'student_a',
      bio: '',
      avatarUrl: null,
      roles: ['student'],
    };
  });

  it('retries a failed transient turn via Try again, preserves prompt, and saves user + assistant once', async () => {
    mockStreamTutorChat
      .mockRejectedValueOnce(new AppError('offline', { detail: 'Network error' }))
      .mockResolvedValueOnce({
        text: 'Gravity accelerates objects at 9.8 m/s^2.',
        model: 'gemini-3.5-flash-lite',
        ttftMs: 40,
        totalMs: 90,
        aborted: false,
      });

    const view = await renderScreen();
    await fireEvent.changeText(view.getByLabelText('Your question'), 'Explain gravity');
    await fireEvent.press(view.getByLabelText('Send'));

    await waitFor(() => {
      expect(view.getByLabelText('Try again')).toBeTruthy();
    });
    expect(view.getAllByText('Explain gravity')).toHaveLength(1);
    expect(mockSaveAiMessage).not.toHaveBeenCalled();

    await fireEvent.press(view.getByLabelText('Try again'));

    await waitFor(() => {
      expect(view.getByText('Gravity accelerates objects at 9.8 m/s^2.')).toBeTruthy();
    });
    expect(view.queryByLabelText('Try again')).toBeNull();
    // User bubble was not duplicated across the retry
    expect(view.getAllByText('Explain gravity')).toHaveLength(1);

    await waitFor(() => {
      expect(mockSaveAiMessage).toHaveBeenCalledTimes(2);
    });
    const savedRoles = mockSaveAiMessage.mock.calls.map(
      (c) => (c[1] as unknown as { role: string }).role,
    );
    expect(savedRoles).toEqual(['user', 'assistant']);
  });

  it('shows Sign in again (not Try again loop) on terminal 401 unauthorized and calls signOut', async () => {
    mockStreamTutorChat.mockRejectedValueOnce(
      new AppError('unauthorized', {
        status: 401,
        code: 'session_expired',
        detail: 'Authentication required.',
      }),
    );

    const view = await renderScreen();
    await fireEvent.changeText(view.getByLabelText('Your question'), 'Help with calculus');
    await fireEvent.press(view.getByLabelText('Send'));

    await waitFor(() => {
      expect(view.getByLabelText('Sign in again')).toBeTruthy();
    });
    expect(view.queryByLabelText('Try again')).toBeNull();

    await fireEvent.press(view.getByLabelText('Sign in again'));
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  it('shows AI settings action on missing/invalid AI key without Try again or unauthorized', async () => {
    mockStreamTutorChat.mockRejectedValueOnce(
      new AppError('validation', {
        status: 400,
        code: 'ai_key_missing',
        detail: 'AI provider key is not configured.',
      }),
    );

    const view = await renderScreen();
    await fireEvent.changeText(view.getByLabelText('Your question'), 'Hello tutor');
    await fireEvent.press(view.getByLabelText('Send'));

    await waitFor(() => {
      expect(view.getByLabelText('AI settings')).toBeTruthy();
    });
    expect(view.queryByLabelText('Try again')).toBeNull();
    expect(view.queryByLabelText('Sign in again')).toBeNull();
  });

  it('preserves conversation history across consecutive turns and clears state on account switch', async () => {
    mockStreamTutorChat
      .mockResolvedValueOnce({
        text: 'First answer',
        model: 'm1',
        ttftMs: 20,
        totalMs: 40,
        aborted: false,
      })
      .mockResolvedValueOnce({
        text: 'Second answer',
        model: 'm1',
        ttftMs: 20,
        totalMs: 40,
        aborted: false,
      });

    const view = await renderScreen();
    await fireEvent.changeText(view.getByLabelText('Your question'), 'First question');
    await fireEvent.press(view.getByLabelText('Send'));
    await waitFor(() => expect(view.getByText('First answer')).toBeTruthy());

    await fireEvent.changeText(view.getByLabelText('Your question'), 'Follow-up question');
    await fireEvent.press(view.getByLabelText('Send'));
    await waitFor(() => expect(view.getByText('Second answer')).toBeTruthy());

    const secondCallArg = mockStreamTutorChat.mock.calls[1][0] as {
      messages: Array<{ role: string; content: string }>;
    };
    expect(secondCallArg.messages).toEqual([
      { role: 'user', content: 'First question' },
      { role: 'assistant', content: 'First answer' },
      { role: 'user', content: 'Follow-up question' },
    ]);

    // Switch account to user-b -> prior user's messages must vanish immediately
    authState.user = {
      id: 'user-b',
      email: 'b@r1.edu',
      displayName: 'Student B',
      username: 'student_b',
      bio: '',
      avatarUrl: null,
      roles: ['student'],
    };
    await view.rerender(
      <SafeAreaProvider initialMetrics={INITIAL_METRICS}>
        <ThemeProvider>
          <I18nProvider>
            <AssistantScreen />
          </I18nProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );

    await waitFor(() => {
      expect(view.queryByText('First question')).toBeNull();
      expect(view.queryByText('Second answer')).toBeNull();
    });
  });
});
