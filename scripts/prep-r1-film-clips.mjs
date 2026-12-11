// Cuts the raw R1 University screen recording into small, seek-friendly clips
// for the R1AppleFilm Remotion composition. Output: remotion-assets/clips/*.mp4
// Usage: node scripts/prep-r1-film-clips.mjs "<path to recording.mp4>"
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const SRC =
  process.argv[2] ??
  "C:\\Users\\ezeze\\Desktop\\R1 Univercity assets\\Enregistrement de l'écran 2026-12-01 155554.mp4";
const OUT = path.resolve('remotion-assets', 'clips');
mkdirSync(OUT, { recursive: true });

// id -> [startSec, endSec] in the source recording. Keep in sync with src/remotion/film/clips.ts
const CLIPS = {
  comm: [3, 13],
  tube: [13, 21],
  chat: [26, 35],
  lessonA: [40, 57],
  lessonB: [59, 69],
  lessonC: [74, 84],
  tutorA: [88, 106],
  tutorB: [118, 132],
  studioA: [160, 167],
  studioB: [180, 192],
  studioC: [204, 216],
  studioD: [230, 242],
  deck: [248, 262],
  themes: [266, 279],
};

for (const [id, [a, b]] of Object.entries(CLIPS)) {
  const out = path.join(OUT, `${id}.mp4`);
  const r = spawnSync(
    'ffmpeg',
    ['-v', 'error', '-y', '-ss', String(a), '-t', String(b - a), '-i', SRC, '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-g', '15', '-pix_fmt', 'yuv420p', '-r', '30', out],
    { stdio: 'inherit' },
  );
  if (r.status !== 0) {
    console.error(`ffmpeg failed for ${id}`);
    process.exit(1);
  }
  console.log('cut', id, `${a}-${b}s`);
}
