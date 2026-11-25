/**
 * Streaming chat client tests — SSE incremental parsing, 401 refresh retry,
 * abort/Stop preservation, timeouts, and 20-message / 28k-char history trimming.
 */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import {
  consumeSseChunk,
  streamTutorChat,
  trimChatHistory,
  type ApiMessagePayload,
} from '../chat-stream';

const mockGetSession = jest.fn<() => Promise<{ data: { session: unknown } }>>();
const mockRefreshSession = jest.fn<() => Promise<{ data: { session: unknown }; error: unknown }>>();

jest.mock('@/lib/supabase/client', () => ({
  getSupabaseClient: () => ({
    auth: {
      getSession: () => mockGetSession(),
      refreshSession: () => mockRefreshSession(),
    },
  }),
}));

jest.mock('@/lib/supabase/env', () => ({
  API_ORIGIN: 'https://r1.test',
  IS_API_ORIGIN_CONFIGURED: true,
  SUPABASE_URL: 'https://proj.supabase.co',
}));

describe('trimChatHistory', () => {
  it('caps history at 20 messages and 28k chars while preserving the latest user turn', () => {
    const longHistory: ApiMessagePayload[] = Array.from({ length: 30 }, (_, i) => ({
      role: i % 2 === 0 ? 'user' : 'assistant',
      content: `turn-${i}`,
    }));
    const trimmedCount = trimChatHistory(longHistory);
    expect(trimmedCount.length).toBeLessThanOrEqual(20);
    expect(trimmedCount[trimmedCount.length - 1]?.content).toBe('turn-29');
    expect(trimmedCount[0]?.role).toBe('user');

    const giantOlder: ApiMessagePayload[] = [
      { role: 'user', content: 'x'.repeat(30_000) },
      { role: 'assistant', content: 'y'.repeat(100) },
      { role: 'user', content: 'Hey' },
    ];
    const trimmedChars = trimChatHistory(giantOlder);
    expect(trimmedChars).toEqual([{ role: 'user', content: 'Hey' }]);
  });
});

describe('consumeSseChunk', () => {
  it('handles partial chunk boundaries without losing tokens', () => {
    const state = { accumulated: '', done: false, remainder: '' };
    const r1 = consumeSseChunk('data: {"choices":[{"delta":{"content":"Hel', state);
    expect(r1.delta).toBe('');
    const r2 = consumeSseChunk('lo "}}]}\n\ndata: {"choices":[{"delta":{"content":"world"}}]}\n\n', state);
    expect(r2.delta).toBe('Hello world');
    expect(state.accumulated).toBe('Hello world');
  });
});

describe('streamTutorChat', () => {
  const OriginalXHR = globalThis.XMLHttpRequest;

  beforeEach(() => {
    mockGetSession.mockResolvedValue({
      data: {
        session: {
          access_token: 'tok-1',
          refresh_token: 'ref-1',
          expires_at: 9_999_999_999,
          token_type: 'bearer',
          user: { id: 'u1' },
        },
      },
    });
    mockRefreshSession.mockResolvedValue({
      data: {
        session: {
          access_token: 'tok-2',
          refresh_token: 'ref-2',
          expires_at: 9_999_999_999,
          token_type: 'bearer',
          user: { id: 'u1' },
        },
      },
      error: null,
    });
  });

  afterEach(() => {
    globalThis.XMLHttpRequest = OriginalXHR;
    jest.restoreAllMocks();
  });

  it('streams incremental SSE tokens and returns timing metadata', async () => {
    const requests: { cookie: string; body: string }[] = [];

    class FakeXHR {
      status = 200;
      responseText = '';
      withCredentials = false;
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
      send(body: string) {
        requests.push({ cookie: this.headers.Cookie || '', body });
        queueMicrotask(() => {
          this.responseText = 'data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n';
          this.onprogress?.();
          this.responseText +=
            'data: {"choices":[{"delta":{"content":" there!"}}]}\n\ndata: {"done":true,"model":"gemini-3.5-flash-lite"}\n\n';
          this.onprogress?.();
          this.onload?.();
        });
      }
    }

    globalThis.XMLHttpRequest = FakeXHR as unknown as typeof XMLHttpRequest;

    const partials: string[] = [];
    const result = await streamTutorChat({
      persona: 'tutor',
      messages: [{ role: 'user', content: 'Hey' }],
      onToken: (acc) => partials.push(acc),
    });

    expect(result.aborted).toBe(false);
    expect(result.text).toBe('Hi there!');
    expect(result.model).toBe('gemini-3.5-flash-lite');
    expect(partials).toEqual(['Hi', 'Hi there!']);
    expect(JSON.parse(requests[0].body)).toMatchObject({ stream: true, persona: 'tutor' });
  });

  it('retries once on HTTP 401 by refreshing the Supabase session', async () => {
    let callCount = 0;

    class RetryXHR {
      status = 0;
      responseText = '';
      headers: Record<string, string> = {};
      onprogress: (() => void) | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      open() {}
      setRequestHeader(k: string, v: string) {
        this.headers[k] = v;
      }
      getResponseHeader() {
        return 'application/json';
      }
      abort() {}
      send() {
        callCount += 1;
        queueMicrotask(() => {
          if (callCount === 1) {
            this.status = 401;
            this.responseText = '{"error":"expired"}';
          } else {
            this.status = 200;
            this.responseText = '{"message":"Refreshed answer","model":"m1"}';
          }
          this.onload?.();
        });
      }
    }

    globalThis.XMLHttpRequest = RetryXHR as unknown as typeof XMLHttpRequest;

    const result = await streamTutorChat({
      persona: 'tutor',
      messages: [{ role: 'user', content: 'Hey' }],
    });

    expect(callCount).toBe(2);
    expect(mockRefreshSession).toHaveBeenCalledTimes(1);
    expect(result.text).toBe('Refreshed answer');
  });

  it('aborts cleanly via AbortSignal and returns accumulated partial text', async () => {
    const controller = new AbortController();

    class AbortableXHR {
      status = 200;
      responseText = '';
      onprogress: (() => void) | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      open() {}
      setRequestHeader() {}
      getResponseHeader() {
        return 'text/event-stream';
      }
      abort() {}
      send() {
        queueMicrotask(() => {
          this.responseText = 'data: {"choices":[{"delta":{"content":"Partial "}}]}\n\n';
          this.onprogress?.();
          controller.abort();
        });
      }
    }

    globalThis.XMLHttpRequest = AbortableXHR as unknown as typeof XMLHttpRequest;

    const result = await streamTutorChat({
      persona: 'tutor',
      messages: [{ role: 'user', content: 'Long question' }],
      signal: controller.signal,
    });

    expect(result.aborted).toBe(true);
    expect(result.text).toBe('Partial ');
  });
});
