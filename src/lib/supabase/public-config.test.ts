import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SUPABASE_PUBLISHABLE_KEY,
  DEFAULT_SUPABASE_URL,
  getSupabaseAnonKey,
  getSupabaseProjectRef,
  getSupabasePublicConfig,
  getSupabaseUrl,
} from './public-config';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('supabase public-config', () => {
  it('falls back to the default project without env vars', () => {
    expect(getSupabaseUrl()).toBe(DEFAULT_SUPABASE_URL);
    expect(getSupabaseAnonKey()).toBe(DEFAULT_SUPABASE_PUBLISHABLE_KEY);
  });

  it('never returns an empty anon key (the empty-header bug)', () => {
    expect(getSupabaseAnonKey()).not.toBe('');
    expect(getSupabasePublicConfig().anonKey.length).toBeGreaterThan(0);
  });

  it('prefers environment values when present', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'sb_publishable_test_key');

    expect(getSupabaseUrl()).toBe('https://example.supabase.co');
    expect(getSupabaseAnonKey()).toBe('sb_publishable_test_key');
  });

  it('derives the project ref from the resolved URL', () => {
    expect(getSupabaseProjectRef()).toBe('pdioqpxvgiotuhkvbchj');

    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'not a url');
    expect(getSupabaseProjectRef()).toBeNull();
  });
});
