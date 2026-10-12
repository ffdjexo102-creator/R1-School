/**
 * Shared client for GET /api/r1/me (the learner's R1 snapshot).
 *
 * Several components fetch this endpoint independently on the same page
 * (WelcomeGate on every navigation, dashboard, lessons, AI tutor, placement
 * card). Without coordination, one page load fans out into N identical
 * requests — and when the endpoint is degraded (e.g. transient 503 while
 * Supabase Auth is unreachable), the console fills with repeated failures.
 *
 * This helper collapses concurrent callers onto a single in-flight request
 * and reuses fresh successful snapshots for a short TTL. Auth and error
 * states are NEVER cached: 401/503/500 and network failures always go back
 * to the network on the next call, so login/logout, onboarding completion
 * and outage recovery are observed immediately.
 *
 * Every caller receives its own Response clone (bodies are single-use), so
 * existing `res.ok` / `res.status` / `res.json()` handling keeps working
 * unchanged.
 */

const R1_ME_TTL_MS = 30_000;

let inflight: Promise<Response> | null = null;
let stored: { response: Response; at: number } | null = null;

export function fetchR1Me(): Promise<Response> {
  const now = Date.now();
  if (stored && now - stored.at < R1_ME_TTL_MS) {
    return Promise.resolve(stored.response.clone());
  }
  if (!inflight) {
    inflight = fetch('/api/r1/me', { cache: 'no-store' }).then((res) => {
      if (res.ok) {
        try {
          stored = { response: res.clone(), at: Date.now() };
        } catch {
          stored = null;
        }
      }
      return res;
    });
    // Clear the in-flight slot once settled so failures are retried live on
    // the next call instead of replaying a rejected promise.
    inflight.then(
      () => {
        inflight = null;
      },
      () => {
        inflight = null;
      },
    );
  }
  // Hand every waiter its own clone: the shared original is never consumed
  // directly, so concurrent .json() calls cannot steal each other's body.
  return inflight.then((res) => {
    try {
      return res.clone();
    } catch {
      return res;
    }
  });
}
