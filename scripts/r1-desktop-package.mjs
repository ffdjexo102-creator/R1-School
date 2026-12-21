#!/usr/bin/env node
/**
 * R1 University Desktop — Windows packaging pipeline (NSIS Installer + Portable EXE).
 *
 *   npm run desktop:package
 *
 * 1. Locked production build of the Next.js app with `R1_STANDALONE=1`
 *    (web `npm run build` and Cloudflare `npm run build:cloudflare` remain untouched).
 * 2. Stage `.next/standalone` + `.next/static` + `public/` + `standalone-entry.cjs`
 *    + external native/dynamic packages (sharp, pdf-parse, pdfjs-dist, etc.) into
 *    `.desktop-build/server-runtime`, stripping sourcemaps, caches, types, and `.env*`.
 * 3. Enforce strict verification gates before packaging:
 *      - Zero symlinks / Windows junctions anywhere in staged runtime
 *      - Self-contained module resolution strictly inside staged runtime
 *      - Zero server secrets (`SUPABASE_SERVICE_ROLE_KEY`, `sb_secret_`, `.env*`, etc.)
 * 4. Generate desktop icon (`desktop/build/icon.ico`).
 * 5. Build BOTH Windows NSIS installer AND Portable `.exe` via electron-builder.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const buildDir = path.join(repoRoot, '.desktop-build');
const runtimeDir = path.join(buildDir, 'server-runtime');

const EXTRA_SERVER_PACKAGES = [
  'sharp',
  '@img',
  'pdf-parse',
  'pdfjs-dist',
  '@napi-rs/canvas',
  'mammoth',
  'xlsx',
  'jszip',
  '@supabase/ssr',
  '@supabase/supabase-js',
];

const SERVER_SECRET_ENV_KEYS = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_SERVICE_KEY',
  'PRESENTATION_SHARE_SECRET',
  'GEMINI_API_KEY',
  'PEXELS_API_KEY',
  'OPENAI_API_KEY',
  'RESEND_API_KEY',
  'FIREBASE_PRIVATE_KEY',
  'R1PT_SIGNING_PRIVATE_KEY_PEM',
  'R1PT_SIGNING_PRIVATE_KEY',
  'R1PT_SIGNING_PRIVATE_KEY_PATH',
  'CLOUDFLARE_API_TOKEN',
];

const PRIVATE_KEY_PEM_BLOCK_RE = /-----BEGIN\s+(?:[A-Z0-9]+\s+)*PRIVATE\s+KEY-----/i;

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

function copyDereferenced(from, to, { exclude = [] } = {}) {
  fs.cpSync(from, to, {
    recursive: true,
    force: true,
    dereference: true,
    filter: (src) => {
      const rel = path.relative(from, src);
      if (!rel) return true;
      const base = path.basename(src);
      if (/^\.env(?:\.|$)/i.test(base) || base === '.dev.vars') return false;
      if (/^r1-private\.pem$/i.test(base) || /(?:^|[/\\])R1-Keys(?:[/\\]|$)/i.test(src)) return false;
      if (base.endsWith('.map') || base.endsWith('.d.ts') || base.endsWith('.d.mts') || base.endsWith('.d.cts')) {
        return false;
      }
      const norm = rel.split(path.sep).join('/');
      if (norm === 'cache' || norm.startsWith('cache/')) return false;
      return !exclude.some((name) => norm === name || norm.startsWith(`${name}/`));
    },
  });
}

/**
 * Copy any external/dynamic packages AND their transitive dependencies from
 * root `node_modules` into `runtimeDir/node_modules` so standalone execution
 * never fails on missing dynamic/native imports or escapes outside the package.
 */
function ensureExternalPackagesStaged() {
  const rootNodeModules = path.join(repoRoot, 'node_modules');
  const targetNodeModules = path.join(runtimeDir, 'node_modules');
  fs.mkdirSync(targetNodeModules, { recursive: true });

  const visited = new Set();
  const queue = [];

  for (const name of EXTRA_SERVER_PACKAGES) {
    if (name === '@img') {
      const imgDir = path.join(rootNodeModules, '@img');
      if (fs.existsSync(imgDir)) {
        for (const sub of fs.readdirSync(imgDir)) {
          queue.push({ name: `@img/${sub}`, fromDir: path.join(imgDir, sub) });
        }
      }
    } else {
      const pkgDir = path.join(rootNodeModules, ...name.split('/'));
      if (fs.existsSync(pkgDir)) {
        queue.push({ name, fromDir: pkgDir });
      }
    }
  }

  while (queue.length > 0) {
    const { name, fromDir } = queue.shift();
    if (!name || visited.has(name) || !fs.existsSync(fromDir)) continue;
    visited.add(name);

    const destDir = path.join(targetNodeModules, ...name.split('/'));
    if (!fs.existsSync(path.join(destDir, 'package.json'))) {
      copyDereferenced(fromDir, destDir);
    }

    const pkgJsonPath = path.join(fromDir, 'package.json');
    if (!fs.existsSync(pkgJsonPath)) continue;
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
      const deps = {
        ...(pkg.dependencies || {}),
        ...(pkg.optionalDependencies || {}),
      };
      for (const depName of Object.keys(deps)) {
        if (visited.has(depName)) continue;
        // Prefer nested node_modules inside the package, then root node_modules
        const nested = path.join(fromDir, 'node_modules', ...depName.split('/'));
        const rootCandidate = path.join(rootNodeModules, ...depName.split('/'));
        const resolvedDir = fs.existsSync(nested) ? nested : fs.existsSync(rootCandidate) ? rootCandidate : null;
        if (resolvedDir) {
          queue.push({ name: depName, fromDir: resolvedDir });
        }
      }
    } catch {
      // Malformed package.json is ignored gracefully
    }
  }
}

