import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const repoRoot = process.cwd();
const entry = path.join(repoRoot, 'scripts', 'build-muscles-r1pt.ts');

const built = await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  tsconfig: path.join(repoRoot, 'tsconfig.json'),
  external: ['esbuild', 'jszip', 'zod'],
  write: false,
});

const code = built.outputFiles[0].text;
const mod = { exports: {} };
const req = createRequire(import.meta.url);
const fn = new Function('require', 'module', 'exports', '__filename', '__dirname', code);
fn(req, mod, mod.exports, entry, path.dirname(entry));
