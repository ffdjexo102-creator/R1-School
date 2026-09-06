#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.THEIA_PORT ?? process.env.PORT ?? 3001);
const HOST = process.env.THEIA_HOST ?? '0.0.0.0';
const DISPLAY_HOST = HOST === '0.0.0.0' || HOST === '::' ? '127.0.0.1' : HOST;
const WORKBENCH_PATH = path.join(__dirname, 'workbench.html');
let WORKBENCH_HTML = '';
try {
  WORKBENCH_HTML = fs.readFileSync(WORKBENCH_PATH, 'utf-8');
} catch {
  WORKBENCH_HTML = '<h1>R1 Studio — workbench.html not found</h1>';
}

let WebSocketServer = null;
try {
  const wsPkg = await import('ws');
  WebSocketServer = wsPkg.WebSocketServer;
} catch {
  console.warn('[r1-theia-dev] ws not installed — terminal will use polling fallback. Run: npm i ws');
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = url.pathname;
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Cookie, X-Requested-With');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  if (pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
    res.end(JSON.stringify({ status: 'ok', service: 'r1-studio', version: '1.55.0', theia: '1.55.0', timestamp: Date.now() }));
    return;
  }
  if (pathname === '/api/git/status') {
    exec('git status --short 2>&1 || echo "no git repository"', { cwd: process.cwd() }, (err, stdout) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ stdout: (stdout||'').trim(), error: err?.message||null }));
    });
    return;
  }
  if (req.method === 'GET' || req.method === 'HEAD') {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache',
      'X-R1-Studio': 'Theia-1.55.0-dev',
      'X-Frame-Options': 'ALLOWALL',
    });
    if (req.method === 'HEAD') res.end();
    else res.end(WORKBENCH_HTML);
    return;
  }
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found', path: pathname }));
});

if (WebSocketServer) {
  const wss = new WebSocketServer({ server, path: '/terminal' });
  wss.on('connection', (ws) => {
    console.log('[r1-theia-dev] terminal client connected');
    const isWin = process.platform === 'win32';
    const shell = isWin ? 'powershell.exe' : (process.env.SHELL || 'bash');
    const args = isWin ? ['-NoLogo'] : [];
    let pty = null;
    try {
      pty = spawn(shell, args, { cwd: process.cwd(), env: process.env, shell: false });
    } catch (e) {
      try { ws.send(`Failed to spawn shell: ${e.message}\r\n`); } catch {}
      ws.close();
      return;
    }
    pty.stdout.on('data', (d) => { try { ws.send(d.toString()); } catch {} });
    pty.stderr.on('data', (d) => { try { ws.send(d.toString()); } catch {} });
    pty.on('close', (code) => { try { ws.send(`\r\n[process exited with code ${code}]\r\n`); } catch {} try { ws.close(); } catch {} });
    pty.on('error', (err) => { try { ws.send(`\r\n[pty error: ${err.message}]\r\n`); } catch {} });
    ws.on('message', (msg) => { const data = msg.toString(); try { pty.stdin.write(data); } catch {} });
    ws.on('close', () => { try { pty.kill(); } catch {} console.log('[r1-theia-dev] terminal client disconnected'); });
    ws.on('error', () => { try { pty.kill(); } catch {} });
    try { ws.send(`R1 Studio PTY — ${shell} (pid ${pty.pid})\r\n`); } catch {}
  });
  console.log('[r1-theia-dev] WebSocket terminal at /terminal (PTY)');
} else {
  console.log('[r1-theia-dev] ws not available — terminal fallback only');
}

server.listen(PORT, HOST, () => {
  console.log(`[r1-theia-dev] R1 Studio dev server listening on http://${DISPLAY_HOST}:${PORT} (Theia 1.55.0 dev, Monaco 0.50, xterm 5.3)`);
  console.log(`[r1-theia-dev] Health: http://${DISPLAY_HOST}:${PORT}/health`);
  console.log(`[r1-theia-dev] Workbench: http://${DISPLAY_HOST}:${PORT}/`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[r1-theia-dev] Port ${PORT} in use — is another Theia server running?`);
    process.exit(1);
  }
  console.error('[r1-theia-dev] server error:', err);
  process.exit(1);
});
