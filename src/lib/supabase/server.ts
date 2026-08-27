import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';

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
// request as the anon role and answers 401 (the live tower regression).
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
  const cookieStore = cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://pdioqpxvgiotuhkvbchj.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_Hx0b5j1N-F00qM9LdiLmIA_jWnSXuhj',
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          try {
            // options (ssr defaults) spread FIRST so the hardened flags always win
            cookieStore.set({ name, value, ...cookieOptions(name, options) });
          } catch {
            // Server Component — can't set cookies
          }
        },
        remove(name: string, options: CookieOptions) {
          try {
            cookieStore.set({ name, value: '', ...cookieOptions(name, options) });
          } catch {
            // Server Component — can't remove cookies
          }
        },
      },
    }
  );
}
