// ─── R1 Presentation Agent: request execution budget + lock ownership ───────
// Two guarantees for the agent route, factored out of route.ts (Next.js route
// modules may only export the HTTP handler):
//
// 1. End-to-end deadline. Individual model calls have their own timeouts, but
//    a request chains several (enhance → turn → up to 2 refinements, or plan →
//    up to 3 design attempts). Without an aggregate budget the chain can run
//    for several minutes — past LOCK_TTL_MS and toward the HTTP server's own
//    request timeout (the custom server.mjs runs on Node's default ~300s).
//    Budget default is 240s (env R1_AGENT_TIMEOUT_MS, clamped to 30s–280s),
//    so the worst case always resolves before the socket does.
// 2. Advisory lock ownership. The lock prevents concurrent conflicting
//    transactions; ownership tokens stop one request releasing another's.
//    Commit safety never depends on the lock (see StaleVersionError: the
//    persistence layer compare-and-swaps on the row version).

/** Default request-level execution budget (env R1_AGENT_TIMEOUT_MS overrides). */
export const AGENT_REQUEST_TIMEOUT_MS = (() => {
  const raw = Number(process.env.R1_AGENT_TIMEOUT_MS);
  if (Number.isFinite(raw)) return Math.max(30_000, Math.min(280_000, Math.floor(raw)));
  return 240_000;
})();

/** Minimum remaining budget to start another model call or refinement pass. */
export const MIN_LEG_MS = 10_000;

export interface AgentBudget {
  signal: AbortSignal;
  remainingMs(): number;
  /** Clamp a per-call timeout to the remaining budget (minus a safety margin). */
  timeoutMsFor(wantMs: number): number;
  /** False when no new model leg should start. */
  canStartLeg(): boolean;
  /** True once the deadline itself has passed (vs. an outer cancellation). */
  timedOut(): boolean;
  dispose(): void;
}

export function createAgentBudget(
  timeoutMs: number = AGENT_REQUEST_TIMEOUT_MS,
  outer?: AbortSignal,
): AgentBudget {
  const controller = new AbortController();
  const startedAt = Date.now();
  const effectiveMs = Math.max(1_000, timeoutMs);
  const timer = setTimeout(() => controller.abort(), effectiveMs);
  const onOuterAbort = () => controller.abort();
  // Client disconnect cancels the operation: in-flight model calls abort via
  // the shared signal, no new leg starts, and the lock is released by finally.
  if (outer?.aborted) controller.abort();
  else outer?.addEventListener('abort', onOuterAbort, { once: true });
  return {
    signal: controller.signal,
    remainingMs: () => Math.max(0, startedAt + effectiveMs - Date.now()),
    timeoutMsFor: (wantMs: number) =>
      Math.max(0, Math.min(wantMs, Math.max(0, startedAt + effectiveMs - Date.now() - 1_000))),
    canStartLeg: () => !controller.signal.aborted && startedAt + effectiveMs - Date.now() > MIN_LEG_MS,
    timedOut: () => Date.now() >= startedAt + effectiveMs,
    dispose: () => {
      clearTimeout(timer);
      outer?.removeEventListener('abort', onOuterAbort);
    },
  };
}

// ── Advisory lock ownership ─────────────────────────────────────────────────
// In-memory (single instance). Correctness of the commit never depends on it.

const LOCKS = new Map<string, { owner: string; acquiredAt: number }>();
export const LOCK_TTL_MS = 90_000;

/**
 * Acquire the advisory lock for a presentation. Returns an ownership token,
 * or null when another live holder owns it. An expired holder is replaced —
 * but the old token can never release (or commit through) the new hold.
 */
export function acquireLock(id: string): string | null {
  const now = Date.now();
  const held = LOCKS.get(id);
  if (held && now - held.acquiredAt < LOCK_TTL_MS) return null;
  const owner = `${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  LOCKS.set(id, { owner, acquiredAt: now });
  return owner;
}

/** Release only when the caller still owns the lock. */
export function releaseLock(id: string, owner: string): boolean {
  const held = LOCKS.get(id);
  if (!held || held.owner !== owner) return false;
  LOCKS.delete(id);
  return true;
}

/** Thrown when the version-fenced commit finds the row already moved. */
export class StaleVersionError extends Error {
  readonly expectedVersion: number;
  constructor(expectedVersion: number) {
    super(
      `Presentation changed while the AI was working (expected version ${expectedVersion}). Nothing was overwritten.`,
    );
    this.name = 'StaleVersionError';
    this.expectedVersion = expectedVersion;
  }
}
