// QA helper: bundle once and render a list of still frames of R1AppleFilm.
// Usage: node scripts/r1-film-stills.mjs 150,700,1250 [outDir]
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import { enableTailwind } from '@remotion/tailwind';

const frames = (process.argv[2] ?? '0').split(',').map(Number);
const outDir = path.resolve(process.argv[3] ?? 'out/stills');

const serveUrl = await bundle({
  entryPoint: path.resolve('src/remotion/index.ts'),
  publicDir: path.resolve('remotion-assets'),
  webpackOverride: (cfg) => {
    const c = enableTailwind(cfg);
    return {
      ...c,
      resolve: { ...c.resolve, alias: { ...(c.resolve?.alias ?? {}), '@': path.resolve('src') } },
    };
  },
});
const composition = await selectComposition({ serveUrl, id: 'R1AppleFilm' });
for (const frame of frames) {
  await renderStill({
    composition,
    serveUrl,
    frame,
    output: path.join(outDir, `f_${String(frame).padStart(5, '0')}.png`),
    imageFormat: 'png',
    scale: 0.5,
  });
  console.log('still', frame);
}
