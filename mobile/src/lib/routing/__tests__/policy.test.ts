/**
 * Route policy.
 *
 * This decides which screen a user may see. It is not a security boundary (the
 * server re-checks everything), but a bug here still means the wrong screen — so
 * the rules, the fail-closed default and the post-sign-in destination are all
 * pinned down.
 */

import { describe, expect, it } from '@jest/globals';

import {
  AUTH_ROUTES,
  HOME_ROUTE,
  SIGN_IN_ROUTE,
  canAccessRoute,
  isAuthRoute,
  isProtectedRoute,
  resolvePostAuthDestination,
  ruleFor,
  signInRedirectFor,
} from '../policy';

const STUDENT = ['student'];
const ADMIN = ['admin'];
const SUPER_ADMIN = ['super_admin'];

describe('ruleFor', () => {
  it('treats the auth screens as public', () => {
    for (const route of AUTH_ROUTES) {
      expect(ruleFor(route).requiresAuth).toBe(false);
    }
  });

  it('protects the app shell', () => {
    for (const route of ['/dashboard', '/lessons', '/plans', '/settings', '/profile']) {
      expect(ruleFor(route).requiresAuth).toBe(true);
    }
  });

  it('fails closed for unknown paths under the app shell', () => {
    expect(ruleFor('/some/future/screen').requiresAuth).toBe(true);
  });

  it('ignores a query string when matching', () => {
    expect(ruleFor('/sign-in?next=%2Fplans').requiresAuth).toBe(false);
    expect(ruleFor('/dashboard?tab=1').requiresAuth).toBe(true);
  });

  it('matches nested paths to their section rule', () => {
    expect(isProtectedRoute('/lab/circuits')).toBe(true);
    expect(isProtectedRoute('/settings/appearance')).toBe(true);
  });
});

describe('isAuthRoute', () => {
  it('recognises only the public auth screens, ignoring query strings', () => {
    expect(isAuthRoute('/sign-in')).toBe(true);
    expect(isAuthRoute('/sign-up')).toBe(true);
    expect(isAuthRoute('/reset-password')).toBe(true);
    expect(isAuthRoute('/sign-in?next=/plans')).toBe(true);
    expect(isAuthRoute('/dashboard')).toBe(false);
    // A recovery destination that still needs a session is NOT an auth route.
    expect(isAuthRoute('/update-password')).toBe(false);
  });
});

describe('canAccessRoute', () => {
  it('lets anyone open public routes', () => {
    expect(canAccessRoute('/sign-in', null)).toBe(true);
    expect(canAccessRoute('/reset-password', null)).toBe(true);
  });

  it('denies every protected route to a signed-out caller', () => {
    expect(canAccessRoute('/dashboard', null)).toBe(false);
    expect(canAccessRoute('/plans', null)).toBe(false);
  });

  it('lets any authenticated user into the ordinary app shell', () => {
    expect(canAccessRoute('/dashboard', STUDENT)).toBe(true);
    expect(canAccessRoute('/plans', STUDENT)).toBe(true);
  });

  it('gates role-prefixed areas', () => {
    expect(canAccessRoute('/admin', STUDENT)).toBe(false);
    expect(canAccessRoute('/admin', ADMIN)).toBe(true);
    expect(canAccessRoute('/admin', SUPER_ADMIN)).toBe(true);
    expect(canAccessRoute('/teacher', STUDENT)).toBe(false);
    expect(canAccessRoute('/teacher', ADMIN)).toBe(true);
    expect(canAccessRoute('/staff', STUDENT)).toBe(false);
    expect(canAccessRoute('/staff', ['teacher'])).toBe(true);
    expect(canAccessRoute('/staff', ADMIN)).toBe(true);
  });

  it('accepts a user holding the role among others', () => {
    expect(canAccessRoute('/teacher', ['student', 'teacher'])).toBe(true);
  });
});

describe('signInRedirectFor', () => {
  it('preserves the intended destination', () => {
    expect(signInRedirectFor('/plans')).toBe(`${SIGN_IN_ROUTE}?next=%2Fplans`);
  });

  it('encodes a path with its own query string', () => {
    expect(signInRedirectFor('/lab?tool=circuit')).toBe(`${SIGN_IN_ROUTE}?next=%2Flab%3Ftool%3Dcircuit`);
  });
});

describe('resolvePostAuthDestination', () => {
  it('lands on home when there is no next', () => {
    expect(resolvePostAuthDestination(null, STUDENT)).toBe(HOME_ROUTE);
    expect(resolvePostAuthDestination(undefined, STUDENT)).toBe(HOME_ROUTE);
    expect(resolvePostAuthDestination('', STUDENT)).toBe(HOME_ROUTE);
  });

  it('honours a next the user may open', () => {
    expect(resolvePostAuthDestination('/plans', STUDENT)).toBe('/plans');
    expect(resolvePostAuthDestination('/lab/circuits', STUDENT)).toBe('/lab/circuits');
  });

  it('discards a next that requires a role the user lacks', () => {
    expect(resolvePostAuthDestination('/admin', STUDENT)).toBe(HOME_ROUTE);
  });

  it('discards a next that points back at a public auth screen', () => {
    expect(resolvePostAuthDestination('/sign-in', STUDENT)).toBe(HOME_ROUTE);
    expect(resolvePostAuthDestination('/reset-password', STUDENT)).toBe(HOME_ROUTE);
  });

  it('rejects absolute and protocol-relative URLs (no open redirect)', () => {
    expect(resolvePostAuthDestination('https://evil.example', STUDENT)).toBe(HOME_ROUTE);
    expect(resolvePostAuthDestination('//evil.example', STUDENT)).toBe(HOME_ROUTE);
    expect(resolvePostAuthDestination('evil.example', STUDENT)).toBe(HOME_ROUTE);
  });

  it('falls back to home for a signed-out caller', () => {
    expect(resolvePostAuthDestination('/plans', null)).toBe(HOME_ROUTE);
  });
});