/**
 * Client-side view of the Supabase Auth provider configuration.
 *
 * The /auth/v1/settings endpoint is public (apikey header only) and reports
 * which providers the dashboard has enabled. The auth pages render only the
 * enabled sign-in methods, so a disabled provider never surfaces
 * GoTrue's raw "provider is not enabled" error to the user.
 *
 * The apikey comes from the shared public-config resolver, which guarantees a
 * non-empty publishable key. Previously this module fell back to '', so the
 * request had no apikey at all and the endpoint answered 401 on every page
 * load — the probe silently failed and every provider (enabled or not) was
 * shown.
 *
 * The settings probe is best-effort: on any failure we return null and callers
 * keep showing all providers, so sign-in is never broken by the availability
 * probe itself.
 */

import { getSupabasePublicConfig } from '@/lib/supabase/public-config';

export type ProviderSettings = {
  google: boolean;
  phone: boolean;
};

const CACHE_TTL_MS = 5 * 60 * 1000;

let cache: { at: number; value: ProviderSettings } | null = null;

export async function getProviderSettings(): Promise<ProviderSettings | null> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.value;

  const { url, anonKey } = getSupabasePublicConfig();

  try {
    const res = await fetch(`${url}/auth/v1/settings`, {
      headers: { apikey: anonKey },
    });
    if (!res.ok) return null;

    const json = (await res.json()) as {
      external?: { google?: boolean; phone?: boolean };
    };

    const value: ProviderSettings = {
      google: json.external?.google === true,
      phone: json.external?.phone === true,
    };

    cache = { at: Date.now(), value };
    return value;
  } catch {
    return null;
  }
}
