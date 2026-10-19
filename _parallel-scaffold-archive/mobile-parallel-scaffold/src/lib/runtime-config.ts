import Constants from 'expo-constants';

import { readConfig, validateConfig, type MobileConfig } from './config';

/**
 * Resolve configuration once at module load.
 *
 * `EXPO_PUBLIC_*` variables are inlined by Metro at build time; `app.json`
 * `extra` is the fallback so a build can be pointed at a different API host
 * without touching source.
 */
const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, unknown>;

function fromExtra(key: string): string | undefined {
  const value = extra[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export const runtimeConfig: MobileConfig = readConfig({
  EXPO_PUBLIC_API_BASE_URL:
    process.env.EXPO_PUBLIC_API_BASE_URL ?? fromExtra('apiBaseUrl'),
  EXPO_PUBLIC_SUPABASE_URL:
    process.env.EXPO_PUBLIC_SUPABASE_URL ?? fromExtra('supabaseUrl'),
  EXPO_PUBLIC_SUPABASE_ANON_KEY:
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? fromExtra('supabaseAnonKey'),
});

export const runtimeConfigProblems: string[] = validateConfig(runtimeConfig);