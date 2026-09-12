// Server-only FAAT (OpenCode Zen) key storage — mirrors user_ai_keys pattern
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function hasMyFaatKey(): Promise<boolean> {
  try {
    const client = createServerSupabaseClient();
    const { data, error } = await client.rpc('has_my_faat_key' as unknown as never);
    if (!error) return data === true;
    return false;
  } catch {
    return false;
  }
}

export async function saveMyFaatKey(apiKey: string): Promise<boolean> {
  try {
    const client = createServerSupabaseClient();
    const { data, error } = await (client.rpc as unknown as (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>)(
      'save_my_faat_key',
      { p_api_key: apiKey }
    );
    if (error) {
      console.error(`[faat-key-store] save_my_faat_key failed (${error.code ?? 'unknown'}): ${error.message ?? 'unknown'}`);
      return false;
    }
    return data === true;
  } catch (err: unknown) {
    console.error('[faat-key-store] save_my_faat_key threw:', err instanceof Error ? err.message : String(err));
    return false;
  }
}

export async function getMyFaatKey(): Promise<string> {
  try {
    const client = createServerSupabaseClient();
    const { data, error } = await client.rpc('get_my_faat_key' as unknown as never);
    if (!error && typeof data === 'string') return data;
    return '';
  } catch {
    return '';
  }
}

export async function clearMyFaatKey(): Promise<boolean> {
  try {
    const client = createServerSupabaseClient();
    const { data, error } = await client.rpc('clear_my_faat_key' as unknown as never);
    if (!error) return data === true;
    return false;
  } catch {
    return false;
  }
}
