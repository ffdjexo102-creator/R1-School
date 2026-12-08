#!/usr/bin/env node
/**
 * electron-builder afterPack hook — ships the standalone Next.js runtime.
 *
 * Copies .desktop-build/server-runtime (staged by scripts/r1-desktop-package.mjs)
 * into <appOutDir>/resources/r1-server. Runs AFTER electron-builder assembles
 * the app directory and BEFORE both NSIS and Portable targets are packed.
 *
 * Why fs.cpSync with dereference:true: electron-builder's extraResources strips
 * node_modules trees, and Next.js standalone outputs on Windows can include
 * junctions/symlinks that break relocatability.
 */

const fs = require('node:fs');
const path = require('node:path');

exports.default = async function afterPack(context) {
  const repoRoot = path.resolve(__dirname, '..');
  const staged = path.join(repoRoot, '.desktop-build', 'server-runtime');
  const target = path.join(context.appOutDir, 'resources', 'r1-server');

  if (
    !fs.existsSync(path.join(staged, 'standalone-entry.cjs')) ||
    !fs.existsSync(path.join(staged, 'server.js'))
  ) {
    throw new Error(
      `[r1-afterpack] staged standalone runtime missing at ${staged} — run npm run desktop:package`
    );
  }

  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.cpSync(staged, target, { recursive: true, force: true, dereference: true });

  const count = fs.readdirSync(target).length;
  console.log(`[r1-afterpack] copied standalone runtime (${count} top-level entries) -> ${target}`);
};
