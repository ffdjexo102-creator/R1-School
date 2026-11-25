#!/usr/bin/env node
/**
 * R1 University production-build guard.
 *
 * Shared helpers for `scripts/r1-build.mjs` and `scripts/r1-orchestrator.mjs`:
 *  - exclusive build lock (`.next-build.lock`) so two `next build`
 *    invocations can never write to `.next` at the same time;
 *  - production-build integrity check supporting both Next.js 16 Turbopack
 *    artifacts (`BUILD_ID`, `routes-manifest.json`, `server/app-paths-manifest.json`)
 *    and `--webpack` builds (`webpack-runtime.js` chunk existence) so a
 *    torn/hybrid `.next` is never mistaken for a valid build.
 */

import fs from 'node:fs';
import path from 'node:path';

export function prodDistDir(repoRoot) {
  return process.env.R1_DIST_DIR || path.join(repoRoot, '.next');
}

export function lockPath(repoRoot) {
  return path.join(repoRoot, '.next-build.lock');
}

/**
 * True when `pid` currently exists. `EPERM` means the process exists but
 * cannot be signalled (different owner) — still alive, so the lock is NOT
 * stale. Any other error (`ESRCH`, invalid pid, …) means it is gone.
 */
function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

/**
 * Read and classify an existing lock file.
 * Returns `{ pid, startedAt }` or `null` when unparseable.
 */
function readLock(lockFile) {
  try {
    const raw = fs.readFileSync(lockFile, 'utf-8');
    const parsed = JSON.parse(raw);
    if (typeof parsed?.pid === 'number' && parsed.pid > 0) return parsed;
    return null;
  } catch {
    return null;
  }
}

/** Lock is stale when its owner PID is gone or it is older than `maxAgeMs`. */
export function isLockStale(lockFile, maxAgeMs = 30 * 60 * 1000) {
  const info = readLock(lockFile);
  if (!info) return true;
  try {
    const stat = fs.statSync(lockFile);
    if (Date.now() - stat.mtimeMs > maxAgeMs) return true;
  } catch {
    return true;
  }
  return !pidAlive(info.pid);
}

/**
 * Acquire the exclusive build lock.
 * - Uses atomic `wx` file creation: only one process can win.
 * - A stale lock (dead owner or >30min old) is removed and retried once.
 * - When `waitMs > 0`, polls until the lock frees or the timeout elapses.
 * Returns `true` when the lock is held by this process.
 */
export async function acquireBuildLock(repoRoot, { waitMs = 0, pollMs = 1000 } = {}) {
  const lockFile = lockPath(repoRoot);
  const payload = JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() });
  const deadline = Date.now() + waitMs;
  let removedStale = false;
  for (;;) {
    try {
      fs.writeFileSync(lockFile, payload, { flag: 'wx' });
      return true;
    } catch (err) {
      if (err?.code !== 'EEXIST') throw err;
      if (!removedStale && isLockStale(lockFile)) {
        try {
          fs.rmSync(lockFile, { force: true });
        } catch {}
        removedStale = true;
        continue;
      }
      if (Date.now() >= deadline) return false;
      await new Promise((r) => setTimeout(r, pollMs));
    }
  }
}

export function releaseBuildLock(repoRoot) {
  try {
    const info = readLock(lockPath(repoRoot));
    // Only the owner removes the lock; a new owner's lock is never deleted.
    if (info && info.pid !== process.pid) return;
    fs.rmSync(lockPath(repoRoot), { force: true });
  } catch {}
}

/**
 * Verify that every server chunk referenced by
 * `<distDir>/server/webpack-runtime.js` exists on disk.
 * Handles both webpack-runtime formats:
 *  - legacy/static: `require("./1682.js")` at the server root;
 *  - current/dynamic (Next 14): `require("./chunks/"+t.u(o))`, in which case
 *    `<distDir>/server/chunks/` must exist and be non-empty.
 * Returns `{ ok, missing }`.
 */
