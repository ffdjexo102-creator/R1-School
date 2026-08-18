/**
 * Client-side view of the Supabase Auth provider configuration.
 *
 * The /auth/v1/settings endpoint is public (apikey header only) and reports
 * which providers the dashboard has enabled. The auth pages render only the
 * enabled sign-in methods, so a disabled provider never surfaces
 * GoTrue's raw "provider is not enabled" error to the user.
 *
 * The settings probe is best-effort: on any failure we return null and callers
 * keep showing all providers (previous behaviour), so sign-in is never broken
 * by the availability probe itself.
 */

export type ProviderSettings = {
  google: boolean;
  phone: boolean;
};

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://pdioqpxvgiotuhkvbchj.supabase.co';
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

const CACHE_TTL_MS = 5 * 60 * 1000;

let cache: { at: number; value: ProviderSettings } | null = null;

export async function getProviderSettings(): Promise<ProviderSettings | null> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.value;

  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: ANON_KEY },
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