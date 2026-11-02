#!/usr/bin/env node
/**
 * R1 University Desktop — Windows packaging pipeline.
 *
 *   npm run desktop:package
 *
 * 1. Locked production build of the Next.js app (reuses scripts/r1-build.mjs
 *    — same build the web deployment uses, same integrity verification).
 * 2. Stage the server runtime into .desktop-build/server-runtime:
 *      - production dependency tree via `npm ci --omit=dev` (fresh, lockfile-
 *        exact, platform-correct optional deps like sharp)
 *      - the `.next` output, `public/` assets, `server.mjs` and the two
 *        helper scripts it imports
 *    R1_DESKTOP_EXCLUDE_SIMS=1 skips public/phet + public/r1sims (~330 MB)
 *    for a thin build — PhET simulations will NOT work in that variant.
 * 3. Ensure desktop/build/icon.ico (generated from public/logo.png).
 * 4. Run electron-builder (NSIS x64) with desktop/electron-builder.yml.
 *
 * No code signing: the artifact is self-signed-less by default. Windows
 * SmartScreen will warn on first run until the binary is signed with a
 * real certificate — see docs/DESKTOP_ELECTRON.md.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const buildDir = path.join(repoRoot, '.desktop-build');
const runtimeDir = path.join(buildDir, 'server-runtime');

const isWin = process.platform === 'win32';

function run(cmd, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd: options.cwd || repoRoot,
      stdio: 'inherit',
      shell: options.shell ?? false,
      env: options.env ? { ...process.env, ...options.env } : process.env,
    });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(' ')} exited with code ${code}`));
    });
    child.on('error', reject);
  });
}

function copyAll(from, to, { exclude = [] } = {}) {
  fs.cpSync(from, to, {
    recursive: true,
    force: true,
    filter: (src) => {
      const rel = path.relative(from, src);
      if (!rel) return true;
      return !exclude.some((name) => rel === name || rel.startsWith(`${name}${path.sep}`));
    },
  });
}

async function stageServerRuntime() {
  console.log('[desktop-package] staging server runtime…');
  fs.rmSync(runtimeDir, { recursive: true, force: true });
  fs.mkdirSync(runtimeDir, { recursive: true });

  // Deterministic production dependency tree from the same lockfile.
  for (const file of ['package.json', 'package-lock.json']) {
    fs.copyFileSync(path.join(repoRoot, file), path.join(runtimeDir, file));
  }
  // `npm` is resolved through the shell because the project does not depend
  // on the npm package itself (it ships with the Node runtime). The command
  // is a single static string (DEP0190-safe).
  await run('npm ci --omit=dev --no-audit --no-fund', [], { cwd: runtimeDir, shell: true });

  // Application artifacts.
  copyAll(path.join(repoRoot, '.next'), path.join(runtimeDir, '.next'));
  copyAll(path.join(repoRoot, 'public'), path.join(runtimeDir, 'public'), {
    exclude: process.env.R1_DESKTOP_EXCLUDE_SIMS === '1' ? ['phet', 'r1sims'] : [],
  });
  fs.copyFileSync(path.join(repoRoot, 'server.mjs'), path.join(runtimeDir, 'server.mjs'));
  fs.copyFileSync(path.join(repoRoot, 'scripts', 'r1-bind-host.mjs'), path.join(runtimeDir, 'r1-bind-host.mjs'));
  fs.copyFileSync(path.join(repoRoot, 'scripts', 'r1-server-diagnostics.mjs'), path.join(runtimeDir, 'r1-server-diagnostics.mjs'));

  // server.mjs imports its helpers from ./scripts — keep the same layout.
  fs.mkdirSync(path.join(runtimeDir, 'scripts'), { recursive: true });
  for (const name of ['r1-bind-host.mjs', 'r1-server-diagnostics.mjs']) {
    fs.copyFileSync(path.join(runtimeDir, name), path.join(runtimeDir, 'scripts', name));
    fs.rmSync(path.join(runtimeDir, name));
  }

  console.log('[desktop-package] server runtime staged at .desktop-build/server-runtime');
}

function resolveElectronBuilderCli() {
  const pkgPath = path.join(repoRoot, 'node_modules', 'electron-builder', 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin['electron-builder'];
  return path.join(repoRoot, 'node_modules', 'electron-builder', bin);
}

async function main() {
  // 1. Production build (skippable when R1_SKIP_BUILD=1 and a valid build exists).
  if (process.env.R1_SKIP_BUILD === '1') {
    console.log('[desktop-package] R1_SKIP_BUILD=1 — reusing the existing production build');
  } else {
    console.log('[desktop-package] running the locked production build…');
    await run(process.execPath, [path.join(repoRoot, 'scripts', 'r1-build.mjs')]);
  }

  // 2. Stage the server runtime (skippable with R1_SKIP_STAGE=1 when
  //    .desktop-build/server-runtime is already up to date).
  if (process.env.R1_SKIP_STAGE === '1' && fs.existsSync(path.join(runtimeDir, 'server.mjs'))) {
    console.log('[desktop-package] R1_SKIP_STAGE=1 — reusing the staged server runtime');
  } else {
    await stageServerRuntime();
  }

  // 3. Icon.
  console.log('[desktop-package] generating desktop icon…');
  await run(process.execPath, [path.join(repoRoot, 'scripts', 'r1-desktop-icon.mjs')]);

  // 4. Package.
  console.log('[desktop-package] running electron-builder…');
  const cli = resolveElectronBuilderCli();
  await run(process.execPath, [cli, '--config', 'desktop/electron-builder.yml', '--win', 'nsis', '--x64']);

  const appPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
  const artifact = path.join(repoRoot, '.desktop-dist', `R1-University-Setup-${appPkg.version}.exe`);
  if (fs.existsSync(artifact)) {
    const mb = (fs.statSync(artifact).size / (1024 * 1024)).toFixed(1);
    console.log(`\n[desktop-package] done: ${artifact} (${mb} MB)`);
  } else {
    console.log('\n[desktop-package] done — see .desktop-dist/ for the artifact');
  }
}

main().catch((err) => {
  console.error('[desktop-package] failed:', err?.message || err);
  process.exit(1);
});
