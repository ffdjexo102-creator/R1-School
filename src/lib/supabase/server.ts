import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { getSupabasePublicConfig, getSupabaseUrl } from './public-config';

// Auth cookies are hardened at write time so they can never be created
// without these flags, regardless of caller-supplied options:
// - httpOnly: not readable by JavaScript (XSS cannot steal the session)
// - sameSite 'lax': no cross-site cookie sending (CSRF mitigation)
// - secure: only transmitted over HTTPS (HSTS/CSP handled separately)
const HARDENED_COOKIE_OPTIONS: CookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
};

// The Supabase auth session cookie (sb-<ref>-auth-token, incl. chunk suffixes)
// must stay readable by JavaScript: @supabase/ssr's createBrowserClient reads
// and writes the session exclusively through document.cookie, which cannot see
// httpOnly cookies. An httpOnly session cookie makes every browser-side
// Supabase call lose its Authorization header — PostgREST then treats the
// request as the anon role and answers 401.
// All other cookies keep the hardened flags.
function isSessionCookie(name: string): boolean {
  return /^sb-.+-auth-token(\.\d+)?$/.test(name);
}

function cookieOptions(name: string, options: CookieOptions): CookieOptions {
  return isSessionCookie(name)
    ? { ...options, ...HARDENED_COOKIE_OPTIONS, httpOnly: false }
    : { ...options, ...HARDENED_COOKIE_OPTIONS };
}

export function createServerSupabaseClient() {
  const { url, anonKey } = getSupabasePublicConfig();
  return createServerClient(
    url,
    anonKey,
    {
      cookies: {
        // Next.js 16 requires awaiting cookies(). The Supabase SSR client
        // supports async cookie methods, so callers can keep creating this
        // client synchronously instead of awaiting at every call site.
        async getAll() {
          try {
            return (await cookies()).getAll();
          } catch (error) {
            // Outside a request scope (background work/tests), behave as an
            // anonymous client instead of leaking an unhandled rejection.
            // Any other failure is real and must still surface.
            if (error instanceof Error && error.message.includes('outside a request scope')) {
              return [];
            }
            throw error;
          }
        },
        async setAll(cookiesToSet) {
          try {
            const cookieStore = await cookies();
            for (const { name, value, options } of cookiesToSet) {
              // options (ssr defaults) spread FIRST so the hardened flags always win
              cookieStore.set({ name, value, ...cookieOptions(name, options) });
            }
          } catch {
            // Server Component — can't set cookies
          }
        },
      },
    }
  );
}

/**
 * Service-role client — bypasses RLS/column grants.
 * Use ONLY server-side, scoped to the authenticated user's own row (auth.uid()).
 * Never expose to the client bundle.
 *
 * IMPORTANT: when SUPABASE_SERVICE_ROLE_KEY is missing (local dev, misconfigured
 * deploy), this returns the cookie-authenticated client instead. That client is
 * NOT privileged: RLS and column-level REVOKEs still apply, so privileged
 * queries can fail with 42501. Callers that require privileged access must
 * check the key and fail closed — see the welcome status/complete routes.
 */
export function createServiceSupabaseClient() {
  const url = getSupabaseUrl();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!serviceKey) {
    // Not privileged: RLS and column grants still apply to this fallback.
    return createServerSupabaseClient() as any;
  }
  // Service role does not need cookies — it has full DB access.
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
