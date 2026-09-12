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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = __dirname;

const dev = process.env.NODE_ENV !== 'production';
const port = Number(process.env.PORT || 3000);
const hostname = process.env.HOSTNAME || '0.0.0.0';
const displayHost = hostname === '0.0.0.0' || hostname === '::' ? 'localhost' : hostname;

async function main() {
  const next = (await import('next')).default;
  const app = next({ dev, dir: repoRoot, hostname: displayHost, port });
  const handle = app.getRequestHandler();
  await app.prepare();

  const server = createServer((req, res) => {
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
    handle(req, res);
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
  server.on('clientError', (err, socket) => {
    try { socket.end('HTTP/1.1 400 Bad Request\r\n\r\n'); } catch {}
    console.warn('[r1-server] clientError', err?.message || err);
  });
}

main().catch((e) => {
  console.error('[r1-server] fatal', e);
  process.exit(1);
});
