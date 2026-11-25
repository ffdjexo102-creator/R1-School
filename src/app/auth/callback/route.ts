import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { EmailOtpType } from '@supabase/supabase-js';

// One-time-token types this app consumes server-side. Includes email
// confirmation ('signup'/'email') and password recovery.
const CONSUMABLE_TYPES: EmailOtpType[] = ['signup', 'email', 'recovery', 'email_change'];

function getPublicOrigin(request: Request): string {
  const url = new URL(request.url);
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const rawHost = forwardedHost || request.headers.get('host')?.split(',')[0]?.trim() || url.host;
  if (rawHost.startsWith('0.0.0.0') || rawHost.startsWith('[::') || rawHost === '::') {
    const port = url.port ? `:${url.port}` : '';
    return `${url.protocol}//localhost${port}`;
  }
  if (forwardedHost) {
    const rawProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
    const isLocal = rawHost.startsWith('localhost') || rawHost.startsWith('127.0.0.1');
    const proto = rawProto === 'http' && isLocal ? 'http' : rawProto === 'http' || rawProto === 'https' ? rawProto : 'https';
    return `${proto}://${rawHost}`;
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

    // The PKCE auth code is single-use. A duplicate delivery of the same
    // callback (browser back/forward, tab replay, retry after a slow first
    // exchange) burns it — but the FIRST delivery already established the
    // session, so check that before declaring failure. Verification goes
    // through getUser() (asks the auth server; never trusts cookie contents)
    // on this request's own cookie context.
    const errorCode =
      typeof (error as { code?: unknown }).code === 'string'
        ? (error as { code: string }).code
        : '';
    const codeAlreadyConsumed =
      errorCode === 'flow_state_already_used' ||
      errorCode === 'flow_state_not_found' ||
      errorCode === 'bad_code_verifier';
    console.warn('[auth/callback] exchangeCodeForSession failed', {
      code: errorCode || undefined,
      status: (error as { status?: unknown }).status ?? undefined,
    });
    if (codeAlreadyConsumed) {
      const { data, error: userError } = await supabase.auth.getUser();
      if (!userError && data?.user) {
        // The earlier, successful exchange owns this session — continue.
        return NextResponse.redirect(`${origin}${next}`);
      }
      return NextResponse.redirect(`${origin}/auth/login?error=session_used`);
    }

    return NextResponse.redirect(`${origin}/auth/login?error=auth_callback_error`);
  }

  const providerError = searchParams.get('error');
  if (providerError === 'access_denied') {
    return NextResponse.redirect(`${origin}/auth/login?error=access_denied`);
  }

  // Nothing to consume.
  return NextResponse.redirect(`${origin}/auth/login?error=auth_callback_error`);
}
