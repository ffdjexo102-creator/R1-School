/**
 * Admin Provider Registry — system-wide AI provider configuration layer.
 *
 * This module resolves the active admin-configured provider for the AI runtime.
 * It does NOT expose api_key to the client; it is server-only.
 *
 * Usage in server routes:
 *   const provider = await getActiveProviderConfig();
 *   if (provider) { use provider.api_key, provider.model_id, provider.base_url }
 *   else fallback to env / per-user key
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ProviderId } from '@/lib/ai/provider-config';

export interface AdminProviderConfig {
  id: string;
  provider: ProviderId;
  name: string;
  model_id: string;
  base_url: string;
  api_key: string | null;
  enabled: boolean;
}

function getServiceSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

function getAnonSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return createClient(url, anonKey, { auth: { persistSession: false } });
}

/**
 * Get the active (first enabled) admin provider config, server-only.
 * Returns null if none configured or if DB unavailable.
 * The api_key is included server-side only; callers must not return it to clients.
 */
export async function getActiveProviderConfig(): Promise<AdminProviderConfig | null> {
  // Prefer service_role to bypass RLS (so any authenticated student can benefit from admin config)
  let supabase = getServiceSupabase();
  if (!supabase) supabase = getAnonSupabase();
  if (!supabase) return null;

  try {
    const { data, error } = await supabase
      .from('ai_provider_configs')
      .select('id, provider, name, model_id, base_url, api_key, enabled')
      .eq('enabled', true)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error || !data) return null;
    // Validate provider is one of the four
    if (!['openai', 'openrouter', 'nvidia', 'gemini'].includes(data.provider)) return null;
    return data as AdminProviderConfig;
  } catch {
    return null;
  }
}

/**
 * Get all enabled provider configs (for admin UI or for provider selection logic).
 * Server-only, includes api_key.
 */
export async function getAllEnabledProviders(): Promise<AdminProviderConfig[]> {
  const supabase = getServiceSupabase() ?? getAnonSupabase();
  if (!supabase) return [];
  try {
    const { data, error } = await supabase
      .from('ai_provider_configs')
      .select('id, provider, name, model_id, base_url, api_key, enabled')
      .eq('enabled', true)
      .order('created_at', { ascending: true });
    if (error || !data) return [];
    return data as AdminProviderConfig[];
  } catch {
    return [];
  }
}

/**
 * Resolve provider for a given model or provider preference.
 * If the admin has configured a provider matching the requested provider, use it;
 * otherwise fallback to the first enabled.
 */
export async function resolveProvider(preferredProvider?: ProviderId): Promise<AdminProviderConfig | null> {
  if (preferredProvider) {
    const supabase = getServiceSupabase() ?? getAnonSupabase();
    if (supabase) {
      try {
        const { data } = await supabase
          .from('ai_provider_configs')
          .select('id, provider, name, model_id, base_url, api_key, enabled')
          .eq('provider', preferredProvider)
          .eq('enabled', true)
          .limit(1)
          .maybeSingle();
        if (data) return data as AdminProviderConfig;
      } catch {}
    }
  }
  return getActiveProviderConfig();
}
