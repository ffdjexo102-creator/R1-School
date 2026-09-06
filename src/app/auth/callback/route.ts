import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { EmailOtpType } from '@supabase/supabase-js';

// Only one-time-token types this app issues are consumed server-side.
// Everything else (e.g. magiclink) fails closed to the login page.
const CONSUMABLE_TYPES: EmailOtpType[] = ['recovery'];

function getPublicOrigin(request: Request): string {
  const url = new URL(request.url);
  const host = url.host; // e.g. "0.0.0.0:3000" or "localhost:3000"
  // Bind host (0.0.0.0 / ::) must never be exposed to the browser.
  // Map it to localhost for the public-facing redirect origin.
  if (host.startsWith('0.0.0.0') || host.startsWith('[::') || host === '::') {
    const port = url.port ? `:${url.port}` : '';
    return `${url.protocol}//localhost${port}`;
  }
  return url.origin;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const origin = getPublicOrigin(request);
  const code = searchParams.get('code');
  // Open-redirect guard: only same-site relative paths are allowed. Anything
  // absolute, protocol-relative ('//…') or malformed falls back to /dashboard.
  const rawNext = searchParams.get('next') ?? '/dashboard';
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/dashboard';

  const supabase = createServerSupabaseClient();

  // Password-recovery (and other one-time-token) flow: the emailed link carries
  // ?token_hash=…&type=recovery instead of an OAuth code. Exchange it now so
  // the session is established server-side (cookie) before the redirect.
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type');
  if (tokenHash && type && CONSUMABLE_TYPES.includes(type as EmailOtpType)) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: type as EmailOtpType,
    });
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
    return NextResponse.redirect(`${origin}/auth/login?error=recovery_link_invalid`);
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  // Return to login on error
  return NextResponse.redirect(`${origin}/auth/login?error=auth_callback_error`);
}
