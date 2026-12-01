/**
 * Comprehensive AI Tutor auth, refresh, 401 vs 403 differentiation, retry,
 * account-switch isolation, and AppState foreground/background regression tests.
 */

import React from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render, waitFor } from '@testing-library/react-native';

import { AppError } from '@/lib/api/errors';
import { AuthProvider } from '@/lib/auth/AuthProvider';
import { en, type MessageKey } from '@/lib/i18n/messages';
import {
  getValidSessionWithAuth,
  isSessionExpiringSoon,
  refreshSessionWithAuth,
  resetSessionRefreshState,
  type AuthClientLike,
} from '@/lib/supabase/session-refresh';
import { streamTutorChat } from '../chat-stream';
import { classifyAssistantError, planRegenerateTurn } from '../error-state';

const mockGetSession = jest.fn<() => Promise<{ data: { session: unknown }; error?: unknown }>>();
const mockRefreshSession = jest.fn<() => Promise<{ data: { session: unknown }; error?: unknown }>>();
const mockStartAutoRefresh = jest.fn();
const mockStopAutoRefresh = jest.fn();
const mockOnAuthStateChange = jest.fn<
  (cb: (event: string, session: unknown) => void) => { data: { subscription: { unsubscribe: () => void } } }
>(() => ({
  data: { subscription: { unsubscribe: jest.fn() } },
}));

jest.mock('@/lib/supabase/client', () => ({
  getSupabaseClient: () => ({
    auth: {
      getSession: () => mockGetSession(),
      refreshSession: () => mockRefreshSession(),
      startAutoRefresh: () => mockStartAutoRefresh(),
      stopAutoRefresh: () => mockStopAutoRefresh(),
      onAuthStateChange: (cb: (event: string, session: unknown) => void) =>
        mockOnAuthStateChange(cb),
    },
  }),
  resetAuthRefreshState: () =>
    (
      jest.requireActual(
        '@/lib/supabase/session-refresh',
      ) as typeof import('@/lib/supabase/session-refresh')
    ).resetSessionRefreshState(),
}));

jest.mock('@/lib/supabase/env', () => ({
  API_ORIGIN: 'https://r1.test',
  IS_API_ORIGIN_CONFIGURED: true,
  SUPABASE_URL: 'https://proj.supabase.co',
}));

jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: jest.fn(),
}));

jest.mock('@/lib/notifications/push-registration', () => ({
  unregisterPushDeviceForUser: jest.fn(async () => undefined),
}));

jest.mock('@/lib/supabase/profile', () => ({
  syncProfileToDb: jest.fn(async () => undefined),
}));

jest.mock('@/lib/auth/profile', () => ({
  buildProfile: jest.fn((u: { id: string; email?: string }) => ({
    id: u.id,
    email: u.email ?? '',
    displayName: 'Student',
    username: 'student',
    bio: '',
    avatarUrl: null,
    roles: ['student'],
  })),
  applyDbRoles: jest.fn(async (p: unknown) => p),
}));

const t = (key: MessageKey) => en[key];

