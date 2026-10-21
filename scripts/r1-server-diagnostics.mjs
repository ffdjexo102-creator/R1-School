/**
 * R1 University custom-server diagnostics.
 *
 * Shared by `server.mjs` so the rules below are defined once and can be
 * unit-tested directly (see src/lib/server/server-diagnostics.test.ts).
 *
 * ─── WHATWG URL parsing (DEP0169) ───────────────────────────────────────────
 * The legacy `url.parse(url, true)` API used here previously is deprecated
 * (Node DEP0169). Next.js 14's own internal handler expects the legacy
 * *shape* ({ pathname, query }), so instead of passing a WHATWG URL object
 * we keep the same object shape but derive it from the WHATWG parser. The
 * query object mirrors `url.parse(url, true)` semantics: keys map to the
 * first value, repeated keys map to an array of values.
 */

/**
 * Parse a raw request target into the legacy-shaped object Next's request
 * handler expects ({ pathname, query }) using the WHATWG URL API.
 *
 * @param {string | undefined} rawUrl
 * @returns {{ pathname: string, search: string, query: Record<string, string | string[]> }}
 */
export function parseRequestUrl(rawUrl) {
  const raw = String(rawUrl ?? '');
  let u = null;
  try {
    if (raw.startsWith('/')) {
      // origin-form request target (the normal case)
      u = new URL(raw, 'http://localhost');
    } else if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) {
      // absolute-form request target (proxies)
      u = new URL(raw);
    }
  } catch {
    u = null;
  }
  if (!u) {
    // Malformed / special request targets (e.g. `OPTIONS *`, CONNECT authority):
    // degrade gracefully without throwing.
    const queryIdx = raw.indexOf('?');
    return {
      pathname: queryIdx >= 0 ? raw.slice(0, queryIdx) : raw,
      search: queryIdx >= 0 ? raw.slice(queryIdx) : '',
      query: {},
    };
  }
  const query = {};
  for (const key of new Set(u.searchParams.keys())) {
    const values = u.searchParams.getAll(key);
    query[key] = values.length > 1 ? values : values[0];
  }
  return { pathname: u.pathname || '/', search: u.search, query };
}

/**
 * Summarize outgoing Set-Cookie header entries (names + byte sizes only,
 * never values) and flag entries that are TOO LARGE FOR A BROWSER COOKIE
 * (~4,093 bytes per cookie limit in mainstream browsers; an entry over the
 * limit is silently dropped by the client and can corrupt auth state).
 *
 * Chunked @supabase/ssr session cookies are normal here: a login response
 * carries 2-3 Set-Cookie headers (chunks) each well below the per-cookie
 * limit, so a large TOTAL is not diagnostic — only a single oversized entry
 * is. (Historical evidence: /auth/callback chunking ≈ 3307 + 1404 chars —
 * both under the browser limit, total only crossed the old total-based
 * threshold.)
 *
 * @param {readonly string[]} setCookieEntries
 * @param {{ perCookieLimit?: number }} [opts]
 * @returns {{
 *   oversized: { name: string, bytes: number }[],
 *   entries: { name: string, bytes: number }[],
 *   totalBytes: number,
 * }}
 */
export function summarizeSetCookieHeaders(setCookieEntries, opts = {}) {
  const perCookieLimit = opts.perCookieLimit ?? 3900;
  const list = Array.isArray(setCookieEntries) ? setCookieEntries : [];
  const entries = [];
  const oversized = [];
  let totalBytes = 0;
  for (const entry of list) {
    const s = String(entry ?? '');
    const bytes = Buffer.byteLength(s, 'utf8');
    totalBytes += bytes;
    const name = s.split(';')[0]?.split('=')[0]?.trim().slice(0, 80) || '?';
    const item = { name, bytes };
    entries.push(item);
    if (bytes > perCookieLimit) oversized.push(item);
  }
  return { oversized, entries, totalBytes };
}

/**
 * Classify a Node http server `clientError`:
 *   'client-closed'   — the peer closed/aborted the connection (ECONNRESET /
 *                       ECONNABORTED / EPIPE). The remote side owns this
 *                       socket state: these are the routine browser
 *                       cancellations (speculative preconnect churn,
 *                       previews, aborted navigations) and client devices
 *                       dropping connections. Not an application defect;
 *                       still logged, just labelled and answered with a
 *                       plain destroy instead of a pointless 400.
 *   'malformed-request' — a real HTTP parse failure worth answering 400 and
 *                       logging in detail (e.g. HPE_* overflow from a giant
 *                       Cookie header).
 *   'unknown'         — anything else: answer 400 and log details.
 *
 * @param {Error & { code?: string, bytesRead?: number, rawPacket?: Buffer }} err
 * @returns {{ kind: 'client-closed' | 'malformed-request' | 'unknown', benign: boolean }}
 */
export function classifyClientError(err) {
  const code = String(err?.code || '');
  if (code === 'ECONNRESET' || code === 'ECONNABORTED' || code === 'EPIPE') {
    return { kind: 'client-closed', benign: true };
  }
  if (code.startsWith('HPE_')) {
    return { kind: 'malformed-request', benign: false };
  }
  return { kind: 'unknown', benign: false };
}
