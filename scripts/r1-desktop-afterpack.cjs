#!/usr/bin/env node
/**
 * electron-builder afterPack hook — ships the Next.js server runtime.
 *
 * Copies .desktop-build/server-runtime (staged by r1-desktop-package.mjs)
 * into <appOutDir>/resources/r1-server. Runs AFTER electron-builder has
 * assembled the app directory and BEFORE the NSIS target is packed, so the
 * installer contains the runtime verbatim.
 *
 * Why this hook exists: electron-builder's extraResources copier silently
 * excludes `node_modules` directories from the copied tree (it treats
 * node_modules as its own concern). The staged runtime DEPENDS on its
 * node_modules — without it the packaged server walks up the directory tree
 * and either fails (`Cannot find module 'next'`) or, on the build machine,
 * silently resolves the REPO's copy. fs.cpSync applies no such filter.
 */

const fs = require('node:fs');
const path = require('node:path');

exports.default = async function afterPack(context) {
  const repoRoot = path.resolve(__dirname, '..');
  const staged = path.join(repoRoot, '.desktop-build', 'server-runtime');
  const target = path.join(context.appOutDir, 'resources', 'r1-server');

  if (!fs.existsSync(path.join(staged, 'server.mjs'))) {
    throw new Error(`[r1-afterpack] staged runtime missing at ${staged} — run the packaging pipeline (npm run desktop:package)`);
  }

  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.cpSync(staged, target, { recursive: true, force: true });

  const count = fs.readdirSync(target).length;
  console.log(`[r1-afterpack] copied server runtime (${count} top-level entries) → ${target}`);
};
