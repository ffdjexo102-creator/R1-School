'use strict';

/**
 * Desktop server host — spawns the local R1 University Next.js server as a
 * loopback-only child process (`127.0.0.1`) on a dynamically available port.
 *
 * Modes:
 * - dev  : runs the repository's `server.mjs` with NODE_ENV cleared.
 * - prod : runs Next.js production standalone (`standalone-entry.cjs` ->
 *   `server.js` inside resources/r1-server), falling back to `server.mjs`
 *   when running un-staged `R1_DESKTOP_FORCE_PROD=1` locally.
 *
 * The child is Electron's own binary re-run as Node (`ELECTRON_RUN_AS_NODE=1`),
 * so zero external Node.js installation is required on user machines.
 */

const { EventEmitter } = require('node:events');
const { spawn } = require('node:child_process');
const net = require('node:net');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');

const BIND_HOST = '127.0.0.1';
const PREFERRED_PORT = Number(process.env.R1_DESKTOP_PORT) || 47573;
const PORT_SCAN_ATTEMPTS = 20;
const LOG_RING_LIMIT = 200;
const START_TIMEOUT_MS_DEV = 10 * 60 * 1000;
const START_TIMEOUT_MS_PROD = 2 * 60 * 1000;
const STOP_GRACE_MS = 5000;

/** Probe whether a TCP port is free on 127.0.0.1. */
function isPortFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => srv.close(() => resolve(true)));
    srv.listen(port, BIND_HOST);
  });
}

/** Allocate any free ephemeral TCP port from the OS on 127.0.0.1. */
function pickEphemeralPort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.once('listening', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => {
        if (port > 0) resolve(port);
        else reject(new Error('Failed to allocate an ephemeral loopback port'));
      });
    });
    srv.listen(0, BIND_HOST);
  });
}

/** Pick the first free preferred port, falling back to an OS ephemeral port. */
async function pickPort() {
  for (let i = 0; i < PORT_SCAN_ATTEMPTS; i += 1) {
    const candidate = PREFERRED_PORT + i;
    if (await isPortFree(candidate)) return candidate;
  }
  return pickEphemeralPort();
}

/** Choose standalone entry when present in prod mode, else server.mjs. */
function resolveServerEntry(mode, serverRoot) {
  if (mode === 'prod') {
    const standaloneEntry = path.join(serverRoot, 'standalone-entry.cjs');
    if (fs.existsSync(standaloneEntry)) return standaloneEntry;
  }
  return path.join(serverRoot, 'server.mjs');
}

class ServerHost extends EventEmitter {
  /**
   * @param {{ mode: 'dev'|'prod', serverRoot: string, userDataPath?: string }} options
   */
  constructor(options) {
    super();
    if (!options || (options.mode !== 'dev' && options.mode !== 'prod') || !options.serverRoot) {
      throw new Error('ServerHost requires { mode, serverRoot }');
    }
    this.mode = options.mode;
    this.serverRoot = options.serverRoot;
    this.userDataPath = options.userDataPath || null;
    this.serverEntry = resolveServerEntry(this.mode, this.serverRoot);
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
    this.serverEntry = resolveServerEntry(this.mode, this.serverRoot);

    const port = await pickPort();
    this.port = port;
    this.url = `http://${BIND_HOST}:${port}`;

    const env = { ...process.env };
    delete env.NODE_OPTIONS;
    delete env.RENDER_EXTERNAL_URL;
    env.PORT = String(port);
    env.HOSTNAME = BIND_HOST;
    env.R1_BIND_HOST = BIND_HOST;
    env.NEXT_TELEMETRY_DISABLED = '1';
    env.R1_DESKTOP = '1';
    if (this.mode === 'prod') {
      env.NODE_ENV = 'production';
    } else {
      delete env.NODE_ENV;
    }
    env.ELECTRON_RUN_AS_NODE = '1';

    this.emit('log', `[host] spawning ${this.mode} server (${path.basename(this.serverEntry)} on ${this.url})`);
    const child = spawn(process.execPath, [this.serverEntry], {
      cwd: this.serverRoot,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      shell: false,
    });
    child.stdin?.on('error', () => {});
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

  /** Terminate the server child cleanly. Safe to call when not running. */
  async stop() {
    this.stopping = true;
    const child = this.child;
    if (!child) return;
    if (child.exitCode !== null) {
      this.child = null;
      return;
    }
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch { /* already gone */ }
        resolve();
      }, STOP_GRACE_MS);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
      try { child.stdin?.end(); } catch { /* ignore */ }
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
      probe.on('exit', () => resolve(out.includes('standalone-entry.cjs') || out.includes('server.mjs')));
    });
    if (!verified) return;
    try {
      this.emit('log', `[host] reaping stale server pid ${pid} from a previous session`);
      process.kill(pid);
    } catch { /* already exited */ }
    this.#clearPidFile(pid);
  }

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
          { host: BIND_HOST, port: this.port, path: '/', timeout: 4000 },
          (res) => {
            res.resume();
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve();
          }
        );
        req.on('timeout', () => req.destroy());
        req.on('error', () => { /* keep polling */ });
        timer = setTimeout(probe, 250);
      };

      timer = setTimeout(probe, 250);
    });
  }
}

module.exports = { ServerHost, pickPort, pickEphemeralPort, resolveServerEntry, PREFERRED_PORT, BIND_HOST };
