import { NextResponse } from 'next/server';
import type { SupabaseClient, User } from '@supabase/supabase-js';

/**
 * Authoritative email-verification check. Supabase's `email_confirmed_at`
 * (or `confirmed_at`) is the only trusted proof; never use client flags.
 */
export function isEmailVerified(user: User | null | undefined): boolean {
  return !!user && (!!user.email_confirmed_at || !!(user as any).confirmed_at);
}

/**
 * Returns the authenticated user only when their email is verified.
 * `null` user means anonymous or unverified.
 */
export async function getVerifiedUser(
  supabase: SupabaseClient
): Promise<{ user: User | null; error: any }> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) return { user: null, error: error ?? null };
  if (!isEmailVerified(data.user)) return { user: null, error: { message: 'Email verification required', status: 403 } };
  return { user: data.user, error: null };
}

/**
 * Convenience guard for API route handlers. Returns a 403 response when the
 * caller is anonymous or unverified, otherwise null.
 */
export function unverifiedResponse(): NextResponse {
  return NextResponse.json({ error: 'Email verification required' }, { status: 403 });
}
