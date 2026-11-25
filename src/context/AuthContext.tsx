'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { isInvalidAuthSession } from '@/lib/supabase/session-recovery';
import type { User, Session } from '@supabase/supabase-js';
import { getAllRegisteredAccounts, registerAccount } from '@/lib/user-registry';
import { syncProfileToDb, getMyRoles } from '@/lib/supabase/social';

// ─── Types ─────────────────────────────────────────────────────────────────────

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  username: string;
  avatarUrl?: string;
  bio: string;
  role: 'student' | 'teacher' | 'admin';
  roles: string[];
  stage: string;
  level: number;
  xp: number;
  streak: number;
  completedLessons: number;
  totalLessons: number;
  avgScore: number;
  studyHours: number;
  joinedAt: string;
  phone?: string;
  provider?: string;
}

interface AuthContextType {
  user: UserProfile | null;
  supabaseUser: User | null;
  session: Session | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  allAccounts: UserProfile[];
  switchAccount: (email: string) => boolean;
  // Email/Password
  signUpWithEmail: (data: {
    email: string;
    password: string;
    displayName: string;
    username?: string;
    role?: 'student' | 'teacher';
    stage?: string;
  }) => Promise<{ success: boolean; error?: string; pendingVerification?: boolean }>;
  signInWithEmail: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  // OAuth
  signInWithGoogle: (nextPath?: string) => Promise<{ success: boolean; error?: string }>;
  // Phone OTP
  signInWithPhone: (phone: string) => Promise<{ success: boolean; error?: string }>;
  verifyPhoneOtp: (phone: string, token: string) => Promise<{ success: boolean; error?: string }>;
  // Session
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ success: boolean; error?: string }>;
  resendConfirmationEmail: (email: string) => Promise<{ success: boolean; error?: string }>;
  updatePassword: (newPassword: string) => Promise<{ success: boolean; error?: string }>;
  updateProfile: (updates: Partial<UserProfile>) => Promise<{ success: boolean; error?: string }>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const LOCAL_USER_KEY = 'r1_current_user_v2';

// Stricter than the browser's `type="email"` check (which accepts `foo@bar`).
// GoTrue rejects addresses without a dotted domain, so validate before calling
// Supabase and show a friendly message instead of a raw API error.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function normalizeEmail(input: string): string | null {
  const email = input.trim().toLowerCase();
  return EMAIL_RE.test(email) ? email : null;
}

function invalidEmailError(): { success: false; error: string } {
  return { success: false, error: 'Please enter a valid email address.' };
}

// "Email rate limit exceeded" only happens when the Supabase project is still
// SENDING emails — i.e. "Confirm email" is ON (signup) or the user is using
// password reset. The fix is a dashboard toggle; make that clear instead of
// showing the raw API error.
function emailRateLimitError(): { success: false; error: string } {
  return {
    success: false,
    error:
      'Email rate limit reached (Supabase only allows a few emails per hour). This happens because "Confirm email" is still ON in your Supabase dashboard — it sends an email on every signup. Turn it OFF: Authentication → Sign In / Up → Email → "Confirm email" (OFF). Then signups are instant with no emails and no limit. (Password reset emails are always limited — use a different address or wait.)',
  };
}

function isEmailRateLimitError(message: string): boolean {
  return /rate.?limit/i.test(message) || /security purposes|only request/i.test(message);
}

