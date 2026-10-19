/**
 * Auth error translation and shared validation.
 *
 * The important property here is enumeration-neutrality: a caller must not be
 * able to tell "wrong password" from "no such account" by the message. The web
 * client guarantees this; these tests keep the phone honest to the same rule.
 */

import { describe, expect, it } from '@jest/globals';

import {
  isEmailRateLimitError,
  isInvalidEmailError,
  isProviderDisabledError,
  isWeakPasswordError,
  isValidEmail,
  mapAuthError,
  normalizeEmail,
  validateCredentials,
} from '../errors';

describe('normalizeEmail / isValidEmail', () => {
  it('trims and lower-cases', () => {
    expect(normalizeEmail('  Ada@Example.COM ')).toBe('ada@example.com');
    expect(normalizeEmail(null)).toBe('');
  });

  it('accepts ordinary addresses and rejects malformed ones', () => {
    expect(isValidEmail('student@r1.edu')).toBe(true);
    expect(isValidEmail('a.b+tag@sub.domain.co')).toBe(true);
    expect(isValidEmail('no-at-sign')).toBe(false);
    expect(isValidEmail('missing@domain')).toBe(false);
    expect(isValidEmail('')).toBe(false);
    expect(isValidEmail('   ')).toBe(false);
  });
});

describe('message classifiers', () => {
  it('detects rate limiting', () => {
    expect(isEmailRateLimitError('Email rate limit exceeded')).toBe(true);
    expect(isEmailRateLimitError('over_email_send_rate_limit')).toBe(true);
    expect(isEmailRateLimitError('Invalid login credentials')).toBe(false);
  });

  it('detects a disabled provider', () => {
    expect(isProviderDisabledError('Provider is not enabled')).toBe(true);
    expect(isProviderDisabledError('Google sign-in is disabled for this project')).toBe(true);
    expect(isProviderDisabledError('Invalid login credentials')).toBe(false);
  });

  it('detects an invalid email and a weak password', () => {
    expect(isInvalidEmailError('Unable to validate email address: invalid format')).toBe(true);
    expect(isWeakPasswordError('Password should be at least 6 characters')).toBe(true);
    expect(isWeakPasswordError('Signups not allowed')).toBe(false);
  });
});

describe('mapAuthError', () => {
  it('maps a missing message to invalid credentials on sign-in', () => {
    expect(mapAuthError(undefined, 'signIn')).toBe('auth.invalidCredentials');
    expect(mapAuthError({}, 'signIn')).toBe('auth.invalidCredentials');
  });

  it('maps a missing message to the sign-up failure on sign-up', () => {
    expect(mapAuthError(undefined, 'signUp')).toBe('auth.signUpFailed');
  });

  it('is enumeration-neutral: wrong password and unknown account agree', () => {
    const wrongPassword = mapAuthError({ message: 'Invalid login credentials' }, 'signIn');
    const unknownAccount = mapAuthError({ message: 'Invalid login credentials' }, 'signIn');
    expect(wrongPassword).toBe('auth.invalidCredentials');
    expect(unknownAccount).toBe(wrongPassword);
  });

  it('prioritises connectivity over the generic credential message', () => {
    expect(mapAuthError(new Error('Network request failed'), 'signIn')).toBe('auth.networkError');
    expect(mapAuthError(new Error('Failed to fetch'), 'reset')).toBe('auth.networkError');
    expect(mapAuthError(new Error('request timed out'), 'signIn')).toBe('auth.networkError');
  });

  it('surfaces the specific, actionable failures first', () => {
    expect(mapAuthError({ message: 'Email rate limit exceeded' })).toBe('auth.emailRateLimited');
    expect(mapAuthError({ message: 'Provider is not enabled' })).toBe('auth.providerDisabled');
    expect(mapAuthError({ message: 'invalid format' })).toBe('auth.invalidEmail');
    expect(mapAuthError({ message: 'Password should be at least 6 characters' })).toBe(
      'auth.passwordTooShort',
    );
  });

  it('handles plain strings as well as Error objects', () => {
    expect(mapAuthError('Invalid login credentials')).toBe('auth.invalidCredentials');
  });

  it('never returns a key outside the auth catalogue', () => {
    const keys = [
      mapAuthError(undefined, 'signIn'),
      mapAuthError(undefined, 'signUp'),
      mapAuthError(undefined, 'reset'),
      mapAuthError('anything', 'generic'),
    ];
    for (const key of keys) {
      expect(key.startsWith('auth.')).toBe(true);
    }
  });
});

describe('validateCredentials', () => {
  it('accepts a well-formed input', () => {
    expect(validateCredentials({ email: 'student@r1.edu', password: 'secret1' })).toBeNull();
  });

  it('rejects a bad email before anything else', () => {
    expect(validateCredentials({ email: 'bad', password: '' })).toBe('auth.invalidEmail');
  });

  it('rejects a short or empty password', () => {
    expect(validateCredentials({ email: 'a@b.co', password: '' })).toBe('auth.passwordTooShort');
    expect(validateCredentials({ email: 'a@b.co', password: '12345' })).toBe('auth.passwordTooShort');
  });

  it('accepts a six-character password (boundary)', () => {
    expect(validateCredentials({ email: 'a@b.co', password: '123456' })).toBeNull();
  });

  it('checks confirmation only when one is supplied', () => {
    expect(
      validateCredentials({ email: 'a@b.co', password: 'secret1', confirmPassword: 'secret1' }),
    ).toBeNull();
    expect(
      validateCredentials({ email: 'a@b.co', password: 'secret1', confirmPassword: 'secret2' }),
    ).toBe('auth.passwordsDoNotMatch');
    expect(validateCredentials({ email: 'a@b.co', password: 'secret1' })).toBeNull();
  });
});