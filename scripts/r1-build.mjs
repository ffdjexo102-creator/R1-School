#!/usr/bin/env node
/**
 * R1 University locked production build.
 *
 * `npm run build` entry point. Acquires the exclusive `.next-build.lock`
 * before running `next build` so concurrent builds (manual `npm run build`
 * + orchestrator auto-build, or two `npm run start` racing) can never write
 * to `.next` at the same time and leave `webpack-runtime.js` referencing
 * chunk files that were never flushed (`Cannot find module './1682.js'`).
 *
 * After the build, verifies chunk integrity: every `./<id>.js` required by
 * `.next/server/webpack-runtime.js` must exist in `.next/server`.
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

async function main() {
  const distDir = prodDistDir(repoRoot);
  const ok = await acquireBuildLock(repoRoot, { waitMs: 0 });
  if (!ok) {
    console.error(
      `[r1-build] Another production build is already running (lock: ${lockPath(repoRoot)}). ` +
        'Wait for it to finish or remove a stale lock — refusing to build concurrently to avoid a corrupted .next.'
    );
    process.exit(1);
  }
  let buildCode = 1;
  try {
    console.log(`[r1-build] Building production bundle into ${path.basename(distDir)} (lock acquired)...`);
    const nextBin = path.join(repoRoot, 'node_modules', 'next', 'dist', 'bin', 'next');
    let buildCmd;
    let buildArgs;
    if (fs.existsSync(nextBin)) {
      buildCmd = process.execPath;
      // Next 16 defaults to Turbopack, but R1's integrity guard and the
      // OpenNext adapter are validated against the Webpack server output.
      buildArgs = [nextBin, 'build', '--webpack'];
    } else {
      const isWin = process.platform === 'win32';
      buildCmd = isWin ? 'npx.cmd' : 'npx';
      buildArgs = ['next', 'build', '--webpack'];
    }
    // Keep R1_DIST_DIR in the environment so the child `next build` resolves
    // the exact same distDir that is verified below.
    const buildEnv = { ...process.env, NODE_ENV: 'production' };
    buildCode = await new Promise((resolve) => {
      const child = spawn(buildCmd, buildArgs, { cwd: repoRoot, env: buildEnv, stdio: 'inherit', shell: false });
      child.on('exit', (c) => resolve(c ?? 1));
      child.on('error', (err) => {
        console.error(`[r1-build] Failed to spawn build: ${err.message}`);
        resolve(1);
      });
    });
    if (buildCode !== 0) {
      console.error(`[r1-build] "next build" failed (code=${buildCode}).`);
      process.exit(buildCode);
    }
    if (!isDistBuildValid(distDir)) {
      const check = verifyWebpackRuntimeChunks(distDir);
      console.error(
        '[r1-build] Build finished but production output failed integrity verification. ' +
          (check.missing.length > 0 ? `Missing server chunks: ${check.missing.join(', ')}. ` : '') +
          'The output directory may have been touched by another process during the build — investigate before starting.'
      );
      process.exit(1);
    }
    console.log('[r1-build] Production build ready and integrity-verified.');
  } finally {
    releaseBuildLock(repoRoot);
  }
}

main().catch((e) => {
  console.error('[r1-build] fatal', e);
  try {
    releaseBuildLock(repoRoot);
  } catch {}
  process.exit(1);
});
