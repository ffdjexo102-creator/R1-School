import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Mandatory R1 Welcome Experience gate — shared pure logic.
 *
 * The authoritative state is the authenticated user's persistent database
 * record (profiles.r1_onboarded, the "welcome_completed" flag). There is no
 * client-side, cookie, localStorage or URL-derived state involved: a user who
 * has not completed the Welcome cannot reach the normal R1 University experience,
 * no matter how they navigate.
 *
 * Graceful degradation: if the R1 schema has not been provisioned yet (the
 * migrations are pending), the gate is inert (null) and the app works as-is —
 * the same behaviour as the rest of the R1 feature set.
 *
 * This module is deliberately free of server-only imports so it can be used
 * by client components (WelcomeGate), the middleware and API routes alike.
 * Server-only helpers (API guard) live in ./guard-server.
 */

/** Message returned by protected APIs when onboarding is required. */
export const WELCOME_REQUIRED_MESSAGE =
  'You need to complete your R1 Welcome Experience before you can use R1 University.';

/**
 * The "Connect your AI" Gemini API-key onboarding path. Deliberately NOT part
 * of WELCOME_GATED_PREFIXES — it is reached before the Welcome Experience.
 */
export const CONNECT_AI_PATH = '/connect-ai';

/** Is this exactly the Gemini AI connection onboarding path? */
export function isConnectAiPath(pathname: string): boolean {
  return pathname === CONNECT_AI_PATH;
}

/**
 * Normal application route prefixes that require a completed Welcome.
 * /welcome, /auth, /, /forbidden and /portfolio are intentionally NOT gated.
 */
export const WELCOME_GATED_PREFIXES = [
  '/dashboard',
  '/lessons',
  '/courses',
  '/quizzes',
  '/chat',
  '/ai-tutor',
  '/community',
  '/profile',
  '/settings',
  '/gamification',
  '/lab',
  '/teacher',
  '/admin',
  '/assessments',
] as const;

/** Is this path part of the normal application (i.e. subject to the gate)? */
export function isWelcomeGatedPath(pathname: string): boolean {
  if (pathname === '/') return false;
  return WELCOME_GATED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
}

/**
 * Is this the Welcome Experience page itself? Completed users are redirected
 * away from it (the reverse gate), so the Welcome Experience can never be
 * re-entered once `r1_onboarded` is true — no matter how it is reached.
 */
export function isWelcomeExperiencePath(pathname: string): boolean {
  return pathname === '/welcome' || pathname.startsWith('/welcome/');
}

/**
 * Reverse-gate decision: should an authenticated user on the Welcome page be
 * sent away to the application? True only when they have already completed
 * the Welcome Experience (onboarded === true). Unknown state (null) never
 * redirects, so an unprovisioned R1 schema degrades gracefully.
 */
export function shouldRedirectCompletedAwayFromWelcome(
  pathname: string,
  onboarded: boolean | null
): boolean {
  return isWelcomeExperiencePath(pathname) && onboarded === true;
}

/**
 * Welcome requires a validated Gemini API key before the assessment can be
 * generated. When the user lands on /welcome without a key, they are sent
 * to /connect-ai first (the middleware enforces this server-side; the welcome
 * page re-checks client-side for soft navigations).
 */
export function shouldRedirectToConnectAi(
  pathname: string,
  aiConnected: boolean | null
): boolean {
  return isWelcomeExperiencePath(pathname) && aiConnected === false;
}

export type WelcomeGateDecision = 'loading' | 'login' | 'allowed' | 'blocked';

/**
 * Pure client-side decision for the WelcomeGate component:
 *  - unauthenticated → login (redirect to /auth/login)
 *  - R1 not configured → allowed (nothing to onboard — render the app)
 *  - authenticated + not completed → blocked (polished onboarding UI)
 *  - authenticated + completed → allowed
 */
export function evaluateWelcomeGate(
  authenticated: boolean,
  configured: boolean,
  onboarded: boolean
): WelcomeGateDecision {
  if (!authenticated) return 'login';
  if (!configured) return 'allowed';
  return onboarded ? 'allowed' : 'blocked';
}

/**
 * Resolve the authenticated user's persistent completion state.
 *
 * Returns:
 *  - true  → Welcome completed (normal access)
 *  - false → Welcome NOT completed (the gate applies)
 *  - null  → unknown (R1 schema not provisioned or no profile row) — treated
 *            as "gate not applicable" so the app degrades gracefully.
 *
 * `supabase` must be a cookie-authenticated client (the middleware passes its
 * own client; API routes pass a server client). This function is pure of
 * server-only imports so it can run in the Edge middleware.
 */
export async function resolveWelcomeCompleted(
  userId: string,
  supabase: SupabaseClient
): Promise<boolean | null> {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('r1_onboarded')
      .eq('id', userId)
      .maybeSingle();
    if (error) return null;
    if (!data) return null;
    return data.r1_onboarded === true;
  } catch {
    return null;
  }
}

/**
 * Resolve the authenticated user's Gemini AI connection state (server-side,
 * via the SECURITY DEFINER has_my_gemini_key RPC — never a client-supplied flag).
 * Falls back to legacy has_my_ai_key for rolling deploys.
 */
export async function resolveAiConnected(
  userId: string,
  supabase: SupabaseClient
): Promise<boolean | null> {
  void userId;
  try {
    const { data, error } = await supabase.rpc('has_my_gemini_key' as any);
    if (!error && data === true) return true;
    const legacy = await supabase.rpc('has_my_ai_key' as any);
    if (!legacy.error && legacy.data === true) return true;

    const cfg = await supabase.rpc('get_my_ai_config' as any);
    if (!cfg.error && cfg.data && typeof cfg.data === 'object') {
      const conns = Array.isArray((cfg.data as any).connections)
        ? ((cfg.data as any).connections as Array<{
            enabled?: boolean;
            has_key?: boolean;
            auth_scheme?: string;
          }>)
        : [];
      if (
        conns.some(
          (c) => c?.enabled !== false && (c?.has_key === true || c?.auth_scheme === 'none'),
        )
      ) {
        return true;
      }
      return false;
    }

    if (!error) return false;
    if (!legacy.error) return false;
    return null;
  } catch {
    return null;
  }
}
