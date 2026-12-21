import type { DesignTokens, IAssetResolver, ResolvedAsset } from '@r1/contracts';
import { LocalAssetCache } from './local-cache';
import { PexelsBatchClient, type PexelsBatchClientOptions } from './pexels-client';
import { generateProceduralSvgAsset } from './procedural-svg';

export interface PortableAssetPipelineOptions {
  cache?: LocalAssetCache;
  pexels?: PexelsBatchClientOptions;
  offline?: boolean;
  tokens?: DesignTokens;
}

/**
 * Portable Offline Asset Pipeline (Spec §4.2 Priority Chain):
 * 1. Local Asset Cache (0 API calls)
 * 2. Batched Pexels API (`per_page` in <= 3 calls/deck) -> magic bytes -> Sharp WebP/AVIF -> cache
 * 3. Deterministic Procedural SVG fallback when offline, API fails, or validation rejects
 */
export class PortableAssetPipeline implements IAssetResolver {
  private readonly cache: LocalAssetCache;
  private readonly pexelsClient: PexelsBatchClient;
  private readonly offline: boolean;
  private readonly tokens?: DesignTokens;

  constructor(options: PortableAssetPipelineOptions = {}) {
    this.cache = options.cache ?? new LocalAssetCache();
    this.pexelsClient = new PexelsBatchClient(options.pexels);
    this.offline = options.offline ?? false;
    this.tokens = options.tokens;
  }

  async resolve(queries: Array<{ assetId: string; query: string }>): Promise<ResolvedAsset[]> {
    const results = new Map<string, ResolvedAsset>();
    const misses: Array<{ assetId: string; query: string }> = [];

    // 1. Local Asset Cache (0 API calls)
    for (const q of queries) {
      const cached = this.cache.get(q.query);
      if (cached) {
        results.set(q.assetId, {
          ...cached,
          assetId: q.assetId,
          source: 'cache',
        });
      } else {
        misses.push(q);
      }
    }

    // 2. Batched Pexels API (only when online and misses remain)
    if (!this.offline && misses.length > 0) {
      const fetched = await this.pexelsClient.resolveBatch(misses);
      for (const q of misses) {
        const asset = fetched.get(q.assetId);
        if (asset) {
          this.cache.set(q.query, asset);
          results.set(q.assetId, asset);
        }
      }
    }

    // 3. Deterministic Procedural SVG fallback for any remaining unresolved assets
    return queries.map((q) => {
      const found = results.get(q.assetId);
      if (found) return found;
      return generateProceduralSvgAsset({
        assetId: q.assetId,
        query: q.query,
        tokens: this.tokens,
      });
    });
  }
}
