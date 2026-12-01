/**
 * AuthProvider — the app's single authentication authority.
 *
 * Behaviour mirrors the web `src/context/AuthContext.tsx` where it matters:
 *  - identity comes from the real Supabase session (never a local stub),
 *  - roles come from the database (`get_my_roles`), not from client state,
 *  - failures map to the same enumeration-neutral catalogue keys,
 *  - the profile is mirrored into the `profiles` table on every sign-in.
 *
 * Native-specific differences, all deliberate:
 *  - the session is persisted in the platform keystore (see auth-storage.ts),
 *    so "already signed in" survives a full app restart,
 *  - the profile work happens in an effect keyed on the user id rather than
 *    inside the `onAuthStateChange` callback — awaiting Supabase calls inside
 *    that callback is a documented deadlock hazard,
 *  - Google sign-in uses an in-app browser session and a PKCE code exchange,
 *  - incoming auth deep links (password recovery) are exchanged here.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { AppState } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import type { Session } from '@supabase/supabase-js';

import { getSupabaseClient, resetAuthRefreshState } from '@/lib/supabase/client';
import { getValidSessionWithAuth } from '@/lib/supabase/session-refresh';
import { syncProfileToDb } from '@/lib/supabase/profile';
import {
  applyDbRoles,
  buildProfile,
  type SessionProfile,
} from '@/lib/auth/profile';
import { isValidEmail, mapAuthError, normalizeEmail, validateCredentials } from '@/lib/auth/errors';
import {
  AUTH_REDIRECT_PATH,
  authRedirectUrl,
  parseAuthCode,
  parseAuthError,
  parseAuthTokens,
  setOAuthInFlight,
} from '@/lib/auth/oauth';
import type { MessageKey } from '@/lib/i18n/messages';
import { unregisterPushDeviceForUser } from '@/lib/notifications/push-registration';

WebBrowser.maybeCompleteAuthSession();

export { AUTH_REDIRECT_PATH, authRedirectUrl, parseAuthCode };

/** Every auth action resolves to this — never throws at the call site. */
export type AuthResult = { ok: true } | { ok: false; error: MessageKey };

export interface SignUpInput {
  email: string;
  password: string;
  confirmPassword: string;
  displayName: string;
  username?: string;
}

