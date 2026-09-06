#!/usr/bin/env node
/**
 * R1 University + R1 Studio orchestrator.
 *
 * Makes `npm run dev` and `npm run start` bring up the internal Theia
 * runtime automatically, so `/studio` is not "Backend unreachable" unless
 * the user explicitly wants a standalone Theia.
 *
 * Normal startup (dev or prod local):
 *   npm run dev   -> orchestrator spawns Theia on :3001, waits for /health, then spawns `next dev`
 *   npm run start -> same but `next start`
 *
 * External Theia (production sidecar):
 *   THEIA_URL=https://theia.internal.example.com  -> orchestrator does NOT spawn local Theia,
 *   just runs Next.js; proxy forwards to that host.
 */

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const mode = process.argv[2] || 'dev'; // 'dev' | 'start'
const isDev = mode === 'dev';

// Load .env.local if present (Next.js loads it automatically, but our orchestrator runs before Next).
try {
  const envLocal = path.join(repoRoot, '.env.local');
  if (fs.existsSync(envLocal)) {
    const content = fs.readFileSync(envLocal, 'utf-8');
    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
      if (!(key in process.env)) process.env[key] = val;
    }
  }
} catch {}

function parseTheiaUrl() {
  const raw = process.env.THEIA_URL || process.env.NEXT_PUBLIC_THEIA_URL || (isDev ? 'http://localhost:3001' : null);
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (!['http:', 'https:'].includes(u.protocol)) return null;
    return u;
  } catch { return null; }
}

function shouldSpawnLocal(theiaUrl) {
  if (!theiaUrl) return true; // local fallback — `next start` on a developer machine should still bring Theia
  const host = theiaUrl.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '::1';
}

function theiaPort(theiaUrl) {
  if (theiaUrl?.port) return Number(theiaUrl.port);
  return theiaUrl?.protocol === 'https:' ? 443 : 3001;
}
function theiaHost(theiaUrl) {
  return theiaUrl?.hostname || '127.0.0.1';
}

