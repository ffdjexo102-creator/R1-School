import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(),
  verifyOtp: vi.fn(),
  getUser: vi.fn(),
}));

vi.mock('@/lib/supabase/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/supabase/server')>();
  return {
    ...actual,
    createServerSupabaseClient: vi.fn(() => ({
      auth: {
        exchangeCodeForSession: mocks.exchangeCodeForSession,
        verifyOtp: mocks.verifyOtp,
        getUser: mocks.getUser,
      },
    })),
  };
});

import { GET } from './route';
import { serverCookieOptions } from '@/lib/supabase/server';
import { middlewareCookieOptions } from '@/lib/supabase/middleware';

describe('GET /auth/callback & Vercel PKCE cookies', () => {
  beforeEach(() => {
    mocks.exchangeCodeForSession.mockReset();
    mocks.verifyOtp.mockReset();
    mocks.getUser.mockReset();
  });

  it('uses x-forwarded-host and x-forwarded-proto on Vercel deployments', async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });
    const req = new Request('http://127.0.0.1:3000/auth/callback?code=pkce-123&next=/presentations', {
      headers: {
        'x-forwarded-host': 'r1-univercity.vercel.app',
        'x-forwarded-proto': 'https',
      },
    });
    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://r1-univercity.vercel.app/presentations');
  });

  it('recovers cleanly when duplicate callback delivers flow_state_already_used with an active session', async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({
      error: { code: 'flow_state_already_used', message: 'Flow state already used' },
    });
    mocks.getUser.mockResolvedValue({
      data: { user: { id: 'user-1', email: 'u@example.com' } },
      error: null,
    });
    const req = new Request('https://r1-univercity.vercel.app/auth/callback?code=pkce-123');
    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://r1-univercity.vercel.app/community');
  });

  it('forwards access_denied provider errors clearly instead of swallowing them', async () => {
    const req = new Request(
      'https://r1-univercity.vercel.app/auth/callback?error=access_denied&error_description=User+denied',
    );
    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://r1-univercity.vercel.app/auth/login?error=access_denied');
  });

  it('keeps PKCE code-verifier cookies browser-readable (httpOnly: false) in server and middleware helpers', () => {
    const verifier = 'sb-pdioqpxvgiotuhkvbchj-auth-token-code-verifier';
    const flowVerifier = 'sb-pdioqpxvgiotuhkvbchj-auth-token-flow-abc-code-verifier.0';
    expect(serverCookieOptions(verifier, {}).httpOnly).toBe(false);
    expect(serverCookieOptions(flowVerifier, {}).httpOnly).toBe(false);
    expect(middlewareCookieOptions(verifier, {}).httpOnly).toBe(false);
    expect(middlewareCookieOptions(flowVerifier, {}).httpOnly).toBe(false);
    expect(serverCookieOptions('unrelated_cookie', {}).httpOnly).toBe(true);
    expect(middlewareCookieOptions('unrelated_cookie', {}).httpOnly).toBe(true);
  });
});
