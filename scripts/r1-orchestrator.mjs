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
import {
  acquireBuildLock,
  isDistBuildValid,
  lockPath,
  prodDistDir,
  releaseBuildLock,
  verifyWebpackRuntimeChunks,
} from './r1-build-lock.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const mode = process.argv[2] || 'dev'; // 'dev' | 'start'
const isDev = mode === 'dev';

function isProductionBuildValid() {
  // Production output lives in `.next` (dev uses `.next-dev` since the
  // build-directory isolation fix). A dev-polluted or torn `.next` — e.g.
  // `static/development` present, unhashed-only chunks, or a
  // `webpack-runtime.js` referencing `./<id>.js` files that were never
  // flushed because another writer touched `.next` mid-build — is invalid
  // and must trigger a locked rebuild, never a server start.
  return isDistBuildValid(prodDistDir(repoRoot));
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
  const distDir = prodDistDir(repoRoot);
  if (isProductionBuildValid()) {
    try {
      const id = fs.readFileSync(path.join(distDir, 'BUILD_ID'), 'utf-8').trim();
      console.log(`[r1-orchestrator] Found production build ${id.slice(0, 12)} — skipping build`);
    } catch {}
    return true;
  }
  // Exclusive build lock: never run `next build` while another build holds
  // `.next`. Concurrent writers are the root cause of torn output where
  // `server/webpack-runtime.js` references `./<id>.js` chunks that do not
  // exist (`Cannot find module './1682.js'`). Wait for an in-flight build,
  // then re-check — it may have produced the valid build we need.
  console.log('[r1-orchestrator] Production build not found or incomplete — acquiring build lock...');
  const locked = await acquireBuildLock(repoRoot, { waitMs: 10 * 60 * 1000, pollMs: 1000 });
  if (!locked) {
    console.error(
      `[r1-orchestrator] Another build holds the lock (${lockPath(repoRoot)}). ` +
        'Refusing to build concurrently to avoid a corrupted .next — retry once that build finishes.'
    );
    return false;
  }
  try {
    if (isProductionBuildValid()) {
      try {
        const id = fs.readFileSync(path.join(distDir, 'BUILD_ID'), 'utf-8').trim();
        console.log(`[r1-orchestrator] Found production build ${id.slice(0, 12)} after lock wait — skipping build`);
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
    // Keep R1_DIST_DIR so the child build resolves the same distDir verified below.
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
      const check = verifyWebpackRuntimeChunks(distDir);
      console.error(
        '[r1-orchestrator] Build finished but production output failed integrity verification' +
          (check.missing.length > 0 ? ` (missing server chunks: ${check.missing.join(', ')})` : ' (.next/BUILD_ID still missing)') +
          ' — aborting instead of starting on a corrupted build.'
      );
      return false;
    }
    console.log('[r1-orchestrator] Production build ready.');
    return true;
  } finally {
    releaseBuildLock(repoRoot);
  }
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