export interface AuthValue {
  session: Session | null;
  user: SessionProfile | null;
  /** True until the persisted session has been restored (first launch check). */
  isLoading: boolean;
  /** True once roles have been resolved for the current user. */
  profileReady: boolean;
  isAuthenticated: boolean;
  signInWithEmail: (email: string, password: string) => Promise<AuthResult>;
  signUpWithEmail: (input: SignUpInput) => Promise<AuthResult>;
  signInWithGoogle: () => Promise<AuthResult>;
  resetPassword: (email: string) => Promise<AuthResult>;
  updatePassword: (newPassword: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  refreshRoles: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const supabase = getSupabaseClient();
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  /**
   * The hydrated profile. Held in state but always *masked* by the current user
   * id below, so a previous account's identity can never be read after a
   * sign-out or an account switch.
   */
  const [profile, setProfile] = useState<SessionProfile | null>(null);
  /** The user id whose roles have been resolved. */
  const [hydratedUserId, setHydratedUserId] = useState<string | null>(null);
  const [rolesTick, setRolesTick] = useState(0);

  const userId = session?.user?.id ?? null;
  // Both are derived rather than stored, so signing out clears the user and
  // reports the profile as ready without a setState inside an effect.
  const user = userId && profile?.id === userId ? profile : null;
  const profileReady = userId === null || hydratedUserId === userId;

  // ── Restore the persisted session and track auth changes ───────────────────
  useEffect(() => {
    let mounted = true;

    let activeUserId: string | null = null;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        const restored = data.session ?? null;
        activeUserId = restored?.user?.id ?? null;
        setSession(restored);
        setIsLoading(false);
      })
      .catch(() => {
        if (mounted) setIsLoading(false);
      });

    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (!mounted) return;
      const nextUserId = next?.user?.id ?? null;
      if (event === 'SIGNED_OUT' || (activeUserId && activeUserId !== nextUserId)) {
        resetAuthRefreshState();
      }
      activeUserId = nextUserId;
      setSession(next ?? null);
    });

    return () => {
      mounted = false;
      data.subscription.unsubscribe();
    };
  }, [supabase]);

  // ── Hydrate the profile (identity → roles → DB mirror) ─────────────────────
  useEffect(() => {
    // Nothing to hydrate while signed out: `user` and `profileReady` are derived
    // from `userId`, so this branch mutates nothing.
    if (!userId || !session?.user) return;

    let cancelled = false;

    (async () => {
      const base = buildProfile(session.user);
      if (cancelled) return;
      setProfile(base);
      const withRoles = await applyDbRoles(base);
      if (cancelled) return;
      setProfile(withRoles);
      setHydratedUserId(userId);
      // Best-effort mirror; a missing table must not break sign-in.
      syncProfileToDb({
        id: withRoles.id,
        displayName: withRoles.displayName,
        username: withRoles.username,
        bio: withRoles.bio,
        avatarUrl: withRoles.avatarUrl,
      }).catch(() => undefined);
    })();

    return () => {
      cancelled = true;
    };
    // `session.user` identity is stable per user id; re-running on every token
    // refresh would re-fetch roles needlessly, hence the narrow deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, rolesTick]);

  // ── Manage Supabase auto-refresh across Android background/foreground ──────
  useEffect(() => {
    const authWithTimers = supabase.auth as unknown as {
      startAutoRefresh?: () => void;
      stopAutoRefresh?: () => void;
    };
    if (AppState.currentState === 'active') {
      authWithTimers.startAutoRefresh?.();
    }
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        authWithTimers.startAutoRefresh?.();
        // Proactively refresh an expired access token after Android sleep/Doze.
        void getValidSessionWithAuth(supabase.auth).catch(() => undefined);
      } else {
        authWithTimers.stopAutoRefresh?.();
      }
    });
    return () => {
      sub.remove();
      authWithTimers.stopAutoRefresh?.();
    };
  }, [supabase]);

  // ── Actions ────────────────────────────────────────────────────────────────
  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<AuthResult> => {
      const clean = normalizeEmail(email);
      if (!isValidEmail(clean)) return { ok: false, error: 'auth.invalidEmail' };
      try {
        const { error } = await supabase.auth.signInWithPassword({ email: clean, password });
        if (error) return { ok: false, error: mapAuthError(error, 'signIn') };
        return { ok: true };
      } catch (error) {
        return { ok: false, error: mapAuthError(error, 'signIn') };
      }
    },
    [supabase],
  );

  const signUpWithEmail = useCallback(
    async (input: SignUpInput): Promise<AuthResult> => {
      const invalid = validateCredentials(input);
      if (invalid) return { ok: false, error: invalid };
      const clean = normalizeEmail(input.email);
      try {
        const { data, error } = await supabase.auth.signUp({
          email: clean,
          password: input.password,
          options: {
            data: {
              full_name: input.displayName.trim(),
              display_name: input.displayName.trim(),
              username: (input.username || clean.split('@')[0]).trim().toLowerCase(),
            },
          },
        });
        if (error) return { ok: false, error: mapAuthError(error, 'signUp') };
        if (!data.user) return { ok: false, error: 'auth.signUpFailed' };
        // With "Confirm email" OFF a session is issued immediately. When it is
        // still ON, Supabase issues no session — tell the user exactly which
        // dashboard toggle to flip rather than pretending signup succeeded.
        if (!data.session) return { ok: false, error: 'auth.confirmationRequired' };
        return { ok: true };
      } catch (error) {
        return { ok: false, error: mapAuthError(error, 'signUp') };
      }
    },
    [supabase],
  );

  const signInWithGoogle = useCallback(async (): Promise<AuthResult> => {
    setOAuthInFlight(true);
    try {
      const redirectTo = authRedirectUrl('oauth');
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          queryParams: { prompt: 'select_account' },
        },
      });
      if (error) return { ok: false, error: mapAuthError(error, 'signIn') };
      if (!data?.url) return { ok: false, error: 'auth.providerDisabled' };

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type !== 'success') {
        const { data: current } = await supabase.auth.getSession();
        if (current.session) return { ok: true };
        return { ok: false, error: 'auth.googleCancelled' };
      }

      const oauthError = parseAuthError(result.url);
      if (oauthError) return { ok: false, error: mapAuthError(oauthError, 'signIn') };

      const code = parseAuthCode(result.url);
      if (code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        if (exchangeError) return { ok: false, error: mapAuthError(exchangeError, 'signIn') };
        return { ok: true };
      }

      const tokens = parseAuthTokens(result.url);
      if (tokens) {
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: tokens.accessToken,
          refresh_token: tokens.refreshToken,
        });
        if (sessionError) return { ok: false, error: mapAuthError(sessionError, 'signIn') };
        return { ok: true };
      }

      return { ok: false, error: 'auth.networkError' };
    } catch (error) {
      return { ok: false, error: mapAuthError(error, 'signIn') };
    } finally {
      setOAuthInFlight(false);
    }
  }, [supabase]);

  const resetPassword = useCallback(
    async (email: string): Promise<AuthResult> => {
      const clean = normalizeEmail(email);
      if (!isValidEmail(clean)) return { ok: false, error: 'auth.invalidEmail' };
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(clean, {
          redirectTo: authRedirectUrl('recovery'),
        });
        if (error) return { ok: false, error: mapAuthError(error, 'reset') };
        return { ok: true };
      } catch (error) {
        return { ok: false, error: mapAuthError(error, 'reset') };
      }
    },
    [supabase],
  );

  const updatePassword = useCallback(
    async (newPassword: string): Promise<AuthResult> => {
      if (!newPassword || newPassword.length < 6) return { ok: false, error: 'auth.passwordTooShort' };
      try {
        const { error } = await supabase.auth.updateUser({ password: newPassword });
        if (error) return { ok: false, error: mapAuthError(error, 'generic') };
        return { ok: true };
      } catch (error) {
        return { ok: false, error: mapAuthError(error, 'generic') };
      }
    },
    [supabase],
  );

  const signOut = useCallback(async () => {
    resetAuthRefreshState();
    await unregisterPushDeviceForUser(userId).catch(() => undefined);
    try {
      await supabase.auth.signOut();
    } catch {
      /* the session may already be gone; the listener clears state regardless */
    }
    setProfile(null);
  }, [supabase, userId]);

  const refreshRoles = useCallback(async () => {
    setRolesTick((n) => n + 1);
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      session,
      user,
      isLoading,
      profileReady,
      isAuthenticated: Boolean(session),
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      resetPassword,
      updatePassword,
      signOut,
      refreshRoles,
    }),
    [
      session,
      user,
      isLoading,
      profileReady,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      resetPassword,
      updatePassword,
      signOut,
      refreshRoles,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an <AuthProvider>');
  return ctx;
}