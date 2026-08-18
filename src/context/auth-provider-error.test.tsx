// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { isProviderDisabledError } from '@/context/AuthContext';

vi.mock('@/lib/supabase/client', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/supabase/social', () => ({ syncProfileToDb: vi.fn(), getMyRoles: vi.fn() }));
vi.mock('@/lib/user-registry', () => ({ getAllRegisteredAccounts: vi.fn(), registerAccount: vi.fn() }));

describe('isProviderDisabledError', () => {
  it('matches GoTrue disabled-feature messages', () => {
    for (const msg of [
      'Signups not allowed for this instance',
      'Email signups are disabled',
      'Phone signups are disabled',
      'Unsupported provider: provider is not enabled',
      'OAuth provider is disabled for signup',
      'Email logins are disabled',
    ]) {
      expect(isProviderDisabledError(msg)).toBe(true);
    }
  });

  it('does not match ordinary auth errors', () => {
    for (const msg of [
      'Invalid login credentials',
      'User already registered',
      'Email rate limit reached',
      'Password should be at least 6 characters',
      'A user with this email address has already been registered',
    ]) {
      expect(isProviderDisabledError(msg)).toBe(false);
    }
  });
});