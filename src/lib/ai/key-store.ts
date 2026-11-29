// ─── Server-only BYO Gemini API key storage ────────────────────────────────
// The student's own Gemini key lives ONLY in the database (user_ai_keys.gemini_api_key),
// reachable exclusively through SECURITY DEFINER RPCs that derive the owner
// from auth.uid() — never from a client-supplied user_id. The key value never
// touches localStorage, sessionStorage, URLs, logs, analytics or the client
// bundle; these wrappers only ever return it to server-side code.
//
// Graceful degradation: any RPC failure is treated as "absent" so the app
// keeps working while the migration is pending.

import { createServerSupabaseClient } from '@/lib/supabase/server';

/** Does the authenticated user have a connected Gemini key? */
export async function hasMyGeminiKey(): Promise<boolean> {
  try {
    // Prefer new Gemini RPC, fallback to legacy for rolling deploy
    const client = createServerSupabaseClient();
    const { data, error } = await client.rpc('has_my_gemini_key' as any);
    if (!error) return data === true;
    const legacy = await client.rpc('has_my_ai_key' as any);
    return !legacy.error && legacy.data === true;
  } catch {
    return false;
  }
}

/** Store (or replace) the authenticated user's own Gemini key. Returns false on failure. */
export async function saveMyGeminiKey(apiKey: string): Promise<boolean> {
  try {
    const trimmed = apiKey.trim();
    const client = createServerSupabaseClient();
    const { data, error } = await client.rpc('save_my_gemini_key' as any, {
      p_gemini_api_key: trimmed,
    } as any);
    if (error) {
      // Fallback for older RPC param name or legacy wrapper during rolling deploy
      const compat = await client.rpc('save_my_gemini_key' as any, {
        p_api_key: trimmed,
      } as any);
      if (!compat.error && compat.data === true) return true;
      const legacy = await client.rpc('save_my_ai_key' as any, { p_api_key: trimmed } as any);
      if (legacy.error) {
        console.error(
          `[key-store] save_my_gemini_key RPC failed (${error.code ?? 'unknown'}): ${error.message ?? 'unknown error'}`,
        );
        return false;
      }
      return legacy.data === true;
    }
    return data === true;
  } catch (err: unknown) {
    console.error(
      '[key-store] save_my_gemini_key threw:',
      err instanceof Error ? err.message : String(err),
    );
    return false;
  }
}

/** Server-side read of the authenticated user's own Gemini key ('' when absent). */
export async function getMyGeminiKey(): Promise<string> {
  try {
    const client = createServerSupabaseClient();
    const { data, error } = await client.rpc('get_my_gemini_key' as any);
    if (!error && typeof data === 'string') return data;
    // Fallback to legacy
    const legacy = await client.rpc('get_my_ai_key' as any);
    return !legacy.error && typeof legacy.data === 'string' ? legacy.data : '';
  } catch {
    return '';
  }
}

/** Alias for read_my_gemini_key RPC */
export async function readMyGeminiKey(): Promise<string> {
  try {
    const client = createServerSupabaseClient();
    const { data, error } = await client.rpc('read_my_gemini_key' as any);
    if (!error && typeof data === 'string') return data;
    return getMyGeminiKey();
  } catch {
    return '';
  }
}

/** Remove the authenticated user's own Gemini key (disconnect). */
export async function clearMyGeminiKey(): Promise<boolean> {
  try {
    const client = createServerSupabaseClient();
    const { data, error } = await client.rpc('clear_my_gemini_key' as any);
    if (!error) return data === true;
    const legacy = await client.rpc('clear_my_ai_key' as any);
    return !legacy.error && legacy.data === true;
  } catch {
    return false;
  }
}

// ── Legacy aliases (for rolling deploy — old code still imports these) ───────
export const hasMyAiKey = hasMyGeminiKey;
export const saveMyAiKey = saveMyGeminiKey;
export const getMyAiKey = getMyGeminiKey;
export const clearMyAiKey = clearMyGeminiKey;
