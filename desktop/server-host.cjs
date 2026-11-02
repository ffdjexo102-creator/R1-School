'use strict';

/**
 * Desktop server host — spawns the existing R1 University Next.js server
 * (the repo's `server.mjs`) as a plain Node child process and waits until it
 * answers HTTP on the loopback interface.
 *
 * Modes:
 * - dev  : runs the repository's server.mjs with NODE_ENV cleared, exactly
 *   like `npm run dev` does (dist dir `.next-dev`).
 * - prod : runs the staged copy in `resources/r1-server/server.mjs` with
 *   NODE_ENV=production (staged by scripts/r1-desktop-package.mjs).
 *
 * In both modes the server is bound to 127.0.0.1 only (R1_BIND_HOST) so the
 * application is never reachable from the network — stricter than the web
 * deployment default (0.0.0.0).
 *
 * The child is Electron's own binary re-run as Node (ELECTRON_RUN_AS_NODE=1),
 * so no separate Node runtime needs to be shipped or located.
 */

const { EventEmitter } = require('node:events');
const { spawn } = require('node:child_process');
const net = require('node:net');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');

const PREFERRED_PORT = Number(process.env.R1_DESKTOP_PORT) || 47573;
const PORT_SCAN_ATTEMPTS = 20;
const LOG_RING_LIMIT = 200;
const START_TIMEOUT_MS_DEV = 10 * 60 * 1000; // Next dev compiles `/` on first hit
const START_TIMEOUT_MS_PROD = 2 * 60 * 1000;
const STOP_GRACE_MS = 5000;

/** Probe whether a TCP port is free on 127.0.0.1. */
function isPortFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => srv.close(() => resolve(true)));
    srv.listen(port, '127.0.0.1');
  });
}

/** Pick the first free port from PREFERRED_PORT upward. */
async function pickPort() {
  for (let i = 0; i < PORT_SCAN_ATTEMPTS; i += 1) {
    const candidate = PREFERRED_PORT + i;
    if (await isPortFree(candidate)) return candidate;
  }
  throw new Error(`No free port found in range ${PREFERRED_PORT}-${PREFERRED_PORT + PORT_SCAN_ATTEMPTS - 1}`);
}

/**
 * Spawn the Next.js server and wait for it to answer.
 * Emits: 'log' (string line), 'ready' ({ port, url }), 'exit' ({ code, signal, expected }).
 */
class ServerHost extends EventEmitter {
  /**
   * @param {{ mode: 'dev'|'prod', serverRoot: string, userDataPath?: string }} options
   *   mode 'dev'  — serverRoot is the repository root (server.mjs in dev mode)
   *   mode 'prod' — serverRoot is the staged runtime dir containing server.mjs
   *   userDataPath — enables stale-server reaping (crash orphan cleanup)
   */
  constructor(options) {
    super();
    if (!options || (options.mode !== 'dev' && options.mode !== 'prod') || !options.serverRoot) {
      throw new Error('ServerHost requires { mode, serverRoot }');
    }
    this.mode = options.mode;
    this.serverRoot = options.serverRoot;
    this.userDataPath = options.userDataPath || null;
    this.serverEntry = path.join(this.serverRoot, 'server.mjs');
    this.child = null;
    this.port = null;
    this.url = null;
    this.stopping = false;
    this.logRing = [];
  }

  /** @returns {string[]} last LOG_RING_LIMIT log lines (diagnostics) */
  recentLog() {
    return this.logRing.slice();
  }

