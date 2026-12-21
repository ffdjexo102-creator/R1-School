import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  assertPackagedAssetSize,
  compressImageAsset,
  generateProceduralSvgAsset,
  LocalAssetCache,
  sniffImageMagicBytes,
} from './index';

describe('@r1/assets — magic bytes, Sharp WebP compression, cache, procedural SVG', () => {
  it('validates real image magic bytes and rejects spoofed HTML/executables', async () => {
    const png = new Uint8Array(
      await sharp({
        create: { width: 64, height: 64, channels: 4, background: { r: 22, g: 101, b: 73, alpha: 1 } },
      })
        .png()
        .toBuffer(),
    );
    expect(sniffImageMagicBytes(png)).toBe('png');

    const jpeg = new Uint8Array(
      await sharp(png).jpeg({ quality: 80 }).toBuffer(),
    );
    expect(sniffImageMagicBytes(jpeg)).toBe('jpeg');

    const webp = new Uint8Array(
      await sharp(png).webp({ quality: 80 }).toBuffer(),
    );
    expect(sniffImageMagicBytes(webp)).toBe('webp');

    const svg = new Uint8Array(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'utf8'));
    expect(sniffImageMagicBytes(svg)).toBe('svg');

    // Spoofed PE executable, ELF binary, HTML page
    expect(() => sniffImageMagicBytes(new Uint8Array([0x4d, 0x5a, 0x90, 0x00]))).toThrow();
    expect(() => sniffImageMagicBytes(new Uint8Array([0x7f, 0x45, 0x4c, 0x46]))).toThrow();
    expect(() => sniffImageMagicBytes(new Uint8Array(Buffer.from('<!doctype html><script>alert(1)</script>')))).toThrow();
    expect(() => sniffImageMagicBytes(new Uint8Array([0x01, 0x02, 0x03, 0x04]))).toThrow();
  });

  it('compresses PNG raster image to WebP via Sharp and enforces 2 MB limit', async () => {
    const rawPng = new Uint8Array(
      await sharp({
        create: { width: 320, height: 240, channels: 4, background: { r: 20, g: 90, b: 65, alpha: 1 } },
      })
        .png()
        .toBuffer(),
    );
    const compressed = await compressImageAsset(rawPng, 'png', { targetFormat: 'webp' });
    expect(compressed.mimeType).toBe('image/webp');
    expect(compressed.extension).toBe('webp');
    expect(sniffImageMagicBytes(compressed.bytes)).toBe('webp');
    expect(compressed.bytes.byteLength).toBeLessThanOrEqual(2 * 1024 * 1024);

    // Oversized asset rejected
    const tooBig = new Uint8Array(2 * 1024 * 1024 + 10);
    expect(() => assertPackagedAssetSize(tooBig)).toThrow();
  });

  it('generates deterministic, sanitized Procedural SVG assets with POSIX paths', () => {
    const a1 = generateProceduralSvgAsset({ assetId: 'hero/01', query: 'quantum computing' });
    const a2 = generateProceduralSvgAsset({ assetId: 'hero/01', query: 'quantum computing' });
    const a3 = generateProceduralSvgAsset({ assetId: 'hero/02', query: 'organic chemistry' });

    expect(a1.source).toBe('procedural_svg');
    expect(a1.mimeType).toBe('image/svg+xml');
    expect(a1.packagePath).toBe('assets/media/hero_01.svg');
    expect(Buffer.from(a1.bytes).toString('utf8')).toBe(Buffer.from(a2.bytes).toString('utf8'));
    expect(Buffer.from(a1.bytes).toString('utf8')).not.toBe(Buffer.from(a3.bytes).toString('utf8'));
    expect(Buffer.from(a1.bytes).toString('utf8')).not.toMatch(/<script|onload|onerror/i);
  });

  it('stores and retrieves assets from LocalAssetCache with SHA-256 verification', () => {
    const cache = new LocalAssetCache();
    const asset = generateProceduralSvgAsset({ assetId: 'cached_1', query: 'Solar System' });
    expect(cache.get('solar system')).toBeUndefined();

    cache.set('Solar System', asset);
    const hit = cache.get('  solar   system  ');
    expect(hit).toBeDefined();
    expect(hit?.source).toBe('cache');
    expect(hit?.packagePath).toBe(asset.packagePath);
  });
});
