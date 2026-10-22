#!/usr/bin/env node
/**
 * R1 University slow-network patch for Cloudflare deploys.
 *
 * WHY
 * On this link api.cloudflare.com sits at ~1 s RTT with ~48 KB/s effective
 * throughput. Two default timeouts then break long Cloudflare requests:
 *
 *   1. undici's connect timeout (10 s) expires during the Happy-Eyeballs
 *      connect sequence -> UND_ERR_CONNECT_TIMEOUT.
 *   2. undici's headersTimeout (300 s) is measured from the start of the
 *      request, INCLUDING the body write. The worker script is ~17 MB, which
 *      takes ~6 minutes to push at this throughput, so the request is torn
 *      down mid-upload: UND_ERR_HEADERS_TIMEOUT, then ECONNRESET on retry.
 *      Evidence: wrangler logs of the 2026-10-22 deploy (POST
 *      /workers/scripts/r1-school/versions).
 *
 * FIX
 * Wrangler performs its Cloudflare API calls through undici's GLOBAL
 * DISPATCHER (getRequestDispatcher -> getGlobalDispatcher, from
 * node_modules/miniflare/node_modules/undici). This preload replaces that
 * dispatcher with one that uses generous connect/headers/body timeouts, so
 * long uploads can finish instead of being killed mid-flight.
 *
 * It is a no-op when miniflare's undici is not installed, so it is safe to
 * keep in NODE_OPTIONS everywhere.
 *
 * Usage (Windows note: NODE_OPTIONS eats backslashes, use forward slashes):
 *   NODE_OPTIONS='--require "C:/path/to/scripts/r1-slow-network-patch.cjs"' \
 *     npm run deploy:cloudflare
 */

const CONNECT_TIMEOUT_MS = 120_000;
const HEADERS_TIMEOUT_MS = 30 * 60 * 1000; // 30 min: a 17 MB script upload needs ~6 min here
const BODY_TIMEOUT_MS = 30 * 60 * 1000;
const KEEP_ALIVE_TIMEOUT_MS = 120_000;

try {
  const undici = require("miniflare/node_modules/undici");
  if (undici?.Agent && undici?.setGlobalDispatcher && !undici.__r1Patched) {
    const dispatcher = new undici.Agent({
      connect: { timeout: CONNECT_TIMEOUT_MS },
      headersTimeout: HEADERS_TIMEOUT_MS,
      bodyTimeout: BODY_TIMEOUT_MS,
      keepAliveTimeout: KEEP_ALIVE_TIMEOUT_MS,
    });
    undici.setGlobalDispatcher(dispatcher);
    undici.__r1Patched = true;
    process.env.R1_SLOW_NETWORK_PATCH = "active";
  }
} catch {
  // miniflare/undici not present — nothing to patch.
}
