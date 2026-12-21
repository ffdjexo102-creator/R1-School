import type { ResolvedAsset } from '@r1/contracts';
import { compressImageAsset } from './compressor';
import { MAX_RAW_DOWNLOAD_BYTES, sniffImageMagicBytes } from './magic-bytes';

export interface PexelsPhotoResult {
  id: number;
  url: string;
  photographer: string;
  src: {
    large2x?: string;
    large?: string;
    medium?: string;
  };
}

export interface PexelsSearchResponse {
  photos?: PexelsPhotoResult[];
}

export interface PexelsBatchClientOptions {
  apiKey?: string;
  fetchFn?: typeof fetch;
  /** Maximum batched search requests permitted per deck (Spec §4.2: 2–3 requests max). */
  maxSearchRequestsPerDeck?: number;
  targetFormat?: 'webp' | 'avif';
  onApiCall?: (outcome: 'ok' | 'failed') => void;
}

function safeFileStem(assetId: string): string {
  const cleaned = assetId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned || 'asset';
}

/**
 * Batched Pexels Client (Priority #2 in Spec §4.2):
 * Groups all deck queries into at most 2–3 `per_page` search requests,
 * validates magic bytes, compresses via Sharp to WebP/AVIF, and emits inert attributions.
 */
export class PexelsBatchClient {
  private readonly apiKey?: string;
  private readonly fetchFn: typeof fetch;
  private readonly maxSearchRequestsPerDeck: number;
  private readonly targetFormat: 'webp' | 'avif';
  private readonly onApiCall?: (outcome: 'ok' | 'failed') => void;

  constructor(options: PexelsBatchClientOptions = {}) {
    this.apiKey = options.apiKey;
    this.fetchFn = options.fetchFn ?? fetch;
    this.maxSearchRequestsPerDeck = Math.min(3, Math.max(1, options.maxSearchRequestsPerDeck ?? 3));
    this.targetFormat = options.targetFormat ?? 'webp';
    this.onApiCall = options.onApiCall;
  }

  async resolveBatch(
    queries: Array<{ assetId: string; query: string }>,
  ): Promise<Map<string, ResolvedAsset>> {
    const resolved = new Map<string, ResolvedAsset>();
    if (!this.apiKey || queries.length === 0) return resolved;

    // Group queries into at most maxSearchRequestsPerDeck (<= 3) batched requests using per_page
    const groupCount = Math.min(this.maxSearchRequestsPerDeck, queries.length);
    const groups: Array<Array<{ assetId: string; query: string }>> = Array.from(
      { length: groupCount },
      () => [],
    );
    queries.forEach((q, idx) => {
      groups[idx % groupCount]?.push(q);
    });

    for (const group of groups) {
      if (group.length === 0) continue;
      const combinedQuery = [...new Set(group.map((g) => g.query.trim()).filter(Boolean))].join(' ');
      const perPage = Math.max(group.length, 6);
      const searchUrl = `https://api.pexels.com/v1/search?query=${encodeURIComponent(combinedQuery)}&per_page=${perPage}`;

      let searchData: PexelsSearchResponse;
      try {
        const res = await this.fetchFn(searchUrl, {
          headers: { Authorization: this.apiKey },
        });
        if (!res.ok) {
          this.onApiCall?.('failed');
          continue;
        }
        this.onApiCall?.('ok');
        searchData = (await res.json()) as PexelsSearchResponse;
      } catch {
        this.onApiCall?.('failed');
        continue;
      }

      const photos = searchData.photos ?? [];
      for (let i = 0; i < group.length; i++) {
        const req = group[i]!;
        const photo = photos[i];
        if (!photo) continue;
        const imgUrl = photo.src.large ?? photo.src.large2x ?? photo.src.medium;
        if (!imgUrl || !/^https:\/\//i.test(imgUrl)) continue;

        try {
          const imgRes = await this.fetchFn(imgUrl);
          if (!imgRes.ok) continue;

          const contentLength = Number(imgRes.headers.get('content-length') ?? 0);
          if (contentLength > MAX_RAW_DOWNLOAD_BYTES) continue;

          const rawBytes = new Uint8Array(await imgRes.arrayBuffer());
          const detectedFormat = sniffImageMagicBytes(rawBytes);
          const compressed = await compressImageAsset(rawBytes, detectedFormat, {
            targetFormat: this.targetFormat,
          });

          resolved.set(req.assetId, {
            assetId: req.assetId,
            packagePath: `assets/media/${safeFileStem(req.assetId)}.${compressed.extension}`,
            bytes: compressed.bytes,
            mimeType: compressed.mimeType,
            source: 'pexels',
            attribution: {
              author: photo.photographer || 'Pexels Contributor',
              sourceUrl: photo.url,
            },
          });
        } catch {
          // Reject bad MIME/magic bytes/size/compression errors cleanly and let fallback handle it
          continue;
        }
      }
    }

    return resolved;
  }
}