describe('session-refresh single-flight, expiry, and account-switch safety', () => {
  beforeEach(() => {
    resetSessionRefreshState();
    jest.clearAllMocks();
  });

  it('proactively refreshes an expired or soon-to-expire access token before request dispatch', async () => {
    const now = Math.floor(Date.now() / 1000);
    const expiredSession = {
      access_token: 'old-expired-jwt',
      refresh_token: 'ref-1',
      expires_at: now - 120,
      user: { id: 'user-a' },
    };
    const freshSession = {
      access_token: 'fresh-jwt-from-proactive',
      refresh_token: 'ref-2',
      expires_at: now + 3600,
      user: { id: 'user-a' },
    };

    expect(isSessionExpiringSoon(expiredSession, 60, now)).toBe(true);
    expect(isSessionExpiringSoon({ ...expiredSession, expires_at: now + 30 }, 60, now)).toBe(true);
    expect(isSessionExpiringSoon(freshSession, 60, now)).toBe(false);

    const auth: AuthClientLike = {
      getSession: jest.fn(async () => ({ data: { session: expiredSession } })),
      refreshSession: jest.fn(async () => ({ data: { session: freshSession } })),
    };

    const res = await getValidSessionWithAuth(auth);
    expect(res.networkError).toBe(false);
    expect(res.session?.access_token).toBe('fresh-jwt-from-proactive');
    expect(auth.refreshSession).toHaveBeenCalledTimes(1);
  });

  it('deduplicates concurrent refreshSession calls into a single single-flight invocation', async () => {
    let resolveRefresh!: (v: { data: { session: unknown } }) => void;
    const refreshMock = jest.fn(
      () =>
        new Promise<{ data: { session: unknown } }>((resolve) => {
          resolveRefresh = resolve;
        }),
    );
    const auth: AuthClientLike = {
      getSession: jest.fn(async () => ({ data: { session: null } })),
      refreshSession: refreshMock as unknown as AuthClientLike['refreshSession'],
    };

    const p1 = refreshSessionWithAuth(auth, 'user-a');
    const p2 = refreshSessionWithAuth(auth, 'user-a');
    expect(refreshMock).toHaveBeenCalledTimes(1);

    resolveRefresh({
      data: {
        session: {
          access_token: 'shared-fresh-jwt',
          refresh_token: 'ref-2',
          expires_at: 9_999_999_999,
          user: { id: 'user-a' },
        },
      },
    });

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.session?.access_token).toBe('shared-fresh-jwt');
    expect(r2.session?.access_token).toBe('shared-fresh-jwt');
  });

  it('prevents account-switch session reuse when resetSessionRefreshState fires mid-refresh', async () => {
    let resolveUserARefresh!: (v: { data: { session: unknown } }) => void;
    const auth: AuthClientLike = {
      getSession: jest.fn(async () => ({ data: { session: null } })),
      refreshSession: jest.fn(
        () =>
          new Promise((resolve) => {
            resolveUserARefresh = resolve;
          }),
      ) as unknown as AuthClientLike['refreshSession'],
    };

    const pendingA = refreshSessionWithAuth(auth, 'user-a');
    // User A signs out / switches to User B while refresh is still in flight
    resetSessionRefreshState();

    resolveUserARefresh({
      data: {
        session: {
          access_token: 'user-a-stale-token',
          user: { id: 'user-a' },
        },
      },
    });

    const resultA = await pendingA;
    expect(resultA.session).toBeNull();

    // Even if refresh resolves without epoch reset, mismatched user id is rejected
    const wrongUserAuth: AuthClientLike = {
      getSession: jest.fn(async () => ({ data: { session: null } })),
      refreshSession: jest.fn(async () => ({
        data: { session: { access_token: 'user-a-tok', user: { id: 'user-a' } } },
      })),
    };
    const resultB = await refreshSessionWithAuth(wrongUserAuth, 'user-b');
    expect(resultB.session).toBeNull();
  });
});

