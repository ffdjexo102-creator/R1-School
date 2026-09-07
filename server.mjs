#!/usr/bin/env node
/**
 * R1 University custom server — Next.js + same-origin Theia WS proxy.
 *
 * Handles:
 *  - Next.js request handling (handle(req,res))
 *  - WebSocket upgrade for R1 Studio terminal at /api/studio/theia-proxy/terminal
 *    proxied same-origin to the internal Theia runtime (THEIA_URL).
 *
 * Browser always talks to the R1 University origin (http://localhost:3000);
 * no direct ws://hostname:3001 is exposed. Internal communication to
 * THEIA_URL is server-to-server.
 */

import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = __dirname;

// Load .env.local for THEIA_URL if not already in process.env (mirrors orchestrator)
try {
  const envLocal = path.join(repoRoot, '.env.local');
  if (fs.existsSync(envLocal)) {
    const content = fs.readFileSync(envLocal, 'utf-8');
    for (const line of content.split('\n')) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const eq = t.indexOf('=');
      if (eq === -1) continue;
      const k = t.slice(0, eq).trim();
      let v = t.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (!(k in process.env)) process.env[k] = v;
    }
  }
} catch {}

const dev = process.env.NODE_ENV !== 'production';
const port = Number(process.env.PORT || 3000);
const hostname = process.env.HOSTNAME || '0.0.0.0';
const displayHost = hostname === '0.0.0.0' || hostname === '::' ? 'localhost' : hostname;

function theiaBase() {
  const raw = process.env.THEIA_URL || process.env.NEXT_PUBLIC_THEIA_URL || (dev ? 'http://localhost:3001' : null);
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (!['http:', 'https:'].includes(u.protocol)) return null;
    return raw.replace(/\/$/, '');
  } catch { return null; }
}

