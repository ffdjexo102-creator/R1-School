// ─── Server-only BYO NVIDIA API key storage ────────────────────────────────
// The student's own NVIDIA key lives ONLY in the database (user_ai_keys),
// reachable exclusively through SECURITY DEFINER RPCs that derive the owner
// from auth.uid() — never from a client-supplied user_id. The key value never
// touches localStorage, sessionStorage, URLs, logs, analytics or the client
// bundle; these wrappers only ever return it to server-side code.
//
// Graceful degradation: any RPC failure is treated as "absent" so the app
// keeps working while the migration is pending.

import { createServerSupabaseClient } from '@/lib/supabase/server';

/** Does the authenticated user have a connected API key? */
export async function hasMyAiKey(): Promise<boolean> {
  try {
    const { data, error } = await createServerSupabaseClient().rpc('has_my_ai_key');
    return !error && data === true;
  } catch {
    return false;
  }
}

/** Store (or replace) the authenticated user's own key. Returns false on failure. */
export async function saveMyAiKey(apiKey: string): Promise<boolean> {
  try {
    const { data, error } = await createServerSupabaseClient().rpc('save_my_ai_key', {
      p_api_key: apiKey,
    });
    return !error && data === true;
  } catch {
    return false;
  }
}

/** Server-side read of the authenticated user's own key ('' when absent). */
export async function getMyAiKey(): Promise<string> {
  try {
    const { data, error } = await createServerSupabaseClient().rpc('get_my_ai_key');
    return !error && typeof data === 'string' ? data : '';
  } catch {
    return '';
  }
}

/** Remove the authenticated user's own key (disconnect). */
export async function clearMyAiKey(): Promise<boolean> {
  try {
    const { data, error } = await createServerSupabaseClient().rpc('clear_my_ai_key');
    return !error && data === true;
  } catch {
    return false;
  }
}