describe('streamTutorChat auth, 401 vs 403, AI-key separation, and network failure handling', () => {
  const OriginalXHR = globalThis.XMLHttpRequest;

  beforeEach(() => {
    resetSessionRefreshState();
    jest.clearAllMocks();
    mockGetSession.mockResolvedValue({
      data: {
        session: {
          access_token: 'valid-jwt-1',
          refresh_token: 'ref-1',
          expires_at: 9_999_999_999,
          token_type: 'bearer',
          user: { id: 'user-1' },
        },
      },
    });
  });

  afterEach(() => {
    globalThis.XMLHttpRequest = OriginalXHR;
  });

  it('attaches both Authorization Bearer and Cookie headers for valid authenticated chat requests', async () => {
    const capturedHeaders: Record<string, string>[] = [];

    class OkXHR {
      status = 200;
      responseText = '';
      headers: Record<string, string> = {};
      onprogress: (() => void) | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      open() {}
      setRequestHeader(k: string, v: string) {
        this.headers[k] = v;
      }
      getResponseHeader(name: string) {
        return name.toLowerCase() === 'content-type' ? 'text/event-stream' : null;
      }
      abort() {}
      send() {
        capturedHeaders.push({ ...this.headers });
        queueMicrotask(() => {
          this.responseText =
            'data: {"choices":[{"delta":{"content":"Authenticated reply"}}]}\n\n' +
            'data: {"done":true,"model":"gemini-3.5-flash-lite"}\n\n';
          this.onprogress?.();
          this.onload?.();
        });
      }
    }

    globalThis.XMLHttpRequest = OkXHR as unknown as typeof XMLHttpRequest;

    const result = await streamTutorChat({
      persona: 'tutor',
      messages: [
        { role: 'user', content: 'Message 1' },
        { role: 'assistant', content: 'Reply 1' },
        { role: 'user', content: 'Message 2' },
      ],
    });

    expect(result.text).toBe('Authenticated reply');
    expect(capturedHeaders[0].Authorization).toBe('Bearer valid-jwt-1');
    expect(capturedHeaders[0].Cookie).toContain('valid-jwt-1');
  });

  it('requires reauthentication without looping when 401 refresh fails (expired/revoked session)', async () => {
    let xhrCalls = 0;
    mockRefreshSession.mockResolvedValueOnce({
      data: { session: null },
      error: { message: 'Invalid Refresh Token: Refresh Token Not Found', status: 400 },
    });

    class UnauthXHR {
      status = 401;
      responseText = '{"error":"Authentication required."}';
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      open() {}
      setRequestHeader() {}
      getResponseHeader() {
        return 'application/json';
      }
      abort() {}
      send() {
        xhrCalls += 1;
        queueMicrotask(() => this.onload?.());
      }
    }

    globalThis.XMLHttpRequest = UnauthXHR as unknown as typeof XMLHttpRequest;

    let caught: unknown;
    try {
      await streamTutorChat({
        persona: 'tutor',
        messages: [{ role: 'user', content: 'Hello' }],
      });
    } catch (e) {
      caught = e;
    }

    expect(xhrCalls).toBe(1);
    expect(mockRefreshSession).toHaveBeenCalledTimes(1);
    expect(caught).toBeInstanceOf(AppError);
    expect((caught as AppError).kind).toBe('unauthorized');
    expect(classifyAssistantError(caught, t)).toEqual({
      welcomeRequired: false,
      errorState: { kind: 'reauth', message: t('error.unauthorized') },
    });
  });

  it('does NOT trigger session refresh or reauth loop on AI provider key errors (400 or legacy 401)', async () => {
    class MissingKeyXHR {
      status = 400;
      responseText = JSON.stringify({
        error: 'AI provider key is not configured.',
        code: 'ai_key_missing',
      });
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      open() {}
      setRequestHeader() {}
      getResponseHeader() {
        return 'application/json';
      }
      abort() {}
      send() {
        queueMicrotask(() => this.onload?.());
      }
    }

    globalThis.XMLHttpRequest = MissingKeyXHR as unknown as typeof XMLHttpRequest;

    let err1: unknown;
    try {
      await streamTutorChat({ persona: 'tutor', messages: [{ role: 'user', content: 'Hi' }] });
    } catch (e) {
      err1 = e;
    }

    expect(mockRefreshSession).not.toHaveBeenCalled();
    expect(classifyAssistantError(err1, t).errorState?.kind).toBe('ai_config');

    // Legacy backend still emitting 401 for Gemini API key
    class Legacy401KeyXHR extends MissingKeyXHR {
      status = 401;
      responseText = JSON.stringify({
        error: 'Gemini API Key is missing or invalid.',
      });
    }
    globalThis.XMLHttpRequest = Legacy401KeyXHR as unknown as typeof XMLHttpRequest;

    let err2: unknown;
    try {
      await streamTutorChat({ persona: 'tutor', messages: [{ role: 'user', content: 'Hi' }] });
    } catch (e) {
      err2 = e;
    }

    expect(mockRefreshSession).not.toHaveBeenCalled();
    expect(classifyAssistantError(err2, t).errorState?.kind).toBe('ai_config');
  });

  it('classifies HTTP 403 distinctly without refreshing auth or showing retry loops', async () => {
    class ForbiddenXHR {
      status = 403;
      responseText = JSON.stringify({ error: 'Email verification required' });
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      open() {}
      setRequestHeader() {}
      getResponseHeader() {
        return 'application/json';
      }
      abort() {}
      send() {
        queueMicrotask(() => this.onload?.());
      }
    }

    globalThis.XMLHttpRequest = ForbiddenXHR as unknown as typeof XMLHttpRequest;

    let err: unknown;
    try {
      await streamTutorChat({ persona: 'tutor', messages: [{ role: 'user', content: 'Hi' }] });
    } catch (e) {
      err = e;
    }

    expect(mockRefreshSession).not.toHaveBeenCalled();
    expect((err as AppError).status).toBe(403);
    expect(classifyAssistantError(err, t)).toEqual({
      welcomeRequired: false,
      errorState: {
        kind: 'forbidden',
        message: t('assistant.emailVerificationRequired'),
      },
    });

    const welcomeErr = new AppError('forbidden', {
      status: 403,
      code: 'welcome_required',
      detail: 'You need to complete your R1 Welcome Experience before you can use R1 University.',
    });
    expect(classifyAssistantError(welcomeErr, t)).toEqual({
      welcomeRequired: true,
      errorState: null,
    });
  });

  it('classifies network failures as retryable and preserves history + attachments cleanly without duplicating persisted turns', async () => {
    class NetworkFailXHR {
      status = 0;
      responseText = '';
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      open() {}
      setRequestHeader() {}
      getResponseHeader() {
        return '';
      }
      abort() {}
      send() {
        queueMicrotask(() => this.onerror?.());
      }
    }

    globalThis.XMLHttpRequest = NetworkFailXHR as unknown as typeof XMLHttpRequest;

    let netErr: unknown;
    try {
      await streamTutorChat({ persona: 'tutor', messages: [{ role: 'user', content: 'Solve x^2=9' }] });
    } catch (e) {
      netErr = e;
    }

    expect(classifyAssistantError(netErr, t)).toEqual({
      welcomeRequired: false,
      errorState: { kind: 'retryable', message: t('error.network') },
    });

    const failedFirstTurn = [
      {
        id: 'u1',
        role: 'user' as const,
        content: 'Solve x^2=9',
        attachments: [{ id: 'a1', kind: 'image' as const, name: 'photo.jpg', dataUrl: 'data:image/jpeg;base64,AA==' }],
        persisted: false,
      },
    ];
    const retryPlan1 = planRegenerateTurn(failedFirstTurn);
    expect(retryPlan1?.truncated).toEqual(failedFirstTurn);
    expect(retryPlan1?.userToPersist).toEqual(failedFirstTurn[0]);

    const answeredConversation = [
      { id: 'u1', role: 'user' as const, content: 'Q1', persisted: true },
      { id: 'a1', role: 'assistant' as const, content: 'A1', persisted: true },
      { id: 'u2', role: 'user' as const, content: 'Q2', persisted: true },
      { id: 'a2', role: 'assistant' as const, content: 'A2', persisted: true },
    ];
    const regenPlan = planRegenerateTurn(answeredConversation);
    expect(regenPlan?.truncated.map((m) => m.id)).toEqual(['u1', 'a1', 'u2']);
    expect(regenPlan?.userToPersist).toBeUndefined();
  });
});

