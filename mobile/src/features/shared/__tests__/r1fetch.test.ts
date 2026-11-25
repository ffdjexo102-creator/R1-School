import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { AppError } from '@/lib/api/errors';
import { isWelcomeRequiredError, r1Fetch } from '../r1fetch';

const mockGetSession = jest.fn<() => Promise<{ data: { session: unknown } }>>();
const mockRefreshSession = jest.fn<() => Promise<{ data: { session: unknown }; error: unknown }>>();

jest.mock('@/lib/supabase/client', () => ({
  getSupabaseClient: () => ({
    auth: {
      getSession: mockGetSession,
      refreshSession: mockRefreshSession,
    },
  }),
}));

describe('r1Fetch transport hardening', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('sends credentials: omit and Cookie header from current session', async () => {
    mockGetSession.mockResolvedValueOnce({
      data: { session: { access_token: 'tok-1', refresh_token: 'ref-1' } },
    });

    const fetchMock = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ ok: true }),
    }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await r1Fetch<{ ok: boolean }>('/api/ai/chat', { method: 'POST', body: { hello: 1 } });
    expect(result).toEqual({ ok: true });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.credentials).toBe('omit');
    expect((init.headers as Record<string, string>).Cookie).toContain('tok-1');
  });

  it('refreshes the Supabase session and retries once on HTTP 401', async () => {
    mockGetSession.mockResolvedValueOnce({
      data: { session: { access_token: 'expired-tok', refresh_token: 'ref-1' } },
    });
    mockRefreshSession.mockResolvedValueOnce({
      data: { session: { access_token: 'fresh-tok', refresh_token: 'ref-2' } },
      error: null,
    });

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: async () => JSON.stringify({ error: 'Unauthorized' }),
      } as never)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ recovered: true }),
      } as never);
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await r1Fetch<{ recovered: boolean }>('/api/ai/chat');
    expect(result).toEqual({ recovered: true });
    expect(mockRefreshSession).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [, secondInit] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect((secondInit.headers as Record<string, string>).Cookie).toContain('fresh-tok');
  });

  it('detects R1 Welcome guard 403 errors cleanly', () => {
    const welcomeErr = new AppError('forbidden', {
      status: 403,
      detail: 'You need to complete your R1 Welcome Experience before you can use R1 University.',
    });
    const normalForbidden = new AppError('forbidden', { status: 403, detail: 'Forbidden' });
    expect(isWelcomeRequiredError(welcomeErr)).toBe(true);
    expect(isWelcomeRequiredError(normalForbidden)).toBe(false);
    expect(isWelcomeRequiredError(new Error('nope'))).toBe(false);
  });
});
