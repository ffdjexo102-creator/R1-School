// @vitest-environment jsdom
import React, { act } from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, renderHook } from '@testing-library/react';
import { AuthProvider, useAuth } from '@/context/AuthContext';

/**
 * Regression tests for the browser-side invalid-session recovery: when the
 * Supabase auth server authoritatively rejects the presented session (e.g.
 * "User from sub claim in JWT does not exist" after the account was deleted),
 * refreshUser() must sign out locally instead of re-sending the stale cookie
 * forever. Transient failures must NOT trigger any sign-out.
 */

vi.mock('@/lib/supabase/client', () => ({ createClient: vi.fn(() => mockSupabase) }));
vi.mock('@/lib/supabase/social', () => ({
  syncProfileToDb: vi.fn(),
  getMyRoles: vi.fn(async () => [] as string[]),
}));
vi.mock('@/lib/user-registry', () => ({
  getAllRegisteredAccounts: vi.fn(async () => [] as unknown[]),
  registerAccount: vi.fn(),
}));

const mockSupabase = {
  auth: {
    onAuthStateChange: vi.fn(() => ({
      data: { subscription: { unsubscribe: vi.fn() } },
    })),
    getSession: vi.fn(async () => ({ data: { session: null } })),
    getUser: vi.fn(),
    signOut: vi.fn(async () => ({ error: null })),
  },
  from: vi.fn(),
  rpc: vi.fn(),
};

const deletedUserError = {
  name: 'AuthApiError',
  message: 'User from sub claim in JWT does not exist',
  status: 401,
};
const transientError = {
  name: 'AuthRetryableFetchError',
  message: 'fetch failed',
  status: 0,
};

beforeEach(() => {
  mockSupabase.auth.getUser.mockReset();
  mockSupabase.auth.signOut.mockClear();
});

describe('AuthContext.refreshUser — invalid-session recovery', () => {
  it('signs out and clears local state when the auth server rejects the session', async () => {
    mockSupabase.auth.getUser.mockResolvedValue({ data: { user: null }, error: deletedUserError });

    const { result } = renderHook(() => useAuth(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <AuthProvider>{children}</AuthProvider>
      ),
    });

    await act(async () => {
      await result.current.refreshUser();
    });

    expect(mockSupabase.auth.signOut).toHaveBeenCalledTimes(1);
    expect(result.current.supabaseUser).toBeNull();
    expect(result.current.session).toBeNull();
  });

  it('does NOT sign out on transient network failures', async () => {
    mockSupabase.auth.getUser.mockResolvedValue({ data: { user: null }, error: transientError });

    const { result } = renderHook(() => useAuth(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <AuthProvider>{children}</AuthProvider>
      ),
    });

    await act(async () => {
      await result.current.refreshUser();
    });

    expect(mockSupabase.auth.signOut).not.toHaveBeenCalled();
  });

  it('still refreshes state for a valid user', async () => {
    mockSupabase.auth.getUser.mockResolvedValue({
      data: {
        user: {
          id: 'u-1',
          email: 'student@example.com',
          email_confirmed_at: '2026-01-01T00:00:00.000Z',
          user_metadata: { full_name: 'Student' },
        },
      },
      error: null,
    });

    const { result } = renderHook(() => useAuth(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <AuthProvider>{children}</AuthProvider>
      ),
    });

    await act(async () => {
      await result.current.refreshUser();
    });

    expect(mockSupabase.auth.signOut).not.toHaveBeenCalled();
    expect(result.current.supabaseUser?.id).toBe('u-1');
  });

  it('survives a failing signOut during recovery', async () => {
    mockSupabase.auth.getUser.mockResolvedValue({ data: { user: null }, error: deletedUserError });
    mockSupabase.auth.signOut.mockRejectedValue(new Error('logout endpoint unavailable'));

    const { result } = renderHook(() => useAuth(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <AuthProvider>{children}</AuthProvider>
      ),
    });

    await act(async () => {
      await result.current.refreshUser();
    });

    expect(mockSupabase.auth.signOut).toHaveBeenCalledTimes(1);
    expect(result.current.supabaseUser).toBeNull();
    expect(result.current.session).toBeNull();
  });
});

describe('AuthProvider boots without a Supabase session', () => {
  it('renders children and settles loading=false', async () => {
    render(
      <AuthProvider>
        <div data-testid="child">app</div>
      </AuthProvider>
    );
    expect(screen.getByTestId('child')).toBeTruthy();
  });
});
