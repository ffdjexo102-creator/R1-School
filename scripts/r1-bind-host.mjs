#!/usr/bin/env node
/**
 * R1 University HTTP bind resolution.
 *
 * Shared by `server.mjs` (the production entry point) so the rules below are
 * defined once and can be unit-tested directly.
 *
 * ── Why the bind host is NOT `process.env.HOSTNAME` ──────────────────────────
 * Render requires a web service to listen on host `0.0.0.0` so its load
 * balancer and health check can reach it. The ambient `HOSTNAME` variable
 * must never be used as the bind address: Linux containers (Docker, and
 * therefore Render) ALWAYS set `HOSTNAME` to the container hostname, which
 * resolves to the container's own non-loopback IP. A listener bound to that
 * single interface refuses connections arriving on 127.0.0.1, so the platform
 * proxy never gets a response and the deploy fails its health check.
 *
 * Measured behaviour (see src/lib/deploy/render-bind.test.ts):
 *   bind to the container hostname -> bound 172.19.64.1, loopback unreachable
 *   bind to 0.0.0.0                 -> bound 0.0.0.0,        loopback reachable
 *
 * `R1_BIND_HOST` is an explicit opt-in override for anyone who deliberately
 * wants a single interface (e.g. local isolation). It is intentionally NOT
 * read from `HOSTNAME`.
 */

/**
 * Resolve the interface the HTTP server should bind to. Defaults to all interfaces.
 *
 * @param {Record<string, string | undefined>} [env]
 * @returns {string}
 */
export function resolveBindHost(env = process.env) {
  const override = String(env.R1_BIND_HOST ?? '').trim();
  if (override) return override;
  return '0.0.0.0';
}

/**
 * Resolve the TCP port the HTTP server should bind to.
 *
 * Render injects `PORT` (default 10000) into the service environment and
 * forwards public traffic to exactly that port, so it is always preferred.
 * The fallback exists for local development only. A non-numeric or
 * out-of-range value falls back rather than crashing the listener.
 *
 * @param {Record<string, string | undefined>} [env]
 * @returns {number}
 */
export function resolvePort(env = process.env) {
  const raw = env.PORT;
  if (raw === undefined || raw === null || String(raw).trim() === '') return 3000;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 65535) return 3000;
  return parsed;
}
