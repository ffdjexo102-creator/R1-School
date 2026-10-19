/**
 * Auth error translation.
 *
 * Supabase/GoTrue returns terse, sometimes leaky messages. The web client maps
 * every failure to a small set of catalogue keys and is deliberately
 * enumeration-neutral (a wrong password and a non-existent account produce the
 * same wording). This module reproduces that contract for the phone, so the two
 * clients cannot disagree about what a failed sign-in says.
 *
 * The functions are pure and take raw strings, which is what makes them
 * unit-testable without a network or a Supabase client.
 */

import type { MessageKey } from '@/lib/i18n/messages';

export type AuthContext = 'signIn' | 'signUp' | 'reset' | 'generic';

/** Trim and lower-case an email for comparison and submission. */
export function normalizeEmail(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase();
}

// Intentionally permissive: the server is the real validator. This only stops
// obviously malformed input from reaching the network.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string | null | undefined): boolean {
  return EMAIL_RE.test(normalizeEmail(email));
}

export function isEmailRateLimitError(message: string): boolean {
  return /rate limit|too many|email.*limit|over_email_send_rate/i.test(message);
}

export function isProviderDisabledError(message: string): boolean {
  return /disabled|not enabled|not allowed for this instance|provider is not/i.test(message);
}

export function isInvalidEmailError(message: string): boolean {
  return /invalid format|invalid email|not a valid email|email address.*invalid/i.test(message);
}

export function isWeakPasswordError(message: string): boolean {
  return /password.*(short|length|characters)|weak password/i.test(message);
}

function looksLikeNetworkError(message: string): boolean {
  return /network request failed|fetch failed|failed to fetch|networkerror|timeout|timed out/i.test(
    message,
  );
}

/**
 * Map a raw auth failure (an Error, a Supabase `{ message }`, or a plain string)
 * to the catalogue key the UI should render.
 */
export function mapAuthError(error: unknown, context: AuthContext = 'generic'): MessageKey {
  const message =
    typeof error === 'string'
      ? error
      : ((error as { message?: string } | null | undefined)?.message ?? '');

  if (!message) return context === 'signUp' ? 'auth.signUpFailed' : 'auth.invalidCredentials';

  if (looksLikeNetworkError(message)) return 'auth.networkError';
  if (isEmailRateLimitError(message)) return 'auth.emailRateLimited';
  if (isProviderDisabledError(message)) return 'auth.providerDisabled';
  if (isInvalidEmailError(message)) return 'auth.invalidEmail';
  if (isWeakPasswordError(message)) return 'auth.passwordTooShort';

  if (context === 'signUp') return 'auth.signUpFailed';
  if (context === 'reset') return 'auth.networkError';
  return 'auth.invalidCredentials';
}

/**
 * Validation shared by the sign-up form: pure so it can be tested directly.
 * Returns the first problem as a catalogue key, or null when the input is OK.
 */
export function validateCredentials(input: {
  email: string;
  password: string;
  confirmPassword?: string;
}): MessageKey | null {
  if (!isValidEmail(input.email)) return 'auth.invalidEmail';
  if (!input.password || input.password.length < 6) return 'auth.passwordTooShort';
  if (
    input.confirmPassword !== undefined &&
    input.password !== input.confirmPassword
  ) {
    return 'auth.passwordsDoNotMatch';
  }
  return null;
}