async function healthOk(host, port) {
  // Real Theia has no /health — mock does. Try /health first, then / (Theia HTML).
  const tryPath = (p) => new Promise((resolve) => {
    const req = http.get({ host, port, path: p, timeout: 1500 }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      // Any 200 is healthy: mock JSON or Theia HTML (starts with <!DOCTYPE or <html)
      if (res.statusCode === 200) {
        // Drain rest and succeed
        res.on('end', () => {
          if (p === '/health') {
            try { const j = JSON.parse(data); if (j.status === 'ok' || j.service === 'r1-studio') { resolve(true); return; } } catch {}
            // Still consider health endpoint success even if not JSON
            resolve(true); return;
          }
          // For / : Theia returns HTML containing bundle or theia
          resolve(data.includes('theia') || data.includes('<!DOCTYPE') || data.includes('<html') || data.length > 500);
        });
        // Consume if we already decided? Keep listening
        return;
      }
      res.on('end', () => resolve(false));
      res.resume();
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
  if (await tryPath('/health')) return true;
  return tryPath('/');
}

async function waitForHealth(host, port, label, timeoutMs = 15000) {
  const start = Date.now();
  let attempt = 0;
  while (Date.now() - start < timeoutMs) {
    attempt++;
    if (await healthOk(host, port)) {
      console.log(`[r1-orchestrator] ${label} is ready (${Date.now() - start}ms, attempt ${attempt})`);
      return true;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  console.warn(`[r1-orchestrator] ${label} health check timed out after ${timeoutMs}ms`);
  return false;
}

async function spawnTheia(theiaUrl) {
  const host = theiaHost(theiaUrl);
  const port = theiaPort(theiaUrl);
  if (await healthOk(host, port)) {
    console.log(`[r1-orchestrator] Theia already running at ${theiaUrl.href || `http://${host}:${port}`} — reusing`);
    return null;
  }
  // Prefer the real Theia Browser App (r1-studio/browser-app) — the genuine IDE.
  // Fall back to the mock dev server only if the real build is not available.
  const realBrowserApp = path.join(repoRoot, 'r1-studio', 'browser-app');
  const realBuildOk = fs.existsSync(path.join(realBrowserApp, 'lib', 'frontend', 'bundle.js')) ||
                      fs.existsSync(path.join('C:\\r1-studio-real', 'browser-app', 'lib', 'frontend', 'bundle.js'));
  let theiaScript = null;
  let useRealTheia = false;
  let spawnCwd = repoRoot;
  let spawnEnv = {
    ...process.env,
    THEIA_PORT: String(port),
    THEIA_HOST: '127.0.0.1',
    PORT: String(port),
    NODE_ENV: process.env.NODE_ENV || (isDev ? 'development' : 'production'),
  };
  let spawnCmd = process.execPath;
  let spawnArgs = [];

  // Check for real Theia browser app in C:\r1-studio-real (space-free) first, then r1-studio
  const tryRealPaths = [
    path.join('C:\\r1-studio-real', 'browser-app'),
    path.join(repoRoot, 'r1-studio', 'browser-app'),
  ];
  for (const tryPath of tryRealPaths) {
    const libExists = fs.existsSync(path.join(tryPath, 'lib', 'frontend', 'bundle.js'));
    if (!libExists) continue;
    // Find @theia/cli — workspaces hoist node_modules to r1-studio root
    const candidateCliJs = [
      path.join(tryPath, 'node_modules', '@theia', 'cli', 'lib', 'theia.js'),
      path.join(path.dirname(tryPath), 'node_modules', '@theia', 'cli', 'lib', 'theia.js'),
      path.join(repoRoot, 'r1-studio', 'node_modules', '@theia', 'cli', 'lib', 'theia.js'),
      path.join('C:\\r1-studio-real', 'node_modules', '@theia', 'cli', 'lib', 'theia.js'),
    ];
    const candidateCliBin = [
      path.join(tryPath, 'node_modules', '.bin', process.platform === 'win32' ? 'theia.cmd' : 'theia'),
      path.join(path.dirname(tryPath), 'node_modules', '.bin', process.platform === 'win32' ? 'theia.cmd' : 'theia'),
      path.join(repoRoot, 'r1-studio', 'node_modules', '.bin', process.platform === 'win32' ? 'theia.cmd' : 'theia'),
      path.join('C:\\r1-studio-real', 'node_modules', '.bin', process.platform === 'win32' ? 'theia.cmd' : 'theia'),
    ];
    const theiaJs = candidateCliJs.find((p) => fs.existsSync(p));
    const theiaCli = candidateCliBin.find((p) => fs.existsSync(p));
    if (theiaJs || theiaCli) {
      useRealTheia = true;
      spawnCwd = tryPath;
      if (theiaJs) {
        spawnCmd = process.execPath;
        spawnArgs = [theiaJs, 'start', '--port', String(port), '--hostname', '0.0.0.0', '--plugins', 'local-dir:./plugins'];
        console.log(`[r1-orchestrator] Spawning REAL Theia Browser App from ${tryPath} via ${theiaJs} on ${host}:${port}`);
      } else {
        spawnCmd = theiaCli;
        spawnArgs = ['start', '--port', String(port), '--hostname', '0.0.0.0', '--plugins', 'local-dir:./plugins'];
        console.log(`[r1-orchestrator] Spawning REAL Theia Browser App from ${tryPath} via ${theiaCli} on ${host}:${port}`);
      }
      break;
    } else {
      console.warn(`[r1-orchestrator] Found ${tryPath}/lib/frontend/bundle.js but no @theia/cli — will try next candidate`);
    }
  }

  if (!useRealTheia) {
    theiaScript = path.join(repoRoot, 'r1-studio', 'scripts', 'r1-theia-dev-server.mjs');
    spawnEnv = {
      ...process.env,
      THEIA_PORT: String(port),
      THEIA_HOST: '127.0.0.1',
      PORT: String(port),
      NODE_ENV: process.env.NODE_ENV || (isDev ? 'development' : 'production'),
    };
    console.log(`[r1-orchestrator] Real Theia not built, falling back to mock dev server: ${theiaScript} on ${host}:${port}`);
    spawnCmd = process.execPath;
    spawnArgs = [theiaScript];
  }

  const child = spawn(spawnCmd, spawnArgs, {
    cwd: spawnCwd,
    env: spawnEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => process.stdout.write(`[theia] ${d}`));
  child.stderr.on('data', (d) => process.stderr.write(`[theia] ${d}`));
  child.on('exit', (code, sig) => {
    if (code !== null && code !== 0) console.error(`[r1-orchestrator] Theia exited code=${code} signal=${sig}`);
    else if (code !== null) console.log(`[r1-orchestrator] Theia exited code=${code}`);
  });
  const ok = await waitForHealth('127.0.0.1', port, 'Theia', 60000);
  if (!ok) {
    console.error(`[r1-orchestrator] Theia failed to become ready at http://127.0.0.1:${port} after 60s. Continuing — /studio will retry via proxy.`);
  }
  return child;
}

function isProductionBuildValid() {
  const buildId = path.join(repoRoot, '.next', 'BUILD_ID');
  const required = path.join(repoRoot, '.next', 'required-server-files.json');
  const prerender = path.join(repoRoot, '.next', 'prerender-manifest.json');
  try {
    if (!fs.existsSync(buildId) || !fs.existsSync(required) || !fs.existsSync(prerender)) return false;
    const id = fs.readFileSync(buildId, 'utf-8').trim();
    return id.length > 0;
  } catch { return false; }
}

/**
 * Ensure a production build exists before `next start`.
 * In `start` mode (production) Next requires `.next/BUILD_ID`. The repo
 * ships with `.next` gitignored, and `next dev` leaves a dev-only `.next`
 * (no BUILD_ID). Without this, `server.mjs` crashes with
 * "Could not find a production build".
 * We auto-run `next build` once, space-safe, and verify the result.
 */
async function ensureProductionBuild() {
  if (isDev) return true;
  if (isProductionBuildValid()) {
    try {
      const id = fs.readFileSync(path.join(repoRoot, '.next', 'BUILD_ID'), 'utf-8').trim();
      console.log(`[r1-orchestrator] Found production build ${id.slice(0, 12)} — skipping build`);
    } catch {}
    return true;
  }
  console.log('[r1-orchestrator] Production build not found or incomplete — running "next build" (this may take 1-2 minutes)...');
  const nextBin = path.join(repoRoot, 'node_modules', 'next', 'dist', 'bin', 'next');
  let buildCmd, buildArgs;
  if (fs.existsSync(nextBin)) {
    buildCmd = process.execPath;
    buildArgs = [nextBin, 'build'];
  } else {
    const isWin = process.platform === 'win32';
    const npx = isWin ? 'npx.cmd' : 'npx';
    buildCmd = npx;
    buildArgs = ['next', 'build'];
  }
  const buildEnv = { ...process.env, NODE_ENV: 'production' };
  const code = await new Promise((resolve) => {
    const child = spawn(buildCmd, buildArgs, { cwd: repoRoot, env: buildEnv, stdio: 'inherit', shell: false });
    child.on('exit', (c) => resolve(c ?? 1));
    child.on('error', (err) => {
      console.error(`[r1-orchestrator] Failed to spawn build: ${err.message}`);
      resolve(1);
    });
  });
  if (code !== 0) {
    console.error(`[r1-orchestrator] "next build" failed (code=${code}). Fix build errors above before "npm run start".`);
    return false;
  }
  if (!isProductionBuildValid()) {
    console.error('[r1-orchestrator] Build finished but .next/BUILD_ID still missing — aborting.');
    return false;
  }
  console.log('[r1-orchestrator] Production build ready.');
  return true;
}

async function main() {
  // In production (`npm run start`) we MUST have a valid .next before touching Theia/Next.
  // Auto-build is the correct architectural fix: the repo is gitignored for .next,
  // and `next dev` leaves dev artifacts that `next start` cannot use.
  if (!isDev) {
    const ok = await ensureProductionBuild();
    if (!ok) process.exit(1);
  }

  const theiaUrl = parseTheiaUrl();
  let theiaChild = null;

  if (shouldSpawnLocal(theiaUrl)) {
    const spawnUrl = theiaUrl || new URL('http://localhost:3001');
    theiaChild = await spawnTheia(spawnUrl);
  } else if (theiaUrl) {
    console.log(`[r1-orchestrator] External Theia configured: ${theiaUrl.href} — not spawning local runtime`);
  } else {
    console.log(`[r1-orchestrator] No Theia configured and not in dev — running Next.js alone`);
  }

  // Use custom server (server.mjs) which handles Next + same-origin WS proxy for terminal.
  // This ensures browser never talks directly to :3001 (internal runtime only).
  const serverScript = path.join(repoRoot, 'server.mjs');
  const useCustomServer = fs.existsSync(serverScript);
  let cmd, cmdArgs, spawnOpts;
  if (useCustomServer) {
    cmd = process.execPath;
    cmdArgs = [serverScript];
    // server.mjs reads NODE_ENV to decide dev vs production
    const serverEnv = { ...process.env, NODE_ENV: isDev ? 'development' : 'production' };
    spawnOpts = { cwd: repoRoot, env: serverEnv, stdio: 'inherit', shell: false };
    console.log(`[r1-orchestrator] Starting R1 University via custom server: ${cmd} ${cmdArgs.join(' ')} (mode=${mode}, WS same-origin)`);
  } else {
    const isWin = process.platform === 'win32';
    if (isWin) {
      cmd = 'cmd';
      cmdArgs = ['/c', 'npx', 'next', isDev ? 'dev' : 'start'];
      spawnOpts = { cwd: repoRoot, env: process.env, stdio: 'inherit', shell: false };
    } else {
      const nextBin = path.join(repoRoot, 'node_modules', '.bin', 'next');
      if (fs.existsSync(nextBin)) {
        cmd = nextBin;
        cmdArgs = isDev ? ['dev'] : ['start'];
      } else {
        cmd = 'npx';
        cmdArgs = ['next', isDev ? 'dev' : 'start'];
      }
      spawnOpts = { cwd: repoRoot, env: process.env, stdio: 'inherit', shell: false };
    }
    console.log(`[r1-orchestrator] Starting R1 University: ${cmd} ${cmdArgs.join(' ')} (mode=${mode})`);
  }

  const nextChild = spawn(cmd, cmdArgs, spawnOpts);

  // Track lifecycle so we can report failures accurately.
  // The old message "R1 University continues — /studio will show retry"
  // is only correct when *Theia* crashes but Next.js stays up. When Next.js
  // itself crashes, Theia must be torn down and the orchestrator must exit
  // non-zero — R1 University has NOT continued.
  let shuttingDown = false;
  let nextExited = false;
  let nextExitCode = null;

  const cleanup = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('\n[r1-orchestrator] Shutting down...');
    try { nextChild.kill('SIGTERM'); } catch {}
    try { theiaChild?.kill('SIGTERM'); } catch {}
    setTimeout(() => {
      try { nextChild.kill('SIGKILL'); } catch {}
      try { theiaChild?.kill('SIGKILL'); } catch {}
      process.exit(0);
    }, 3000);
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
  process.on('exit', () => {
    try { theiaChild?.kill('SIGTERM'); } catch {}
  });

  nextChild.on('exit', (code, sig) => {
    nextExited = true;
    nextExitCode = code;
    if (shuttingDown) return;
    shuttingDown = true;
    if (code === 0 || code === null) {
      console.log(`[r1-orchestrator] Next.js exited code=${code} signal=${sig} — shutting down Theia.`);
    } else {
      console.error(`[r1-orchestrator] Next.js crashed (code=${code} signal=${sig}) — shutting down. Theia will be stopped; /studio is unavailable until Next.js restarts.`);
    }
    try { theiaChild?.kill('SIGTERM'); } catch {}
    setTimeout(() => process.exit(code ?? 0), 800);
  });
  nextChild.on('error', (err) => {
    nextExited = true;
    nextExitCode = 1;
    if (shuttingDown) return;
    shuttingDown = true;
    console.error(`[r1-orchestrator] Failed to start Next.js: ${err.message}`);
    try { theiaChild?.kill('SIGTERM'); } catch {}
    process.exit(1);
  });
  theiaChild?.on('exit', (code, sig) => {
    if (shuttingDown) {
      console.log(`[r1-orchestrator] Theia stopped (code=${code} sig=${sig}) during shutdown.`);
      return;
    }
    if (nextExited) {
      if (nextExitCode !== 0 && nextExitCode !== null) {
        console.error(`[r1-orchestrator] Theia exited (code=${code} sig=${sig}) after Next.js crashed (code=${nextExitCode}) — not restarting.`);
      } else {
        console.log(`[r1-orchestrator] Theia stopped (code=${code} sig=${sig}) after Next.js exited — shutting down.`);
      }
      return;
    }
    console.warn(`[r1-orchestrator] Theia process exited (code=${code} sig=${sig}). R1 University continues — /studio will show retry until Theia restarts.`);
  });
}

main().catch((e) => {
  console.error('[r1-orchestrator] fatal', e);
  process.exit(1);
});
