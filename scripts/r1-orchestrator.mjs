#!/usr/bin/env node
/**
 * R1 University orchestrator.
 *
 * `npm run dev` / `npm run start` entry point. Launches the Next.js
 * application via the custom server (server.mjs).
 *
 * The legacy Eclipse Theia sidecar orchestration was retired: Work Mode
 * lives inside the Assistant and uses the OpenCode engine via /api/faat/*,
 * so there is no separate IDE runtime to spawn or health-check.
 *
 * Normal startup:
 *   npm run dev   -> `node server.mjs` (development)
 *   npm run start -> ensure production build, then `node server.mjs` (production)
 */

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const mode = process.argv[2] || 'dev'; // 'dev' | 'start'
const isDev = mode === 'dev';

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
  // In production (`npm run start`) we MUST have a valid .next before starting.
  if (!isDev) {
    const ok = await ensureProductionBuild();
    if (!ok) process.exit(1);
  }

  // Use custom server (server.mjs) which serves the Next.js application.
  const serverScript = path.join(repoRoot, 'server.mjs');
  const useCustomServer = fs.existsSync(serverScript);
  let cmd, cmdArgs, spawnOpts;
  if (useCustomServer) {
    cmd = process.execPath;
    cmdArgs = [serverScript];
    // server.mjs reads NODE_ENV to decide dev vs production
    const serverEnv = { ...process.env, NODE_ENV: isDev ? 'development' : 'production' };
    spawnOpts = { cwd: repoRoot, env: serverEnv, stdio: 'inherit', shell: false };
    console.log(`[r1-orchestrator] Starting R1 University via custom server: ${cmd} ${cmdArgs.join(' ')} (mode=${mode})`);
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

  let shuttingDown = false;

  const cleanup = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('\n[r1-orchestrator] Shutting down...');
    try { nextChild.kill('SIGTERM'); } catch {}
    setTimeout(() => {
      try { nextChild.kill('SIGKILL'); } catch {}
      process.exit(0);
    }, 3000);
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);

  nextChild.on('exit', (code, sig) => {
    if (shuttingDown) return;
    shuttingDown = true;
    if (code === 0 || code === null) {
      console.log(`[r1-orchestrator] Next.js exited code=${code} signal=${sig}.`);
    } else {
      console.error(`[r1-orchestrator] Next.js crashed (code=${code} signal=${sig}).`);
    }
    setTimeout(() => process.exit(code ?? 0), 800);
  });
  nextChild.on('error', (err) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.error(`[r1-orchestrator] Failed to start Next.js: ${err.message}`);
    process.exit(1);
  });
}

main().catch((e) => {
  console.error('[r1-orchestrator] fatal', e);
  process.exit(1);
});
