import fs from 'node:fs';
import path from 'node:path';
import type { ResolvedAsset } from '@r1/contracts';
import { computeSha256Hex, verifySha256Hex } from '@r1/security';

interface CachedRecord {
  asset: ResolvedAsset;
  sha256: string;
}

function makeCacheKey(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Local Asset Cache (Priority #1 in Spec §4.2 — 0 API calls).
 * Supports fast in-memory caching plus optional disk persistence with SHA-256 verification.
 */
export class LocalAssetCache {
  private readonly memory = new Map<string, CachedRecord>();
  private readonly cacheDir?: string;

  constructor(options?: { cacheDir?: string }) {
    this.cacheDir = options?.cacheDir;
  }

  get(query: string): ResolvedAsset | undefined {
    const key = makeCacheKey(query);
    const hit = this.memory.get(key);
    if (hit && verifySha256Hex(hit.asset.bytes, hit.sha256)) {
      return { ...hit.asset, source: 'cache' };
    }

    if (!this.cacheDir) return undefined;
    const hashKey = computeSha256Hex(Buffer.from(key, 'utf8'));
    const metaPath = path.join(this.cacheDir, `${hashKey}.json`);
    const binPath = path.join(this.cacheDir, `${hashKey}.bin`);
    if (!fs.existsSync(metaPath) || !fs.existsSync(binPath)) return undefined;

    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as {
        assetId: string;
        packagePath: string;
        mimeType: ResolvedAsset['mimeType'];
        sha256: string;
        attribution?: ResolvedAsset['attribution'];
      };
      const bytes = new Uint8Array(fs.readFileSync(binPath));
      if (!verifySha256Hex(bytes, meta.sha256)) return undefined;
      const asset: ResolvedAsset = {
        assetId: meta.assetId,
        packagePath: meta.packagePath,
        bytes,
        mimeType: meta.mimeType,
        source: 'cache',
        attribution: meta.attribution,
      };
      this.memory.set(key, { asset, sha256: meta.sha256 });
      return asset;
    } catch {
      return undefined;
    }
  }

  set(query: string, asset: ResolvedAsset): void {
    const key = makeCacheKey(query);
    const sha256 = computeSha256Hex(asset.bytes);
    const stored: ResolvedAsset = {
      ...asset,
      bytes: new Uint8Array(asset.bytes),
    };
    this.memory.set(key, { asset: stored, sha256 });

    if (!this.cacheDir) return;
    fs.mkdirSync(this.cacheDir, { recursive: true });
    const hashKey = computeSha256Hex(Buffer.from(key, 'utf8'));
    fs.writeFileSync(path.join(this.cacheDir, `${hashKey}.bin`), stored.bytes);
    fs.writeFileSync(
      path.join(this.cacheDir, `${hashKey}.json`),
      JSON.stringify({
        assetId: stored.assetId,
        packagePath: stored.packagePath,
        mimeType: stored.mimeType,
        sha256,
        attribution: stored.attribution,
      }),
    );
  }
}
