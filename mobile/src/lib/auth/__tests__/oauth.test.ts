import { describe, expect, it, jest } from '@jest/globals';
import { Platform } from 'react-native';

import {
  NATIVE_AUTH_REDIRECT_URL,
  authRedirectUrl,
  isOAuthInFlight,
  isRecoveryAuthUrl,
  parseAuthCode,
  parseAuthError,
  parseAuthTokens,
  setOAuthInFlight,
} from '../oauth';

jest.mock('expo-linking', () => ({
  createURL: jest.fn((path: string, opts?: { queryParams?: Record<string, string> }) => {
    const qs = opts?.queryParams ? `?${new URLSearchParams(opts.queryParams).toString()}` : '';
    return `https://app.example/${path}${qs}`;
  }),
}));

describe('authRedirectUrl', () => {
  it('returns the deterministic two-slash native custom scheme on Android/iOS', () => {
    const originalOs = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    try {
      expect(authRedirectUrl('oauth')).toBe(NATIVE_AUTH_REDIRECT_URL);
      expect(authRedirectUrl('oauth')).toBe('r1university://auth-callback');
      expect(authRedirectUrl('recovery')).toBe('r1university://auth-callback?flow=recovery');
    } finally {
      Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
    }
  });

  it('delegates to Linking.createURL on web', () => {
    const originalOs = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    try {
      expect(authRedirectUrl('oauth')).toBe('https://app.example/auth-callback');
      expect(authRedirectUrl('recovery')).toBe('https://app.example/auth-callback?flow=recovery');
    } finally {
      Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
    }
  });
});

describe('OAuth URL parsers', () => {
  it('extracts PKCE code from query string or hash fragment', () => {
    expect(parseAuthCode('r1university://auth-callback?code=pkce-123')).toBe('pkce-123');
    expect(parseAuthCode('r1university://auth-callback#code=frag-456')).toBe('frag-456');
    expect(parseAuthCode('r1university://auth-callback')).toBeNull();
    expect(parseAuthCode(null)).toBeNull();
  });

  it('extracts implicit access and refresh tokens cleanly', () => {
    expect(
      parseAuthTokens(
        'r1university://auth-callback#access_token=at-1&refresh_token=rt-2&token_type=bearer',
      ),
    ).toEqual({ accessToken: 'at-1', refreshToken: 'rt-2' });
    expect(
      parseAuthTokens('r1university://auth-callback?access_token=at-q&refresh_token=rt-q'),
    ).toEqual({ accessToken: 'at-q', refreshToken: 'rt-q' });
    expect(parseAuthTokens('r1university://auth-callback#access_token=only-one')).toBeNull();
  });

  it('extracts OAuth errors preferring error_description', () => {
    expect(
      parseAuthError('r1university://auth-callback?error=access_denied&error_description=User+denied'),
    ).toBe('User denied');
    expect(parseAuthError('r1university://auth-callback#error=server_error')).toBe('server_error');
    expect(parseAuthError('r1university://auth-callback?code=ok')).toBeNull();
  });

  it('distinguishes password recovery links from normal OAuth links', () => {
    expect(isRecoveryAuthUrl('r1university://auth-callback?flow=recovery&code=123')).toBe(true);
    expect(isRecoveryAuthUrl('r1university://auth-callback#type=recovery&access_token=a')).toBe(true);
    expect(isRecoveryAuthUrl('r1university://auth-callback?code=123')).toBe(false);
    expect(isRecoveryAuthUrl('not a url')).toBe(false);
  });

  it('tracks in-flight OAuth state to prevent deep-link double exchange races', () => {
    expect(isOAuthInFlight()).toBe(false);
    setOAuthInFlight(true);
    expect(isOAuthInFlight()).toBe(true);
    setOAuthInFlight(false);
    expect(isOAuthInFlight()).toBe(false);
  });
});