function walkTree(dir, onEntry) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    const stat = fs.lstatSync(fullPath);
    onEntry(fullPath, stat, entry.name);
    if (stat.isDirectory()) {
      walkTree(fullPath, onEntry);
    }
  }
}

function cleanAndVerifyRuntime() {
  const realRuntimeDir = fs.realpathSync(runtimeDir);
  const removedFiles = [];
  const symlinks = [];
  const secretHits = [];

  const envSecretValues = SERVER_SECRET_ENV_KEYS
    .map((key) => ({ key, value: (process.env[key] || '').trim() }))
    .filter(({ value }) => value.length >= 8);

  const scrub = (dir, scanSecrets) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      const stat = fs.lstatSync(fullPath);
      if (stat.isSymbolicLink()) {
        symlinks.push(path.relative(repoRoot, fullPath));
        continue;
      }
      if (stat.isDirectory()) {
        if (entry.name === 'cache' && path.basename(dir) === '.next') {
          fs.rmSync(fullPath, { recursive: true, force: true });
          removedFiles.push(path.relative(runtimeDir, fullPath));
          continue;
        }
        scrub(fullPath, scanSecrets);
        continue;
      }
      if (/^\.env(?:\.|$)/i.test(entry.name) || entry.name === '.dev.vars') {
        fs.rmSync(fullPath, { force: true });
        removedFiles.push(path.relative(runtimeDir, fullPath));
        continue;
      }
      if (/^r1-private\.pem$/i.test(entry.name)) {
        secretHits.push(`private signing key file forbidden in desktop bundle: ${path.relative(repoRoot, fullPath)}`);
        continue;
      }
      if (!scanSecrets) continue;
      if (/\.(?:png|jpe?g|webp|gif|ico|woff2?|ttf|wasm|node|mp4|webm|zip|glb|r1pt)$/i.test(entry.name)) continue;
      try {
        const content = fs.readFileSync(fullPath);
        const utf8 = content.toString('utf8');
        if (PRIVATE_KEY_PEM_BLOCK_RE.test(utf8)) {
          secretHits.push(`PRIVATE KEY PEM block detected in ${path.relative(repoRoot, fullPath)}`);
        }
        if (/sb_secret_[A-Za-z0-9_-]{8,}/.test(utf8)) {
          secretHits.push(`sb_secret_ token in ${path.relative(repoRoot, fullPath)}`);
        }
        if (/SUPABASE_SERVICE_ROLE_KEY\s*[:=]\s*["']?(?:eyJ[A-Za-z0-9_-]{10,}|sb_secret_[A-Za-z0-9_-]{8,})/i.test(utf8)) {
          secretHits.push(`inline SUPABASE_SERVICE_ROLE_KEY value in ${path.relative(repoRoot, fullPath)}`);
        }
        for (const { key, value } of envSecretValues) {
          if (content.includes(Buffer.from(value))) {
            secretHits.push(`${key} value leaked in ${path.relative(repoRoot, fullPath)}`);
          }
        }
      } catch {
        // Ignore unreadable binary blobs
      }
    }
  };

  scrub(runtimeDir, true);
  scrub(path.join(repoRoot, 'desktop'), true);

  if (symlinks.length > 0) {
    throw new Error(`Staging failed: found non-dereferenced symlinks: ${symlinks.join(', ')}`);
  }
  if (secretHits.length > 0) {
    throw new Error(`ABORTED — server secret detected in desktop bundle: ${secretHits.join('; ')}`);
  }

  // Self-contained module resolution verification (must resolve inside runtimeDir)
  const runtimeRequire = createRequire(path.join(runtimeDir, 'package.json'));
  for (const mod of ['next', '@supabase/ssr', 'sharp']) {
    const resolved = fs.realpathSync(runtimeRequire.resolve(mod));
    if (!resolved.toLowerCase().startsWith(realRuntimeDir.toLowerCase() + path.sep)) {
      throw new Error(`Self-containment check failed: "${mod}" resolved outside staged runtime (${resolved})`);
    }
  }

  console.log(
    `[desktop-package] verification passed: 0 symlinks, 0 secrets, self-contained modules OK` +
      (removedFiles.length ? ` (cleaned ${removedFiles.length} unwanted entries)` : '')
  );
}

