/**
 * The single Supabase client for the mobile app.
 *
 * Contract notes (see docs/expo-mobile-agent-contract.md):
 * - This is the SAME Supabase project the web app uses. Skills, XP, lessons,
 *   community, chat and R1 progression all live there behind row-level
 *   security, so the native app talks to PostgREST/RPC directly instead of
 *   inventing a parallel API.
 * - Sessions are persisted in the platform keystore via `secureAuthStorage` and
 *   refreshed automatically, which is what makes "persistent login" work across
 *   app restarts.
 * - `detectSessionInUrl` stays off: there is no URL to parse on native, and the
 *   OAuth exchange is driven explicitly by the auth provider.
 * - Only the publishable (anon) key is bundled. RLS is the security boundary.
 */

import './polyfills';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { SUPABASE_ANON_KEY, SUPABASE_URL } from './env';
import { secureAuthStorage } from './auth-storage';
import {
  getValidSessionWithAuth,
  refreshSessionWithAuth,
  resetSessionRefreshState,
} from './session-refresh';

let client: SupabaseClient | null = null;

export function resetAuthRefreshState(): void {
  resetSessionRefreshState();
}

export function getSupabaseClient(): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        storage: secureAuthStorage,
        storageKey: 'r1-mobile-auth',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        flowType: 'pkce',
      },
      global: {
        headers: { 'x-r1-client': 'mobile' },
      },
    });
  }
  return client;
}

/** The project ref shown in Settings → About (never a secret). */
export function supabaseProjectRef(): string {
  try {
    return new URL(SUPABASE_URL).hostname.split('.')[0] ?? '';
  } catch {
    return '';
  }
}

/**
 * The current valid access token, or null. Proactively refreshes if expired or
 * expiring soon. Never logged, never stored anywhere else.
 */
export async function getAccessToken(): Promise<string | null> {
  const { session } = await getValidSessionWithAuth(getSupabaseClient().auth);
  return session?.access_token ?? null;
}

/**
 * Force a deduplicated session refresh (used after an HTTP 401 before failing
 * loudly). Returns the fresh access token or null if the refresh token expired.
 */
export async function refreshAccessToken(): Promise<string | null> {
  const auth = getSupabaseClient().auth;
  const { data } = await auth.getSession().catch(() => ({ data: { session: null } }));
  const expectedUid = data?.session?.user?.id ?? null;
  const { session } = await refreshSessionWithAuth(auth, expectedUid);
  return session?.access_token ?? null;
}