import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';

import type { AuthProvider } from './api';
import type { MobileConfig } from './config';
import type { BridgeableSession } from './session-cookie';

/**
 * Supabase auth for the native client.
 *
 * The refresh token is kept in `expo-secure-store` (Keychain / Keystore), never
 * in AsyncStorage and never in plain module state that could be dumped. The
 * access token lives in memory only. Provider API keys are never part of this
 * app — every model call is proxied by the web API, and the only credential the
 * device holds is the user's own Supabase session.
 */

const REFRESH_TOKEN_KEY = 'r1.mobile.refresh_token';

export interface SessionUser {
  id: string;
  email: string | null;
}

export class SessionStore implements AuthProvider {
  private readonly client: SupabaseClient;
  private session: BridgeableSession | null = null;
  private restored = false;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly config: MobileConfig) {
    this.client = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: {
        // Persistence is owned by this class so the token can live in the
        // device keychain instead of AsyncStorage.
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  private adopt(session: BridgeableSession | null): void {
    this.session = session;
    this.emit();
  }

  async signInWithPassword(email: string, password: string): Promise<SessionUser> {
    const { data, error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    if (!data.session) throw new Error('Sign-in succeeded but no session was returned.');

    if (data.session.refresh_token) {
      await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, data.session.refresh_token);
    }
    this.adopt(data.session as unknown as BridgeableSession);
    this.restored = true;
    return { id: data.session.user.id, email: data.session.user.email ?? null };
  }

  /** Restore a persisted session at app start. Returns the user, or null. */
  async restore(): Promise<SessionUser | null> {
    if (this.session?.access_token) return this.userFromSession();
    if (this.restored) return null;

    let refreshToken: string | null = null;
    try {
      refreshToken = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
    } catch {
      refreshToken = null;
    }
    this.restored = true;
    if (!refreshToken) return null;

    try {
      const { data, error } = await this.client.auth.refreshSession({ refresh_token: refreshToken });
      if (error || !data.session) {
        await this.clearPersisted();
        return null;
      }
      if (data.session.refresh_token) {
        await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, data.session.refresh_token);
      }
      this.adopt(data.session as unknown as BridgeableSession);
      return this.userFromSession();
    } catch {
      return null;
    }
  }

  async signOut(): Promise<void> {
    try {
      await this.client.auth.signOut();
    } catch {
      // Best effort: local state is cleared regardless.
    }
    await this.clearPersisted();
    this.restored = true;
    this.adopt(null);
  }

  private async clearPersisted(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
    } catch {
      // Nothing else to do — the in-memory session is cleared by the caller.
    }
  }

  user(): SessionUser | null {
    return this.session?.access_token ? this.userFromSession() : null;
  }

  private userFromSession(): SessionUser | null {
    const user = this.session?.user as { id?: string; email?: string | null } | undefined;
    if (!user?.id) return null;
    return { id: user.id, email: user.email ?? null };
  }

  /**
   * AuthProvider implementation. Refreshes an about-to-expire token so the
   * server-side `auth.getUser()` verification always sees a live access token.
   */
  async getSession(): Promise<BridgeableSession | null> {
    const session = this.session;
    if (!session?.access_token) return null;

    const expiresAt = session.expires_at;
    if (typeof expiresAt === 'number' && expiresAt * 1000 - Date.now() < 60_000) {
      const refreshToken = session.refresh_token;
      if (!refreshToken) return session;
      try {
        const { data } = await this.client.auth.refreshSession({ refresh_token: refreshToken });
        if (data.session) {
          if (data.session.refresh_token) {
            await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, data.session.refresh_token);
          }
          this.adopt(data.session as unknown as BridgeableSession);
        }
      } catch {
        // Keep the current session; the request will surface a 401 if it is dead.
      }
    }
    return this.session;
  }
}

export function createSessionStore(config: MobileConfig): SessionStore {
  return new SessionStore(config);
}