export function verifyWebpackRuntimeChunks(distDir) {
  const runtime = path.join(distDir, 'server', 'webpack-runtime.js');
  if (!fs.existsSync(runtime)) return { ok: false, missing: ['webpack-runtime.js'] };
  let src = '';
  try {
    src = fs.readFileSync(runtime, 'utf-8');
  } catch {
    return { ok: false, missing: ['webpack-runtime.js(unreadable)'] };
  }
  const missing = [];
  // Legacy static references: require("./<id>.js").
  const refs = new Set();
  const re = /require\(["']\.\/(\d+\.js)["']\)/g;
  let m;
  while ((m = re.exec(src)) !== null) refs.add(m[1]);
  for (const f of refs) {
    if (!fs.existsSync(path.join(distDir, 'server', f))) missing.push(f);
  }
  // Current dynamic format: require("./chunks/"+...).
  if (/require\(["']\.\/chunks\/["']\s*\+/.test(src)) {
    const chunksDir = path.join(distDir, 'server', 'chunks');
    let chunkFiles = [];
    try {
      chunkFiles = fs.readdirSync(chunksDir).filter((f) => f.endsWith('.js'));
    } catch {}
    if (chunkFiles.length === 0) missing.push('server/chunks/*.js');
  }
  return { ok: missing.length === 0, missing };
}

function hasValidJsonObject(filePath) {
  try {
    if (!fs.existsSync(filePath)) return false;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);
  } catch {
    return false;
  }
}

/**
 * Full production-build integrity check for `<distDir>`:
 *  1. Core Next.js 16 / Turbopack manifests: non-empty `BUILD_ID`,
 *     valid `routes-manifest.json`, and valid `server/app-paths-manifest.json`.
 *  2. No dev contamination (`static/development`, or legacy unhashed-only
 *     webpack client chunks).
 *  3. Bundler-aware runtime check: if `server/webpack-runtime.js` exists
 *     (`--webpack` builds), validate referenced server chunks; otherwise treat
 *     it as a Next.js 16 Turbopack build verified via its manifests.
 * Returns `{ ok, missing, bundler }`.
 */
export function verifyProductionBuild(distDir) {
  const missing = [];
  const buildIdPath = path.join(distDir, 'BUILD_ID');
  try {
    if (!fs.existsSync(buildIdPath) || fs.readFileSync(buildIdPath, 'utf-8').trim().length === 0) {
      missing.push('BUILD_ID');
    }
  } catch {
    missing.push('BUILD_ID');
  }

  if (!hasValidJsonObject(path.join(distDir, 'routes-manifest.json'))) {
    missing.push('routes-manifest.json');
  }
  if (!hasValidJsonObject(path.join(distDir, 'server', 'app-paths-manifest.json'))) {
    missing.push('server/app-paths-manifest.json');
  }

  const devStatic = path.join(distDir, 'static', 'development');
  if (fs.existsSync(devStatic)) {
    missing.push('static/development (dev contamination)');
  }

  try {
    const chunksDir = path.join(distDir, 'static', 'chunks');
    if (fs.existsSync(chunksDir)) {
      const files = fs.readdirSync(chunksDir);
      const hasHashed = files.some((f) => /-[a-f0-9]{8,}\.js$/.test(f));
      const hasUnhashedMain = files.includes('main-app.js') && files.includes('webpack.js');
      if (hasUnhashedMain && !hasHashed) {
        missing.push('static/chunks (unhashed dev contamination)');
      }
    }
  } catch {}

  const hasWebpackRuntime = fs.existsSync(path.join(distDir, 'server', 'webpack-runtime.js'));
  const bundler = hasWebpackRuntime ? 'webpack' : 'turbopack';
  if (hasWebpackRuntime) {
    const rt = verifyWebpackRuntimeChunks(distDir);
    if (!rt.ok) {
      missing.push(...rt.missing);
    }
  }

  return { ok: missing.length === 0, missing, bundler };
}

/**
 * Boolean wrapper around `verifyProductionBuild(distDir)` for build guards.
 */
export function isDistBuildValid(distDir) {
  try {
    return verifyProductionBuild(distDir).ok;
  } catch {
    return false;
  }
}