describe('AuthProvider Android AppState foreground/background lifecycle', () => {
  beforeEach(() => {
    resetSessionRefreshState();
    jest.clearAllMocks();
  });

  it('stops auto-refresh in background and restarts + proactively refreshes expired sessions on foreground', async () => {
    let listener: ((state: AppStateStatus) => void) | null = null;
    const addListenerSpy = jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_type, cb) => {
        listener = cb as (state: AppStateStatus) => void;
        return { remove: jest.fn() };
      });

    const now = Math.floor(Date.now() / 1000);
    mockGetSession.mockResolvedValue({
      data: {
        session: {
          access_token: 'expired-while-asleep',
          refresh_token: 'ref-bg',
          expires_at: now - 300,
          user: { id: 'user-bg' },
        },
      },
    });
    mockRefreshSession.mockResolvedValue({
      data: {
        session: {
          access_token: 'fresh-on-resume',
          refresh_token: 'ref-fg',
          expires_at: now + 3600,
          user: { id: 'user-bg' },
        },
      },
      error: null,
    });

    await render(React.createElement(AuthProvider, null, null));

    expect(listener).not.toBeNull();
    listener!('background');
    expect(mockStopAutoRefresh).toHaveBeenCalled();

    listener!('active');
    expect(mockStartAutoRefresh).toHaveBeenCalled();
    await waitFor(() => {
      expect(mockRefreshSession).toHaveBeenCalledTimes(1);
    });

    addListenerSpy.mockRestore();
  });
});
