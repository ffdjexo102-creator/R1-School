/**
 * Single-flight session refresh & expiry awareness for Supabase Auth on mobile.
 *
 * Prevents concurrent 401s / foreground resumes from calling `refreshSession()`
 * simultaneously (which races Supabase refresh-token rotation) and discards
 * any in-flight refresh that started before a sign-out or account switch.
 */

export interface AuthSessionLike {
  access_token?: string;
  refresh_token?: string;
  token_type?: string;
  expires_in?: number;
  expires_at?: number;
  user?: { id?: string } | unknown;
}

export interface AuthClientLike {
  getSession: () => Promise<{ data: { session: AuthSessionLike | null }; error?: unknown }>;
  refreshSession: () => Promise<{ data: { session: AuthSessionLike | null }; error?: unknown }>;
}

export interface RefreshOutcome {
  session: AuthSessionLike | null;
  networkError: boolean;
}

export const DEFAULT_EXPIRY_SKEW_SECONDS = 60;

let inFlightRefresh: {
  epoch: number;
  userId: string | null;
  promise: Promise<RefreshOutcome>;
} | null = null;
let authEpoch = 0;

/**
 * Invalidate any in-flight refresh so a session belonging to an earlier
 * signed-in account can never be surfaced after sign-out or account switch.
 */
export function resetSessionRefreshState(): void {
  authEpoch += 1;
  inFlightRefresh = null;
}

function extractUserId(session: AuthSessionLike | null | undefined): string | null {
  const user = session?.user as { id?: unknown } | undefined;
  return typeof user?.id === 'string' && user.id ? user.id : null;
}

export function isRetryableAuthNetworkError(err: unknown): boolean {
  const e = err as { name?: string; status?: number; message?: string } | null | undefined;
  if (!e) return false;
  if (e.name === 'AuthRetryableFetchError' || e.status === 0) return true;
  const msg = typeof e.message === 'string' ? e.message : '';
  return /network request failed|fetch failed|timed out|timeout|econnrefused|enotfound/i.test(
    msg,
  );
}

/**
 * True when a session carries a numeric `expires_at` that has passed or will
 * expire within `skewSeconds`. Sessions without `expires_at` (e.g. unit stubs)
 * are treated as non-expiring here and still refresh reactively on HTTP 401.
 */
export function isSessionExpiringSoon(
  session: AuthSessionLike | null | undefined,
  skewSeconds: number = DEFAULT_EXPIRY_SKEW_SECONDS,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
  if (!session?.access_token) return false;
  if (typeof session.expires_at !== 'number' || !Number.isFinite(session.expires_at)) {
    return false;
  }
  return session.expires_at <= nowSeconds + skewSeconds;
}

export function isSessionExpired(
  session: AuthSessionLike | null | undefined,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
  if (!session?.access_token) return true;
  if (typeof session.expires_at !== 'number' || !Number.isFinite(session.expires_at)) {
    return false;
  }
  return session.expires_at <= nowSeconds;
}

/**
 * Deduplicated session refresh guarded by auth epoch and expected user id.
 */
export async function refreshSessionWithAuth(
  auth: AuthClientLike,
  expectedUserId?: string | null,
): Promise<RefreshOutcome> {
  const startEpoch = authEpoch;

  if (
    inFlightRefresh &&
    inFlightRefresh.epoch === startEpoch &&
    (expectedUserId == null ||
      inFlightRefresh.userId === null ||
      inFlightRefresh.userId === expectedUserId)
  ) {
    return inFlightRefresh.promise;
  }

  const promise = (async (): Promise<RefreshOutcome> => {
    try {
      const { data, error } = await auth.refreshSession();
      if (authEpoch !== startEpoch) {
        return { session: null, networkError: false };
      }
      if (error) {
        return { session: null, networkError: isRetryableAuthNetworkError(error) };
      }
      const nextSession = data?.session ?? null;
      if (!nextSession?.access_token) {
        return { session: null, networkError: false };
      }
      const nextUid = extractUserId(nextSession);
      if (expectedUserId && nextUid && nextUid !== expectedUserId) {
        return { session: null, networkError: false };
      }
      return { session: nextSession, networkError: false };
    } catch (err) {
      if (authEpoch !== startEpoch) {
        return { session: null, networkError: false };
      }
      return { session: null, networkError: isRetryableAuthNetworkError(err) };
    }
  })();

  inFlightRefresh = {
    epoch: startEpoch,
    userId: expectedUserId ?? null,
    promise,
  };

  try {
    return await promise;
  } finally {
    if (inFlightRefresh?.promise === promise) {
      inFlightRefresh = null;
    }
  }
}

/**
 * Return a verified non-expired session, proactively refreshing if the stored
 * access token is already expired or within `skewSeconds` of expiry.
 */
export async function getValidSessionWithAuth(
  auth: AuthClientLike,
  options?: { forceRefresh?: boolean; skewSeconds?: number },
): Promise<RefreshOutcome> {
  const { forceRefresh = false, skewSeconds = DEFAULT_EXPIRY_SKEW_SECONDS } = options ?? {};
  const startEpoch = authEpoch;

  let current: AuthSessionLike | null = null;
  try {
    const { data, error } = await auth.getSession();
    if (authEpoch !== startEpoch) {
      return { session: null, networkError: false };
    }
    if (error && isRetryableAuthNetworkError(error)) {
      return { session: null, networkError: true };
    }
    current = data?.session ?? null;
  } catch (err) {
    return { session: null, networkError: isRetryableAuthNetworkError(err) };
  }

  if (!current?.access_token) {
    return { session: null, networkError: false };
  }

  const currentUid = extractUserId(current);
  if (!forceRefresh && !isSessionExpiringSoon(current, skewSeconds)) {
    return { session: current, networkError: false };
  }

  const refreshed = await refreshSessionWithAuth(auth, currentUid);
  if (authEpoch !== startEpoch) {
    return { session: null, networkError: false };
  }
  if (refreshed.session?.access_token) {
    return refreshed;
  }

  // If proactive refresh failed transiently over the network while the token is
  // still valid right now, allow this turn to proceed with the unexpired token.
  if (!forceRefresh && !isSessionExpired(current)) {
    return { session: current, networkError: false };
  }

  return { session: null, networkError: refreshed.networkError };
}
