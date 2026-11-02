#!/usr/bin/env node
/**
 * Generate desktop/build/icon.ico from public/logo.png using sharp.
 *
 * The ICO container embeds PNG-compressed images at standard Windows sizes
 * (16/24/32/48/64/128/256) — a few dozen lines instead of a new dependency.
 * Run: node scripts/r1-desktop-icon.mjs
 */

import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const source = path.join(repoRoot, 'public', 'logo.png');
const outDir = path.join(repoRoot, 'desktop', 'build');
const outFile = path.join(outDir, 'icon.ico');

const SIZES = [16, 24, 32, 48, 64, 128, 256];

async function main() {
  if (!fs.existsSync(source)) {
    console.error(`[r1-icon] source not found: ${source}`);
    process.exit(1);
  }
  fs.mkdirSync(outDir, { recursive: true });

  const pngs = [];
  for (const size of SIZES) {
    const png = await sharp(source)
      .resize(size, size, { fit: 'cover' })
      .png()
      .toBuffer();
    pngs.push({ size, png });
  }

  // ICO format: 6-byte header, 16-byte directory entries, then image blobs.
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(pngs.length, 4); // image count

  const entries = [];
  let offset = 6 + 16 * pngs.length;
  for (const { size, png } of pngs) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size; // width (0 = 256)
    entry[1] = size >= 256 ? 0 : size; // height
    entry[2] = 0; // palette
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(png.length, 8); // image size
    entry.writeUInt32LE(offset, 12); // image offset
    entries.push(entry);
    offset += png.length;
  }

  const ico = Buffer.concat([header, ...entries, ...pngs.map((p) => p.png)]);
  fs.writeFileSync(outFile, ico);
  console.log(`[r1-icon] wrote ${outFile} (${ico.length} bytes, ${SIZES.length} sizes)`);
}

main().catch((err) => {
  console.error('[r1-icon] failed:', err);
  process.exit(1);
});