async function stageServerRuntime() {
  const standaloneDir = path.join(repoRoot, '.next', 'standalone');
  if (!fs.existsSync(path.join(standaloneDir, 'server.js'))) {
    throw new Error(
      'Missing .next/standalone/server.js — rebuild without R1_SKIP_BUILD=1 so R1_STANDALONE=1 generates standalone output.'
    );
  }

  console.log('[desktop-package] staging Next.js standalone runtime…');
  fs.rmSync(runtimeDir, { recursive: true, force: true });
  fs.mkdirSync(runtimeDir, { recursive: true });

  copyDereferenced(standaloneDir, runtimeDir, { exclude: ['.desktop-build', '.desktop-dist', 'desktop'] });
  copyDereferenced(path.join(repoRoot, '.next', 'static'), path.join(runtimeDir, '.next', 'static'));
  copyDereferenced(path.join(repoRoot, 'public'), path.join(runtimeDir, 'public'), {
    exclude: process.env.R1_DESKTOP_EXCLUDE_SIMS === '1' ? ['phet', 'r1sims'] : [],
  });

  // Ensure external/native server packages & dependencies are present inside runtimeDir/node_modules
  ensureExternalPackagesStaged();

  // Standalone wrapper entry + optional diagnostic helpers
  fs.copyFileSync(
    path.join(repoRoot, 'desktop', 'standalone-entry.cjs'),
    path.join(runtimeDir, 'standalone-entry.cjs')
  );
  fs.copyFileSync(path.join(repoRoot, 'server.mjs'), path.join(runtimeDir, 'server.mjs'));
  fs.mkdirSync(path.join(runtimeDir, 'scripts'), { recursive: true });
  for (const name of ['r1-bind-host.mjs', 'r1-server-diagnostics.mjs']) {
    fs.copyFileSync(path.join(repoRoot, 'scripts', name), path.join(runtimeDir, 'scripts', name));
  }

  cleanAndVerifyRuntime();
  console.log('[desktop-package] server runtime staged at .desktop-build/server-runtime');
}

function resolveElectronBuilderCli() {
  const pkgPath = path.join(repoRoot, 'node_modules', 'electron-builder', 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin['electron-builder'];
  return path.join(repoRoot, 'node_modules', 'electron-builder', bin);
}

async function main() {
  // 1. Standalone production build (web `npm run build` does NOT set R1_STANDALONE).
  if (process.env.R1_SKIP_BUILD === '1') {
    console.log('[desktop-package] R1_SKIP_BUILD=1 — reusing existing .next/standalone build');
  } else {
    console.log('[desktop-package] running locked production build (R1_STANDALONE=1)…');
    await run(process.execPath, [path.join(repoRoot, 'scripts', 'r1-build.mjs')], {
      env: { R1_STANDALONE: '1' },
    });
  }

  // 2. Stage standalone server runtime + verify isolation & secrets.
  if (
    process.env.R1_SKIP_STAGE === '1' &&
    fs.existsSync(path.join(runtimeDir, 'standalone-entry.cjs')) &&
    fs.existsSync(path.join(runtimeDir, 'server.js'))
  ) {
    console.log('[desktop-package] R1_SKIP_STAGE=1 — reusing staged runtime');
    cleanAndVerifyRuntime();
  } else {
    await stageServerRuntime();
  }

  // 3. Icon.
  console.log('[desktop-package] generating desktop icon…');
  await run(process.execPath, [path.join(repoRoot, 'scripts', 'r1-desktop-icon.mjs')]);

  // 4. Package NSIS Installer AND Portable EXE (x64).
  console.log('[desktop-package] running electron-builder (nsis + portable x64)…');
  const cli = resolveElectronBuilderCli();
  await run(process.execPath, [
    cli,
    '--config',
    'desktop/electron-builder.yml',
    '--win',
    'nsis',
    'portable',
    '--x64',
  ]);

  const appPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
  const nsisArtifact = path.join(repoRoot, '.desktop-dist', `R1-University-Setup-${appPkg.version}.exe`);
  const portableArtifact = path.join(repoRoot, '.desktop-dist', `R1-University-Portable-${appPkg.version}.exe`);
  const missing = [];

  for (const [label, file] of [
    ['NSIS Installer', nsisArtifact],
    ['Portable EXE', portableArtifact],
  ]) {
    if (fs.existsSync(file)) {
      const mb = (fs.statSync(file).size / (1024 * 1024)).toFixed(1);
      console.log(`[desktop-package] ${label}: ${file} (${mb} MB)`);
    } else {
      missing.push(`${label} (${file})`);
    }
  }

  if (missing.length > 0) {
    throw new Error(`Expected output artifacts were not created: ${missing.join(', ')}`);
  }
}

main().catch((err) => {
  console.error('[desktop-package] failed:', err?.message || err);
  process.exit(1);
});
