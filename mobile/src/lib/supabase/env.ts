/**
 * Public runtime configuration.
 *
 * Only ever `EXPO_PUBLIC_*` values — these are inlined into the client bundle by
 * design, exactly like the web client's `NEXT_PUBLIC_*` values. The service-role
 * key and every provider API key live server-side and must never appear here.
 *
 * The Supabase URL and publishable (anon) key fall back to the same public
 * values `src/lib/supabase/client.ts` uses, so a fresh clone runs against the
 * existing backend with no configuration. `EXPO_PUBLIC_R1_API_ORIGIN` has no
 * safe default and must be set to talk to the Next.js API surface.
 */

/** The R1 Supabase project (public). Mirrors the web client's fallback. */
export const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://pdioqpxvgiotuhkvbchj.supabase.co';

/** The publishable / anon key. Safe in a client bundle; RLS enforces access. */
export const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_Hx0b5j1N-F00qM9LdiLmIA_jWnSXuhj';

/**
 * Origin of the R1 Next.js deployment, used only for the few `/api/*` routes
 * that accept `Authorization: Bearer <access_token>`. Trailing slashes are
 * stripped so path joining is unambiguous.
 */
export const API_ORIGIN = (process.env.EXPO_PUBLIC_R1_API_ORIGIN || '').replace(/\/+$/, '');

export const IS_API_ORIGIN_CONFIGURED = API_ORIGIN.length > 0;

/** True only for a well-formed http(s) origin. */
export function isValidApiOrigin(value: string): boolean {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}