// GoTrue reports disabled dashboard features with "…disabled / not enabled /
// not allowed for this instance" messages (e.g. Phone turned off in
// Authentication → Sign In / Up). Surface friendly copy instead of the raw
// API string, exactly like the email rate-limit case above.
export function isProviderDisabledError(message: string): boolean {
  return /disabled|not enabled|not allowed for this instance/i.test(message);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [supabaseUser, setSupabaseUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [allAccounts, setAllAccounts] = useState<UserProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const supabase = createClient();

  const refreshAccountList = () => {
    if (typeof window !== 'undefined') {
      const list = getAllRegisteredAccounts();
      setAllAccounts(list);
    }
  };

  // Build UserProfile from Supabase User object
  function buildProfile(u: User): UserProfile {
    const meta = u.user_metadata || {};
    const provider = u.app_metadata?.provider || 'email';
    return {
      id: u.id,
      email: u.email || '',
      displayName: meta.full_name || meta.name || u.email?.split('@')[0] || 'User',
      username: meta.username || meta.preferred_username || u.email?.split('@')[0] || '',
      avatarUrl: meta.avatar_url || meta.picture || '',
      bio: meta.bio || '',
      role: 'student',
      roles: ['student'],
      stage: 'Stage 1',
      level: meta.level ?? 1,
      xp: meta.xp ?? 0,
      streak: meta.streak ?? 0,
      completedLessons: meta.completedLessons ?? 0,
      totalLessons: meta.totalLessons ?? 0,
      avgScore: meta.avgScore ?? 0,
      studyHours: meta.studyHours ?? 0,
      joinedAt: new Date(u.created_at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
      phone: u.phone || '',
      provider,
    };
  }

  // Resolve the TRUSTED roles from the database (user_roles). The primary
  // role drives simple UI checks; the full list is kept for extensibility.
  // This is display/UX only — security decisions always happen server-side.
  async function applyDbRoles(profile: UserProfile): Promise<UserProfile> {
    const roles = await getMyRoles();
    const normalized = roles.length ? roles : ['student'];
    let primary: UserProfile['role'] = 'student';
    if (normalized.includes('admin') || normalized.includes('super_admin')) primary = 'admin';
    else if (normalized.includes('teacher')) primary = 'teacher';
    return { ...profile, roles: normalized, role: primary };
  }

  // Set current active user session
  function setCurrentUserSession(profile: UserProfile | null) {
    setUser(profile);
    if (typeof window !== 'undefined') {
      if (profile) {
        localStorage.setItem(LOCAL_USER_KEY, JSON.stringify(profile));
        registerAccount(profile);
      } else {
        localStorage.removeItem(LOCAL_USER_KEY);
      }
      refreshAccountList();
    }
  }

  // Switch account locally
  const switchAccount = (targetEmail: string): boolean => {
    const list = getAllRegisteredAccounts();
    const found = list.find((u) => u.email.toLowerCase() === targetEmail.toLowerCase());
    if (!found) return false;

    // Identity safety: if the real Supabase session belongs to a DIFFERENT
    // account than the one being switched to, terminate that session first.
    // Otherwise auth.updateUser / RLS-scoped DB queries would run against the
    // real session user while the UI shows this local account (profile
    // pollution + cross-account data leaks). The session's onAuthStateChange
    // only clears supabaseUser — the local profile survives untouched.
    if (session?.user && session.user.id !== found.id) {
      supabase.auth.signOut().catch(() => {
        /* session may already be gone */
      });
    }

    setCurrentUserSession(found);
    return true;
  };

  // ── Initialize: listen for auth state changes ──────────────────────────────
  useEffect(() => {
    refreshAccountList();

    let initialResolved = false;
    const resolveInitial = () => {
      if (!initialResolved) {
        initialResolved = true;
        setIsLoading(false);
      }
    };

    const applySession = async (sess: Session | null) => {
      if (sess && sess.user) {
        setSession(sess);
        setSupabaseUser(sess.user);
        const p = await applyDbRoles(buildProfile(sess.user));
        setCurrentUserSession(p);
        syncProfileToDb({
          id: p.id,
          displayName: p.displayName,
          username: p.username,
          bio: p.bio,
          avatarUrl: p.avatarUrl,
        }).catch(() => {
          /* DB tables may not be created yet */
        });
      } else {
        setSession(null);
        setSupabaseUser(null);
        setUser(null);
        if (typeof window !== 'undefined') {
          localStorage.removeItem(LOCAL_USER_KEY);
        }
      }
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, sess: Session | null) => {
        await applySession(sess);
        resolveInitial();
      },
    );

    supabase.auth.getSession().then(async ({ data: { session: sess } }) => {
      if (!initialResolved) {
        await applySession(sess);
      }
      resolveInitial();
    });

    return () => subscription.unsubscribe();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Email/Password Sign Up ─────────────────────────────────────────────────
  // Instant: no verification code, no confirmation link. Works because the
  // Supabase project has "Confirm email" turned OFF — Supabase then issues a
  // session immediately on signUp (and sends no email at all, so there is no
  // rate limit either). If confirmation is still ON, signUp returns no session
  // and the user is told exactly which dashboard toggle to flip.
  const signUpWithEmail = async (data: {
    email: string;
    password: string;
    displayName: string;
    username?: string;
    role?: 'student' | 'teacher';
    stage?: string;
  }): Promise<{ success: boolean; error?: string; pendingVerification?: boolean }> => {
    const cleanEmail = normalizeEmail(data.email);
    if (!cleanEmail) return invalidEmailError();
    if (!data.password || data.password.length < 6) {
      return { success: false, error: 'Password must be at least 6 characters.' };
    }

    try {
      const { data: signUpData, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password: data.password,
        options: {
          emailRedirectTo: `${getPublicOrigin()}/auth/callback?next=/community`,
          data: {
            full_name: data.displayName.trim(),
            display_name: data.displayName.trim(),
            username: (data.username || cleanEmail.split('@')[0]).trim().toLowerCase(),
            stage: data.stage || 'Stage 1',
          },
        },
      });

      if (error) {
        if (isEmailRateLimitError(error.message)) {
          return emailRateLimitError();
        }
        if (/invalid format|invalid email|not a valid email/i.test(error.message)) {
          return invalidEmailError();
        }
        // Enumeration-neutral: identical generic message for "already
        // registered" and every other account-level failure.
        return { success: false, error: 'Could not create the account. If you already have one, sign in instead.' };
      }

      if (!signUpData?.user) {
        return { success: false, error: 'Signup failed. Please try again.' };
      }

      // Supabase is authoritative: a session is only issued when the email
      // is already confirmed (i.e. "Confirm email" is OFF in the dashboard).
      // When confirmation is required, no session is issued and the user must
      // verify via the emailed link before being treated as authenticated.
      if (signUpData.session && signUpData.user.email_confirmed_at) {
        const profile = await applyDbRoles(buildProfile(signUpData.user));
        setCurrentUserSession(profile);
        syncProfileToDb({
          id: profile.id,
          displayName: profile.displayName,
          username: profile.username,
          bio: profile.bio,
          avatarUrl: profile.avatarUrl,
        }).catch(() => {
          /* DB tables may not be created yet */
        });
        return { success: true, pendingVerification: false };
      }

      // Confirmation pending �?" account created but NOT verified yet. Do NOT
      // create a local session or report success-as-verified.
      return { success: true, pendingVerification: true };
    } catch {
      return { success: false, error: 'Could not reach the sign-up service. Check your connection and try again.' };
    }
  };

  const signInWithEmail = async (email: string, password: string): Promise<{ success: boolean; error?: string }> => {
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail) return invalidEmailError();

    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
      if (error) {
        // Surface a clear, specific message for unverified email accounts so
        // pending users know exactly what to do, while keeping all other
        // failures enumeration-neutral.
        if (/email not confirmed|not confirmed/i.test(error.message || '')) {
          return { success: false, error: 'Please verify your email address before signing in. Check your inbox for the confirmation link, or request a new one.' };
        }
        return { success: false, error: 'Invalid email or password. Please check your credentials.' };
      }

      if (!data.user) {
        return { success: false, error: 'Sign-in failed. Please try again.' };
      }

      // Authoritative verification check: never trust client state.
      if (!data.user.email_confirmed_at) {
        try { await supabase.auth.signOut(); } catch { /* ignore */ }
        return { success: false, error: 'Please verify your email address before signing in. Check your inbox for the confirmation link, or request a new one.' };
      }

      const p = await applyDbRoles(buildProfile(data.user));
      setCurrentUserSession(p);
      // Mirror the profile into the public table (real invitations need it)
      syncProfileToDb({
        id: p.id,
        displayName: p.displayName,
        username: p.username,
        bio: p.bio,
        avatarUrl: p.avatarUrl,
      }).catch(() => {
        /* DB tables may not be created yet */
      });
      return { success: true };
    } catch {
      return { success: false, error: 'Could not reach the sign-in service. Check your connection and try again.' };
    }
  };

  function getPublicOrigin(): string {
    if (typeof window === 'undefined') return 'http://localhost:3000';
    const origin = window.location.origin;
    if (origin.includes('0.0.0.0') || origin.includes('[::]')) {
      try {
        const u = new URL(origin);
        u.hostname = 'localhost';
        return u.origin;
      } catch {
        return 'http://localhost:3000';
      }
    }
    return origin;
  }

  // ── Google OAuth ───────────────────────────────────────────────────────────
  const signInWithGoogle = async (nextPath?: string): Promise<{ success: boolean; error?: string }> => {
    const safeNext =
      nextPath && nextPath.startsWith('/') && !nextPath.startsWith('//')
        ? nextPath
        : '/community';
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${getPublicOrigin()}/auth/callback?next=${encodeURIComponent(safeNext)}`,
        queryParams: {
          access_type: 'offline',
          prompt: 'consent',
        },
      },
    });
    if (error) return { success: false, error: error.message };
    return { success: true };
  };

  // ── Phone OTP (send code) ─────────────────────────────────────────────────
  const signInWithPhone = async (phone: string): Promise<{ success: boolean; error?: string }> => {
    const { error } = await supabase.auth.signInWithOtp({ phone });
    if (error) {
      if (isProviderDisabledError(error.message)) {
        return { success: false, error: 'Phone sign-in is not enabled yet. Use email instead.' };
      }
      return { success: false, error: error.message };
    }
    return { success: true };
  };

  // ── Phone OTP (verify code) ───────────────────────────────────────────────
  const verifyPhoneOtp = async (phone: string, token: string): Promise<{ success: boolean; error?: string }> => {
    const { error } = await supabase.auth.verifyOtp({ phone, token, type: 'sms' });
    if (error) return { success: false, error: error.message };
    return { success: true };
  };

  // ── Sign Out ──────────────────────────────────────────────────────────────
  const signOut = async () => {
    try {
      await supabase.auth.signOut();
    } catch {
      // Ignore
    }
    setCurrentUserSession(null);
    setSupabaseUser(null);
    setSession(null);
  };

  // ── Password Reset ────────────────────────────────────────────────────────
  // Enumeration-neutral by design: the same message is returned whether or not
  // the address has an account (GoTrue itself always answers 200 for unknown
  // addresses), and only *format* validation happens client-side.
  const resetPassword = async (email: string): Promise<{ success: boolean; error?: string }> => {
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail) return invalidEmailError();
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: `${getPublicOrigin()}/auth/callback?next=/auth/update-password`,
    });
    if (error) {
      if (isEmailRateLimitError(error.message)) {
        return emailRateLimitError();
      }
      if (/invalid format|invalid email|not a valid email/i.test(error.message)) {
        return invalidEmailError();
      }
      // Never surface account-existence details.
      return { success: true };
    }
    return { success: true };
  };

  // ── Update Password ──────────────────────────────────────────────────────
  const resendConfirmationEmail = async (email: string): Promise<{ success: boolean; error?: string }> => {
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail) return invalidEmailError();
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: cleanEmail,
        options: {
          emailRedirectTo: `${getPublicOrigin()}/auth/callback?next=/community`,
        },
      });
      if (error) {
        if (isEmailRateLimitError(error.message)) return emailRateLimitError();
        if (/invalid format|invalid email|not a valid email/i.test(error.message)) return invalidEmailError();
        return { success: false, error: 'Could not resend the confirmation email. Please try again later.' };
      }
      return { success: true };
    } catch {
      return { success: false, error: 'Could not reach the email service. Check your connection and try again.' };
    }
  };

  const updatePassword = async (newPassword: string): Promise<{ success: boolean; error?: string }> => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { success: false, error: error.message };
    return { success: true };
  };

  // ── Update Profile Metadata ───────────────────────────────────────────────
  // Header-overflow guard: these fields are mirrored into Supabase Auth
  // user_metadata, which is embedded in the JWT and persisted by @supabase/ssr
  // as Cookie header(s) on EVERY request (including /_next/static assets). An
  // unbounded bio or a pasted data:image URL as avatarUrl inflates the session
  // cookie past Node's 16 KB header limit, and the custom server then rejects
  // requests with `clientError Parse Error: Header overflow` before Next.js
  // even runs. Caps below keep the session cookie small; photo uploads go to
  // Supabase Storage (uploadProfileAvatar) and only the short public URL is
  // stored here.
  const PROFILE_FIELD_LIMITS = { displayName: 80, username: 40, bio: 500, avatarUrl: 2048 };

  function sanitizeProfileUpdates(updates: Partial<UserProfile>): { clean: Partial<UserProfile>; error?: string } {
    const clean: Partial<UserProfile> = { ...updates };
    if (typeof clean.displayName === 'string') clean.displayName = clean.displayName.trim().slice(0, PROFILE_FIELD_LIMITS.displayName);
    if (typeof clean.username === 'string') clean.username = clean.username.replace('@', '').trim().toLowerCase().slice(0, PROFILE_FIELD_LIMITS.username);
    if (typeof clean.bio === 'string') clean.bio = clean.bio.slice(0, PROFILE_FIELD_LIMITS.bio);
    if (typeof clean.avatarUrl === 'string') {
      const url = clean.avatarUrl.trim();
      if (url.length > PROFILE_FIELD_LIMITS.avatarUrl) {
        return { clean, error: 'Profile photo URL is too long. Upload the photo instead of pasting its data.' };
      }
      // Only remote http(s) URLs belong in auth metadata. data:/blob: URLs are
      // megabytes of base64 that would blow up the session cookie for every request.
      if (url !== '' && !/^https?:\/\//i.test(url)) {
        return { clean, error: 'That photo value cannot be saved to your profile (pasted image data is too large). Use Upload Photo instead.' };
      }
      clean.avatarUrl = url;
    }
    return { clean };
  }

  const updateProfile = async (updates: Partial<UserProfile>): Promise<{ success: boolean; error?: string }> => {
    if (user) {
      const { clean, error: sanitizeError } = sanitizeProfileUpdates(updates);
      if (sanitizeError) return { success: false, error: sanitizeError };
      const updated = { ...user, ...clean };
      setCurrentUserSession(updated);
      const realSession = !!session?.user && session.user.id === updated.id;
      if (realSession) {
        // Persist to the DB row first; the auth metadata write is the second
        // source (used to rebuild the profile on next sign-in). If the DB
        // write fails, abort so the UI can surface the real error instead of
        // silently reverting after a reload.
        try {
          await syncProfileToDb({
            id: updated.id,
            displayName: updated.displayName,
            username: updated.username,
            bio: updated.bio,
            avatarUrl: updated.avatarUrl,
          });
        } catch (err) {
          return {
            success: false,
            error: (err as Error)?.message || 'Could not save your profile. Please try again.',
          };
        }
        try {
          const { error } = await supabase.auth.updateUser({
            data: {
              full_name: clean.displayName,
              username: clean.username,
              bio: clean.bio,
              avatar_url: clean.avatarUrl ?? '',
            },
          });
          if (error) {
            return {
              success: false,
              error: `Profile saved, but your account metadata could not be updated: ${error.message}`,
            };
          }
        } catch (err) {
          return {
            success: false,
            error: `Profile saved, but your account metadata could not be updated: ${(err as Error)?.message || 'unknown error'}`,
          };
        }
      }
      // NOT realSession: the profile being edited belongs to a local account
      // that is not the active Supabase session — writing to auth metadata
      // would pollute the WRONG account, so the update is intentionally
      // local-only until that account signs in again.
    }
    return { success: true };
  };

  // ── Refresh User ──────────────────────────────────────────────────────────
  const refreshUser = async () => {
    const { data: { user: refreshed }, error } = await supabase.auth.getUser();
    if (error) {
      if (isInvalidAuthSession(error)) {
        // Authoritative rejection (e.g. the account was deleted elsewhere):
        // the presented session can never verify again, so drop it instead
        // of re-sending a stale cookie that repeats the failure forever.
        // signOut ignores the revoke failure for unknown users/auth sessions
        // and removes all session cookies (incl. chunks) locally.
        try {
          await supabase.auth.signOut();
        } catch {
          /* local state is cleared below regardless */
        }
        setSupabaseUser(null);
        setUser(null);
        setSession(null);
        if (typeof window !== 'undefined') {
          localStorage.removeItem(LOCAL_USER_KEY);
        }
      }
      return;
    }
    if (refreshed) {
      setSupabaseUser(refreshed);
      setCurrentUserSession(await applyDbRoles(buildProfile(refreshed)));
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        supabaseUser,
        session,
        isAuthenticated: !!user,
        isLoading,
        allAccounts,
        switchAccount,
        signUpWithEmail,
        signInWithEmail,
        signInWithGoogle,
        signInWithPhone,
        verifyPhoneOtp,
        signOut,
        resetPassword,
        resendConfirmationEmail,
        updatePassword,
        updateProfile,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
