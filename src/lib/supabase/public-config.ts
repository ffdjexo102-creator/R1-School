/**
 * Single source of truth for the PUBLIC Supabase project configuration.
 *
 * The project's URL and publishable key are public by design (they ship in the
 * browser bundle), and this deployment has always run against the same project,
 * so every Supabase consumer resolves them through this one module instead of
 * re-declaring `process.env.NEXT_PUBLIC_* || '<fallback>'` in a dozen files.
 *
 * Why it matters: the empty-string fallback is the actual bug. A module that
 * fell back to `''` (e.g. the auth provider-settings probe) sent an empty
 * `apikey` header, so the PUBLIC `/auth/v1/settings` endpoint answered 401 on
 * every page load and the sign-in pages could not learn which providers are
 * enabled — they then showed disabled providers whose buttons fail with
 * GoTrue's raw "provider is not enabled" copy. A consistent non-empty
 * publishable fallback removes the 401 and lets the probe work without any
 * environment variable being set.
 *
 * `process.env.NEXT_PUBLIC_*` references are written literally below so
 * Next.js can inline them into the client bundle at build time.
 */

export const DEFAULT_SUPABASE_URL = 'https://pdioqpxvgiotuhkvbchj.supabase.co';
export const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_Hx0b5j1N-F00qM9LdiLmIA_jWnSXuhj';

/** Resolved Supabase project URL (never empty). */
export function getSupabaseUrl(): string {
  return process.env.NEXT_PUBLIC_SUPABASE_URL || DEFAULT_SUPABASE_URL;
}

/** Resolved public publishable/anon key (never empty). */
export function getSupabaseAnonKey(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    DEFAULT_SUPABASE_PUBLISHABLE_KEY
  );
}

/** Convenience bundle for call sites that need both values at once. */
export function getSupabasePublicConfig(): { url: string; anonKey: string } {
  return { url: getSupabaseUrl(), anonKey: getSupabaseAnonKey() };
}

/**
 * Extract the project ref (`<ref>.supabase.co` → `<ref>`) from the resolved
 * URL, or null when it cannot be determined. Used to tell current-project
 * session cookies apart from stale ones.
 */
export function getSupabaseProjectRef(): string | null {
  try {
    const host = new URL(getSupabaseUrl()).hostname;
    const ref = host.split('.')[0] || '';
    return /^[a-z0-9]{10,}$/i.test(ref) ? ref : null;
  } catch {
    return null;
  }
}