async function main() {
  const next = (await import('next')).default;
  const app = next({ dev, dir: repoRoot, hostname: displayHost, port });
  const handle = app.getRequestHandler();
  await app.prepare();

  // Lazy import ws for raw WebSocket proxying (avoids http-proxy/Next interaction)
  let WebSocketCtor = null;
  try {
    const wsMod = await import('ws');
    WebSocketCtor = wsMod.WebSocket || wsMod.default;
  } catch (e) {
    console.warn('[r1-server] ws not available — WS proxy disabled:', e.message);
  }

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
    // Let Next handle everything (including /api/studio/theia-proxy HTTP via API route)
    handle(req, res);
  });

  // Raw WebSocket proxy using `ws` — avoids http-proxy/Next handleRequestImpl bind conflict.
  // The `ws` library handles the HTTP upgrade handshake directly on the socket.
  let wss = null;
  if (WebSocketCtor) {
    try {
      const wsMod = await import('ws');
      wss = new wsMod.WebSocketServer({ noServer: true });
      wss.on('connection', (browserWs, req) => {
        const base = theiaBase();
        if (!base) {
          try { browserWs.close(1014, 'Theia not configured'); } catch {}
          return;
        }
        // The req.url on the ws server is the original path (e.g. /api/studio/theia-proxy/terminal).
        // Strip /api/studio/theia-proxy prefix to get the upstream path.
        let upstreamPath = '/terminal';
        try {
          const u = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
          upstreamPath = u.pathname.replace(/^\/api\/studio\/theia-proxy/, '') || '/';
          upstreamPath += u.search || '';
        } catch {}
        const upstreamUrl = base.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:') + upstreamPath;
        console.log(`[r1-server] WS pipe ${upstreamUrl}`);
        const upstream = new WebSocketCtor(upstreamUrl, {
          headers: { cookie: req.headers.cookie || '', host: new URL(base).host },
        });
        upstream.on('open', () => {
          console.log('[r1-server] WS upstream open');
        });
        upstream.on('message', (data, isBinary) => {
          try { browserWs.send(data, { binary: isBinary }); } catch {}
        });
        upstream.on('close', (code, reason) => {
          try { browserWs.close(code || 1000, reason?.toString() || ''); } catch {}
        });
        upstream.on('error', (err) => {
          console.error('[r1-server] WS upstream error:', err.message);
          try { browserWs.close(1011, 'Upstream error'); } catch {}
        });
        browserWs.on('message', (data, isBinary) => {
          if (upstream.readyState === WebSocketCtor.OPEN) {
            try { upstream.send(data, { binary: isBinary }); } catch {}
          }
        });
        browserWs.on('close', () => {
          try { upstream.close(); } catch {}
        });
        browserWs.on('error', (err) => {
          try { upstream.close(); } catch {}
        });
      });
    } catch (e) {
      console.warn('[r1-server] ws server init failed:', e.message);
    }
  }

  // R1 Studio Admin-only Beta: verify WS upgrade is from an admin session
  async function verifyStudioWsAdmin(req) {
    const cookie = req.headers.cookie || '';
    if (!cookie) return false;
    try {
      const { createServerClient } = await import('@supabase/ssr');
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://pdioqpxvgiotuhkvbchj.supabase.co';
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_Hx0b5j1N-F00qM9LdiLmIA_jWnSXuhj';
      const supabase = createServerClient(supabaseUrl, anonKey, {
        cookies: {
          get(name) {
            const header = cookie;
            const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const re = new RegExp('(?:^|; )' + esc + '=([^;]*)');
            const m = header.match(re);
            if (m) { try { return decodeURIComponent(m[1]); } catch { return m[1]; } }
            let combined = '';
            let idx = 0;
            while (true) {
              const chunkName = `${name}.${idx}`;
              const esc2 = chunkName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              const re2 = new RegExp('(?:^|; )' + esc2 + '=([^;]*)');
              const cm = header.match(re2);
              if (!cm) break;
              try { combined += decodeURIComponent(cm[1]); } catch { combined += cm[1]; }
              idx++;
              if (idx > 10) break;
            }
            return combined || undefined;
          },
          set() {},
          remove() {}
        }
      });
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return false;
      const { data: roles } = await supabase.rpc('get_my_roles');
      const arr = Array.isArray(roles) ? roles.map(String) : [];
      return arr.includes('admin') || arr.includes('super_admin');
    } catch (e) {
      console.warn('[r1-server] WS admin check failed', e?.message || e);
      return false;
    }
  }

  server.on('upgrade', (req, socket, head) => {
    // Normalize bind host to public origin (same as HTTP handler)
    if (req.headers.host && (req.headers.host.startsWith('0.0.0.0') || req.headers.host.startsWith('[::') || req.headers.host === '::')) {
      req.headers.host = req.headers.host.replace('0.0.0.0', 'localhost').replace('[::]', 'localhost').replace('::', 'localhost');
    }
    const originalHost = req.headers.host || 'localhost';
    const url = new URL(req.url, `http://${originalHost}`);
    const pathname = url.pathname;

    // Next.js HMR — must not be proxied
    if (pathname.startsWith('/_next/webpack-hmr') || pathname.startsWith('/_next/')) {
      try { socket.destroy(); } catch {}
      return;
    }

    // R1 Studio terminal / Theia WS — same-origin proxy
    const isStudioWs = pathname === '/api/studio/theia-proxy/terminal' || pathname.startsWith('/api/studio/theia-proxy/');
    if (!isStudioWs) {
      try { socket.destroy(); } catch {}
      return;
    }

    const base = theiaBase();
    if (!base) {
      try { socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n'); socket.destroy(); } catch {}
      return;
    }

    // Same-origin check before mutating host — WS origin must be our own origin
    const origin = req.headers.origin;
    if (origin) {
      try {
        const originUrl = new URL(origin);
        const isSameHost = originUrl.host === originalHost;
        const isLocalDev = dev && (originUrl.hostname === 'localhost' || originUrl.hostname === '127.0.0.1');
        if (!isSameHost && !isLocalDev) {
          console.warn('[r1-server] WS blocked: origin mismatch', origin, 'host', originalHost);
          try { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); } catch {}
          return;
        }
      } catch {}
    }

    if (!wss) {
      console.error('[r1-server] WS server not available');
      try { socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n'); socket.destroy(); } catch {}
      return;
    }

    // Admin-only Beta gate for WS — verify via Supabase get_my_roles
    verifyStudioWsAdmin(req).then((allowed) => {
      if (!allowed) {
        console.warn('[r1-server] WS blocked: non-admin or unauthenticated attempt to /api/studio/theia-proxy');
        try { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); } catch {}
        return;
      }
      // Hand the upgrade to ws server. It writes the 101 response and fires 'connection'.
      try {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      } catch (e) {
        console.error('[r1-server] handleUpgrade failed:', e.message);
        try { socket.destroy(); } catch {}
      }
    }).catch((e) => {
      console.error('[r1-server] WS admin check error', e?.message || e);
      try { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); } catch {}
    });
  });

  server.listen(port, hostname, () => {
    console.log(`[r1-server] R1 University ready on http://${displayHost}:${port} (${dev ? 'development' : 'production'})`);
    const base = theiaBase();
    if (base) console.log(`[r1-server] Theia WS proxy: /api/studio/theia-proxy/* → ${base} (same-origin)`);
    else console.log('[r1-server] Theia not configured — /studio will show setup guide');
  });

  // Production diagnostics — never expose secrets, but surface crash cause
  process.on('uncaughtException', (err) => {
    console.error('[r1-server] uncaughtException', err?.message || err, err?.stack?.slice(0,1200));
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
