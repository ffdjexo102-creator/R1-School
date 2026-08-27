import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';

// Mirror of the hardened flags in server.ts — cookies minted inside the
// middleware path get the same protection (httpOnly, sameSite=lax, secure).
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

export async function updateSession(request: NextRequest): Promise<{
  response: NextResponse;
  supabase: SupabaseClient;
}> {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://pdioqpxvgiotuhkvbchj.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_Hx0b5j1N-F00qM9LdiLmIA_jWnSXuhj',
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          // options (ssr defaults) spread FIRST so the hardened flags always win
          request.cookies.set({ name, value, ...cookieOptions(name, options) });
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          });
          response.cookies.set({ name, value, ...cookieOptions(name, options) });
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({ name, value: '', ...cookieOptions(name, options) });
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          });
          response.cookies.set({ name, value: '', ...cookieOptions(name, options) });
        },
      },
    }
  );

  // No unconditional getSession() here — auth decisions in middleware.ts
  // use getUser(), which verifies the JWT with the auth server instead of
  // trusting the (spoofable) contents of the session cookie.
  return { response, supabase };
}

