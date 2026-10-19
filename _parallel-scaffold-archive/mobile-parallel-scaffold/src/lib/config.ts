/**
 * Runtime configuration for the R1 University mobile client.
 *
 * Everything here is a PUBLIC value (API base URL + the Supabase publishable
 * "anon" key, which is already shipped to browsers by the web app). No
 * service-role key and no AI provider credential ever enters this app — all
 * model calls are proxied by the existing Next.js API routes.
 */

export interface MobileConfig {
  /** Origin of the R1 School web API, e.g. https://r1.example.com */
  apiBaseUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

/**
 * Read config from Expo public env vars, falling back to `extra` in app.json.
 * Returns nulls for missing values; callers surface a clear configuration
 * error rather than silently calling the wrong host.
 */
export function readConfig(env: Partial<Record<string, string | undefined>> = process.env): MobileConfig {
  return {
    apiBaseUrl: trimTrailingSlash(
      env.EXPO_PUBLIC_API_BASE_URL ?? env.EXPO_PUBLIC_R1_API_URL ?? ''
    ),
    supabaseUrl: trimTrailingSlash(env.EXPO_PUBLIC_SUPABASE_URL ?? ''),
    supabaseAnonKey: env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
  };
}

export function validateConfig(config: MobileConfig): string[] {
  const problems: string[] = [];
  if (!config.apiBaseUrl) problems.push('EXPO_PUBLIC_API_BASE_URL is not set.');
  if (!config.supabaseUrl) problems.push('EXPO_PUBLIC_SUPABASE_URL is not set.');
  if (!config.supabaseAnonKey) problems.push('EXPO_PUBLIC_SUPABASE_ANON_KEY is not set.');
  return problems;
}