  /**
   * Start the server (idempotent while running).
   * @returns {Promise<{ port: number, url: string }>}
   */
  async start() {
    if (this.child && this.child.exitCode === null) {
      return { port: this.port, url: this.url };
    }
    this.stopping = false;
    this.logRing = [];

    const port = await pickPort();
    this.port = port;
    this.url = `http://localhost:${port}`;

    const env = { ...process.env };
    // Never leak developer-shell knobs into the desktop runtime.
    delete env.NODE_OPTIONS;
    delete env.RENDER_EXTERNAL_URL;
    env.PORT = String(port);
    env.R1_BIND_HOST = '127.0.0.1'; // loopback only — never expose on the LAN
    env.NEXT_TELEMETRY_DISABLED = '1';
    env.R1_DESKTOP = '1';
    if (this.mode === 'prod') {
      env.NODE_ENV = 'production';
    } else {
      // Dev mode: server.mjs treats anything !== 'production' as dev (dist `.next-dev`).
      delete env.NODE_ENV;
    }
    // Re-run Electron's binary as a plain Node runtime for the server child.
    env.ELECTRON_RUN_AS_NODE = '1';

    this.emit('log', `[host] spawning ${this.mode} server (port ${port})`);
    const child = spawn(process.execPath, [this.serverEntry], {
      cwd: this.serverRoot,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      shell: false,
    });
    this.#writePidFile(child.pid, port);

    child.stdout.on('data', (buf) => this.#pump(buf));
    child.stderr.on('data', (buf) => this.#pump(buf));
    child.on('error', (err) => {
      this.emit('log', `[host] spawn error: ${err.message}`);
    });
    child.on('exit', (code, signal) => {
      const expected = this.stopping;
      this.child = null;
      this.#clearPidFile(child.pid);
      this.emit('log', `[host] server exited (code=${code} signal=${signal} expected=${expected})`);
      this.emit('exit', { code, signal, expected });
    });

    this.child = child;
    await this.#waitUntilHealthy(this.mode === 'dev' ? START_TIMEOUT_MS_DEV : START_TIMEOUT_MS_PROD);
    this.emit('ready', { port, url: this.url });
    return { port, url: this.url };
  }

  /** Terminate the server child. Safe to call when nothing is running. */
  async stop() {
    this.stopping = true;
    const child = this.child;
    if (!child) return;
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch { /* already gone */ }
        resolve();
      }, STOP_GRACE_MS);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
      try { child.kill(); } catch { /* already gone */ }
    });
    this.child = null;
  }

  #pump(buf) {
    const text = buf.toString('utf8');
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      this.logRing.push(trimmed.slice(0, 500));
      if (this.logRing.length > LOG_RING_LIMIT) this.logRing.shift();
      this.emit('log', trimmed);
    }
  }

  // ── Stale-server reaping (crash orphan cleanup) ───────────────────────────
  // If the Electron main process dies without running its quit handlers, the
  // server child would keep running as an orphan (wasted memory, port held).
  // The last child's pid is recorded in userData; on startup a stale pid is
  // killed ONLY after verifying it is still our server entry (command-line
  // check), so a recycled pid can never make us kill an unrelated process.

  #pidFilePath() {
    return this.userDataPath ? path.join(this.userDataPath, 'r1-desktop-server.pids') : null;
  }

  #writePidFile(pid, port) {
    try {
      const file = this.#pidFilePath();
      if (!file) return;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ pid, port, startedAt: Date.now() }), 'utf8');
    } catch { /* best-effort */ }
  }

  #clearPidFile(pid) {
    try {
      const file = this.#pidFilePath();
      if (!file) return;
      const raw = fs.readFileSync(file, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed.pid === pid) fs.rmSync(file, { force: true });
    } catch { /* best-effort */ }
  }

  /**
   * Kill a stale server child left over from a crashed previous session.
   * Verifies the pid's command line still references our server entry before
   * signaling. Never throws; a skipped reap only costs memory, never data.
   */
  async reapStaleServer() {
    const file = this.#pidFilePath();
    if (!file) return;
    let record;
    try {
      record = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return;
    }
    const { pid } = record;
    if (!Number.isInteger(pid) || pid <= 0) return;
    let alive = true;
    try { process.kill(pid, 0); } catch { alive = false; }
    if (!alive) return;
    const verified = await new Promise((resolve) => {
      const probe = spawn('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-Command',
        `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`,
      ], { windowsHide: true, shell: false });
      let out = '';
      probe.stdout.on('data', (b) => { out += b.toString(); });
      probe.on('error', () => resolve(false));
      probe.on('exit', () => resolve(out.includes('server.mjs')));
    });
    if (!verified) return;
    try {
      this.emit('log', `[host] reaping stale server pid ${pid} from a previous session`);
      process.kill(pid);
    } catch { /* it died in between — fine */ }
    this.#clearPidFile(pid);
  }

  /**
   * Poll until ANY http response arrives (any status — the app's own error
   * pages are rendered by Next itself), or the timeout elapses.
   */
  #waitUntilHealthy(timeoutMs) {
    const started = Date.now();
    return new Promise((resolve, reject) => {
      let settled = false;
      let timer = null;

      const giveUp = (message) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error(message));
      };

      const probe = () => {
        if (settled) return;
        if (!this.child || this.child.exitCode !== null) {
          giveUp(`Server process exited before becoming ready (port ${this.port}). See diagnostics for details.`);
          return;
        }
        if (Date.now() - started > timeoutMs) {
          giveUp(`The R1 University server did not answer within ${Math.round(timeoutMs / 1000)}s.`);
          return;
        }
        const req = http.get(
          { host: '127.0.0.1', port: this.port, path: '/', timeout: 4000 },
          (res) => {
            res.resume();
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve();
          }
        );
        req.on('timeout', () => req.destroy());
        req.on('error', () => { /* ECONNREFUSED etc. — keep polling */ });
        timer = setTimeout(probe, 300);
      };

      timer = setTimeout(probe, 300);
    });
  }
}

module.exports = { ServerHost, pickPort, PREFERRED_PORT };
