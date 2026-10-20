import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { EmailOtpType } from '@supabase/supabase-js';

// One-time-token types this app consumes server-side. Includes email
// confirmation ('signup'/'email') and password recovery.
const CONSUMABLE_TYPES: EmailOtpType[] = ['signup', 'email', 'recovery', 'email_change'];

function getPublicOrigin(request: Request): string {
  const url = new URL(request.url);
  const host = url.host;
  if (host.startsWith('0.0.0.0') || host.startsWith('[::') || host === '::') {
    const port = url.port ? `:${url.port}` : '';
    return `${url.protocol}//localhost${port}`;
  }
  return url.origin;
}

function safeNext(raw: string | null): string {
  const n = raw ?? '/community';
  return n.startsWith('/') && !n.startsWith('//') ? n : '/community';
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const origin = getPublicOrigin(request);
  const code = searchParams.get('code');
  const next = safeNext(searchParams.get('next'));

  const supabase = createServerSupabaseClient();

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
    // Expired / invalid / reused / malformed token.
    return NextResponse.redirect(`${origin}/auth/verify-email?error=invalid_or_expired_link`);
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
    return NextResponse.redirect(`${origin}/auth/login?error=auth_callback_error`);
  }

  // Nothing to consume.
  return NextResponse.redirect(`${origin}/auth/login?error=auth_callback_error`);
}
