#!/usr/bin/env node
/**
 * R1 University custom server — Next.js.
 *
 * Serves the R1 University Next.js application (including the RStudio
 * agent workspace at /studio, which is rendered natively by Next.js and
 * talks to the OpenCode engine via /api/faat/*).
 *
 * There is no separate IDE runtime to proxy: the legacy Eclipse Theia
 * sidecar and its same-origin HTTP/WS proxy were retired with the
 * OpenCode-based RStudio rebuild.
 */

import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { resolveBindHost, resolvePort } from './scripts/r1-bind-host.mjs';
import {
  parseRequestUrl,
  summarizeSetCookieHeaders,
  classifyClientError,
} from './scripts/r1-server-diagnostics.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = __dirname;

const dev = process.env.NODE_ENV !== 'production';
// Render injects PORT (default 10000) and requires the listener to bind
// 0.0.0.0. The ambient HOSTNAME is deliberately NOT used as the bind
// address — see scripts/r1-bind-host.mjs for the measured failure mode.
const port = resolvePort(process.env);
const hostname = resolveBindHost(process.env);
const displayHost = hostname === '0.0.0.0' || hostname === '::' ? 'localhost' : hostname;

async function main() {
  const next = (await import('next')).default;
  // Mirror next.config.mjs build-directory isolation: dev serves `.next-dev`,
  // production serves `.next`. Passing `conf.distDir` explicitly keeps the
  // custom server on the same directory even if the config file is cached or
  // NODE_ENV is ambiguous, so dev file-watching can never corrupt a prod
  // build (the `Cannot find module './1682.js'` root cause).
  const distDir = process.env.R1_DIST_DIR || (dev ? '.next-dev' : '.next');
  const app = next({ dev, dir: repoRoot, conf: { distDir }, hostname: displayHost, port });
  const handle = app.getRequestHandler();
  await app.prepare();

  // ── Safe header diagnostics (no secret values logged) ───────────────────
  // Logs per-header NAME + byte length only (never values). Used to identify
  // which incoming header (cookie, authorization, …) is oversized when Node's
  // HTTP parser rejects a request with HPE_HEADER_OVERFLOW.
  function headerSizeSummary(headers) {
    const parts = [];
    let total = 0;
    try {
      for (const [name, value] of Object.entries(headers || {})) {
        const v = Array.isArray(value) ? value.join(';') : String(value ?? '');
        const size = Buffer.byteLength(name, 'utf8') + Buffer.byteLength(v, 'utf8');
        total += size;
        parts.push(`${name}=${v.length}chars`);
      }
    } catch {}
    return { total, parts };
  }

  function redactUrl(urlString) {
    try {
      // WHATWG URL API (no DEP0169), still yielding the legacy
      // slice-of-path + query-KEYS summary, values never logged.
      const { pathname, query } = parseRequestUrl(urlString);
      const pathnameOut = String(pathname || urlString || '').slice(0, 200);
      const queryKeys = query ? Object.keys(query).slice(0, 20).join(',') : '';
      return { pathname: pathnameOut, queryKeys, urlLen: String(urlString || '').length };
    } catch {
      return { pathname: String(urlString || '').slice(0, 100), queryKeys: '', urlLen: String(urlString || '').length };
    }
  }

  // Summarize a raw (unparsed) packet WITHOUT values: request line method +
  // path length only, then per-header `name=size` pairs. Never logs values.
  // NOTE: for HPE_HEADER_OVERFLOW Node hands us the buffered bytes around the
  // failure point — usually a fragment from the MIDDLE of one giant header
  // value (e.g. a Cookie line), not the request start. In that case there is
  // no parseable request line; report it as a single-line overflow instead of
  // mislabeling value bytes as method/path.
  const KNOWN_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
  function summarizeRawPacket(raw) {
    try {
      if (!Buffer.isBuffer(raw)) return 'no-raw-packet';
      const text = raw.toString('latin1');
      const newlineCount = (text.match(/\r\n/g) || []).length;
      const lines = text.split('\r\n').slice(0, 40);
      const requestLine = (lines[0] || '').slice(0, 200);
      const reqParts = requestLine.split(' ');
      if (!KNOWN_METHODS.has(reqParts[0]) || reqParts.length < 2) {
        return `totalRaw=${raw.length}B requestLine=unavailable(fragment of one giant header line, newlinesInBuffer=${newlineCount}, firstFragmentLen=${lines[0]?.length ?? 0}) hint=single-header-line-overflow-typically-Cookie`;
      }
      const method = reqParts[0];
      const target = reqParts[1] || '';
      const redacted = redactUrl(target);
      const headers = [];
      for (const line of lines.slice(1)) {
        if (!line) break; // end of headers
        const idx = line.indexOf(':');
        if (idx <= 0) {
          headers.push(`malformed=${line.length}chars`);
          continue;
        }
        const name = line.slice(0, idx).trim().slice(0, 80);
        const size = line.length - idx - 1;
        headers.push(`${name}=${size}chars`);
        if (headers.length >= 30) break;
      }
      return `totalRaw=${raw.length}B method=${method} path=${redacted.pathname} pathLen=${redacted.queryKeys ? redacted.urlLen : target.length} queryKeys=[${redacted.queryKeys}] headers=[${headers.join(', ')}]`;
    } catch (e) {
      return `summarize-failed(${e?.message || e})`;
    }
  }

  const server = createServer((req, res) => {
    // Early-warning: log requests approaching Node's header limit (names+sizes only).
    try {
      const { total, parts } = headerSizeSummary(req.headers);
      if (total > 12 * 1024) {
        const u = redactUrl(req.url);
        console.warn(
          `[r1-server] large-request-headers method=${req.method} path=${u.pathname} ` +
          `urlLen=${u.urlLen} queryKeys=[${u.queryKeys}] totalHeaderBytes~=${total} ` +
          `remote=${req.socket?.remoteAddress}:${req.socket?.remotePort} headers=[${parts.join(', ')}]`
        );
      }
      // Watch for the server minting Set-Cookie entries that a BROWSER
      // would silently drop (per-cookie limit ~4 kB). Chunked @supabase/ssr
      // auth cookies are normal and stay well under the limit; only a
      // single oversized entry is the actionable signal. Names + sizes only.
      try {
        const origWriteHead = res.writeHead.bind(res);
        res.writeHead = (...args) => {
          try {
            const sc = res.getHeader('Set-Cookie');
            if (sc) {
              const entries = Array.isArray(sc) ? sc : [String(sc)];
              const { oversized, entries: named } = summarizeSetCookieHeaders(entries);
              if (oversized.length > 0) {
                const u2 = redactUrl(req.url);
                console.warn(
                  `[r1-server] oversized-set-cookie path=${u2.pathname} cookies=[${oversized.map((c) => `${c.name}=${c.bytes}B`).join(', ')}] browserDropRisk=true entries=${named.length}`
                );
              }
            }
          } catch {}
          return origWriteHead(...args);
        };
      } catch {}
    } catch {}
    // Normalize bind host (0.0.0.0 / ::) to public origin (localhost) for browser-facing URLs.
    // The server binds to 0.0.0.0 for listening on all interfaces, but the browser
    // must never see http://0.0.0.0:3000 — it must be http://localhost:3000.
    const rawHost = req.headers.host;
    if (rawHost && (rawHost.startsWith('0.0.0.0') || rawHost.startsWith('[::') || rawHost === '::')) {
      const normalized = rawHost.replace('0.0.0.0', 'localhost').replace('[::]', 'localhost').replace('::', 'localhost');
      req.headers.host = normalized;
      // Also normalize x-forwarded-host if present
      const xfh = req.headers['x-forwarded-host'];
      if (typeof xfh === 'string' && (xfh.startsWith('0.0.0.0') || xfh.startsWith('[::') || xfh === '::')) {
        req.headers['x-forwarded-host'] = xfh.replace('0.0.0.0', 'localhost').replace('[::]', 'localhost').replace('::', 'localhost');
      }
    }
    // Correctly delegate all requests — including `/_next/*` static assets — to Next.
    // Passing `parsedUrl` ensures query strings (e.g. `?v=...` cache-busting) and
    // encoded paths are handled by Next's internal routing/static handler instead of
    // falling through to a custom HTML/error response (which would surface as
    // `text/html` MIME errors for JS/CSS).
    // The object keeps the legacy `url.parse(url, true)` SHAPE Next 14's handler
    // expects ({ pathname, query }), but is derived from the WHATWG URL API
    // (no DEP0169).
    const parsedUrl = parseRequestUrl(req.url);
    handle(req, res, parsedUrl);
  });

  server.on('upgrade', (req, socket) => {
    // No WebSocket runtimes remain: the legacy R1 Studio (Theia) terminal
    // proxy was removed. Next.js HMR is handled internally by Next.js
    // itself in dev; anything else reaching the custom server is dropped.
    try { socket.destroy(); } catch {}
  });

  server.listen(port, hostname, () => {
    console.log(`[r1-server] R1 University ready on http://${displayHost}:${port} (${dev ? 'development' : 'production'})`);
  });

  // Production diagnostics — never expose secrets, but surface crash cause
  process.on('uncaughtException', (err) => {
    console.error('[r1-server] uncaughtException', err?.message || err, err?.stack?.slice(0, 1200));
    // Do not exit immediately — log and keep serving if possible; exit only if port issue
    if (err?.code === 'EADDRINUSE') process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[r1-server] unhandledRejection', reason?.message || reason);
  });
  process.on('warning', (w) => {
    console.warn('[r1-server] warning', w?.message || w);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[r1-server] Port ${port} in use`);
      process.exit(1);
    }
    console.error('[r1-server] server error (non-fatal)', err?.message || err);
    // Do not exit on transient errors — keep serving
  });
  const maxHdr = server.maxHeaderSize ?? 16384;
  console.log(`[r1-server] maxHeaderSize=${maxHdr}B node=${process.version}`);
  server.on('clientError', (err, socket) => {
    // Node's own default handler answers 400 and destroys the socket. We do
    // the same, but the response is skipped for client-closed events those
    // clients are already gone (ended on a RST socket throws anyway).
    const classification = classifyClientError(err);
    if (classification.benign) {
      try { socket.destroy(); } catch {}
    } else {
      try { socket.end('HTTP/1.1 400 Bad Request\r\n\r\n'); } catch {}
      try {
        socket.destroy?.();
      } catch {}
    }
    try {
      const rawSummary = summarizeRawPacket(err?.rawPacket);
      console.warn(
        `[r1-server] clientError class=${classification.kind}${classification.benign ? ' (client closed the connection)' : ''} ` +
        `code=${err?.code || '?'} msg=${String(err?.message || err).slice(0, 200)} ` +
        `bytesParsed=${err?.bytesParsed ?? '?'} remote=${socket?.remoteAddress}:${socket?.remotePort} ` +
        `bytesRead=${socket?.bytesRead ?? '?'} maxHeaderSize=${maxHdr}B raw=[${rawSummary}]`
      );
    } catch (e) {
      console.warn('[r1-server] clientError', err?.message || err);
    }
  });
}

main().catch((e) => {
  console.error('[r1-server] fatal', e);
  process.exit(1);
});
