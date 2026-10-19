/**
 * Static app configuration read from the Expo manifest.
 *
 * Used by Settings → About and the dashboard footer. The Supabase project ref
 * and API origin are display-only and contain nothing secret (see env.ts).
 */

import Constants from 'expo-constants';

import { API_ORIGIN, IS_API_ORIGIN_CONFIGURED } from '@/lib/supabase/env';
import { supabaseProjectRef } from '@/lib/supabase/client';

export const APP_NAME: string = Constants.expoConfig?.name ?? 'R1 University';
export const APP_VERSION: string = Constants.expoConfig?.version ?? '1.0.0';
export const APP_SCHEME: string =
  (Constants.expoConfig?.scheme as string | undefined) ?? 'r1university';

export const SUPABASE_PROJECT_REF: string = supabaseProjectRef();

/** Human-readable API origin, or null when not configured. */
export function apiOriginDisplay(): string | null {
  return IS_API_ORIGIN_CONFIGURED ? API_ORIGIN : null;
}

/** Short "online"/"offline" style label helper for settings rows. */
export function describeApiOrigin(): string {
  return apiOriginDisplay() ?? '';
}