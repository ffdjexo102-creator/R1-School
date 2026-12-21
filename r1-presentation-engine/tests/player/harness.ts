import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { buildPlayerCspHeader, buildPlayerMetaCsp } from '@r1/security';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(THIS_DIR, '../..');
const PLAYER_ENTRY = path.join(ENGINE_ROOT, 'packages/player/src/browser-entry.ts');
const FONTS_DIR = path.join(ENGINE_ROOT, 'packages/player/src/fonts');

export const CHROMIUM_EXECUTABLE =
  'C:\\Users\\ezeze\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe';

export interface PlayerTestServer {
  baseUrl: string;
  close: () => Promise<void>;
}

/**
 * Bundles `@r1/player` via esbuild and serves it on an ephemeral localhost port
 * with the locked Zero-Trust CSP header and bundled SIL OFL 1.1 WOFF2 fonts.
 */
export async function startPlayerTestServer(): Promise<PlayerTestServer> {
  const built = await esbuild.build({
    entryPoints: [PLAYER_ENTRY],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2022'],
    write: false,
    logLevel: 'silent',
    alias: {
      '@r1/contracts': path.join(ENGINE_ROOT, 'packages/contracts/src/index.ts'),
      '@r1/security/svg-sanitizer': path.join(ENGINE_ROOT, 'packages/security/src/svg-sanitizer.ts'),
      '@r1/security/csp': path.join(ENGINE_ROOT, 'packages/security/src/csp.ts'),
      '@r1/security': path.join(ENGINE_ROOT, 'packages/security/src/index.ts'),
    },
  });

  const bundleJs = built.outputFiles[0]?.text ?? '';
  const cspHeader = buildPlayerCspHeader();
  const cspMeta = buildPlayerMetaCsp();

  const htmlPage = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <meta http-equiv="Content-Security-Policy" content="${cspMeta}" />
    <title>R1 Player v3.2.1 Test Harness</title>
    <style>html,body,#app{margin:0;padding:0;width:100%;height:100%;background:#FAF8F5;}</style>
  </head>
  <body>
    <div id="app"></div>
    <script src="/player.js"></script>
  </body>
</html>`;

  const server = http.createServer((req, res) => {
    const reqUrl = (req.url ?? '/').split('?')[0] ?? '/';
    res.setHeader('Content-Security-Policy', cspHeader);

    if (reqUrl === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (reqUrl === '/' || reqUrl === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(htmlPage);
      return;
    }

    if (reqUrl === '/player.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(bundleJs);
      return;
    }

    if (reqUrl.startsWith('/fonts/')) {
      const rel = reqUrl.slice('/fonts/'.length);
      const safePath = path.normalize(path.join(FONTS_DIR, rel));
      if (!safePath.startsWith(FONTS_DIR) || !fs.existsSync(safePath)) {
        res.writeHead(404);
        res.end('Font not found');
        return;
      }
      const ext = path.extname(safePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': ext === '.woff2' ? 'font/woff2' : 'text/plain; charset=utf-8',
      });
      fs.createReadStream(safePath).pipe(res);
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
