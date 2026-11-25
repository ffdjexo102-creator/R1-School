/**
 * OAuth & auth deep-link helpers.
 *
 * Keeps native Google OAuth deterministic (`r1university://auth-callback`) so
 * Android Chrome Custom Tabs always returns to the app rather than falling back
 * to the web deployment URL, and keeps query/fragment token & error parsing
 * pure and unit-testable.
 */

import { Platform } from 'react-native';
import * as Linking from 'expo-linking';

/** Path component used for OAuth / password-recovery redirects. */
export const AUTH_REDIRECT_PATH = 'auth-callback';

/** Fixed native custom-scheme callback registered in AndroidManifest & app.json. */
export const NATIVE_AUTH_REDIRECT_URL = `r1university://${AUTH_REDIRECT_PATH}`;

let oAuthInFlight = false;

export function isOAuthInFlight(): boolean {
  return oAuthInFlight;
}

export function setOAuthInFlight(active: boolean): void {
  oAuthInFlight = active;
}

export function authRedirectUrl(flow: 'oauth' | 'recovery' = 'oauth'): string {
  if (Platform.OS !== 'web') {
    return flow === 'recovery' ? `${NATIVE_AUTH_REDIRECT_URL}?flow=recovery` : NATIVE_AUTH_REDIRECT_URL;
  }
  return Linking.createURL(
    AUTH_REDIRECT_PATH,
    flow === 'recovery' ? { queryParams: { flow: 'recovery' } } : undefined,
  );
}

function fragmentParams(parsed: URL): URLSearchParams {
  return new URLSearchParams(parsed.hash.replace(/^#/, ''));
}

/** Pull the PKCE `code` out of a redirect query string or hash fragment, or null. */
export function parseAuthCode(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const code = parsed.searchParams.get('code');
    if (code) return code;
    return fragmentParams(parsed).get('code') || null;
  } catch {
    return null;
  }
}

export interface AuthTokenPair {
  accessToken: string;
  refreshToken: string;
}

/** Pull implicit access/refresh tokens out of a hash fragment or query string, or null. */
export function parseAuthTokens(url: string | null | undefined): AuthTokenPair | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const hash = fragmentParams(parsed);
    const accessToken = hash.get('access_token') || parsed.searchParams.get('access_token');
    const refreshToken = hash.get('refresh_token') || parsed.searchParams.get('refresh_token');
    if (!accessToken || !refreshToken) return null;
    return { accessToken, refreshToken };
  } catch {
    return null;
  }
}

/** Extract an OAuth error message from query or hash parameters, or null. */
export function parseAuthError(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const hash = fragmentParams(parsed);
    const desc =
      parsed.searchParams.get('error_description') ||
      hash.get('error_description') ||
      parsed.searchParams.get('error') ||
      hash.get('error');
    return desc ? desc.trim() : null;
  } catch {
    return null;
  }
}

/** True only when the callback link explicitly identifies a password recovery flow. */
export function isRecoveryAuthUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    const hash = fragmentParams(parsed);
    return (
      parsed.searchParams.get('flow') === 'recovery' ||
      parsed.searchParams.get('type') === 'recovery' ||
      hash.get('flow') === 'recovery' ||
      hash.get('type') === 'recovery'
    );
  } catch {
    return false;
  }
}
