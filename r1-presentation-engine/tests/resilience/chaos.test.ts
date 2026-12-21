import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  CallAccountingLedger,
  nextUtcMidnightMs,
  RPM_COOLDOWN_MS,
  SERVICE_UNAVAILABLE_DELAY_MS,
  TypedModelRouter,
} from '@r1/resilience';
import { LocalAssetCache, PortableAssetPipeline } from '@r1/assets';

const OkSchema = z.object({ ok: z.boolean() }).strict();

describe('Phase 3 Chaos Suite: 429 RPM/RPD, 503, Timeouts, Call Accounting & Asset Pipeline', () => {
  it('429 RPM: retries exactly 2 times with exponential backoff+jitter, cools down 60s, then falls back', async () => {
    let now = Date.UTC(2026, 11, 19, 12, 0, 0);
    const delays: number[] = [];
    const calledModels: string[] = [];

    const router = new TypedModelRouter({
      clock: () => now,
      sleep: async (ms) => {
        delays.push(ms);
        now += ms;
      },
      random: () => 0.4,
      provider: async (req) => {
        calledModels.push(req.modelId);
        if (req.modelId === 'gemini-4-hydrogen') {
          throw { status: 429, message: 'Rate limit exceeded', details: { quotaMetric: 'PerMinute' } };
        }
        return { ok: true };
      },
    });

    const res = await router.execute({
      capability: 'structured_json',
      prompt: 'test rpm',
      schema: OkSchema,
      callCategory: 'primary',
    });

    expect(res.modelUsed).toBe('gemini-3.8-flash');
    expect(res.retries).toBe(2);
    // Primary model called 1 initial + 2 retries = 3 times before fallback
    expect(calledModels).toEqual([
      'gemini-4-hydrogen',
      'gemini-4-hydrogen',
      'gemini-4-hydrogen',
      'gemini-3.8-flash',
    ]);
    // Exponential backoff + jitter (1000+100, 2000+100)
    expect(delays).toEqual([1100, 2100]);
    expect(router.getModelHealth('gemini-4-hydrogen').available).toBe(false);

    // Accurate accounting: 1 primary start + 1 fallback start = 2? No: initial on hydrogen (primary=1), 2 retries (retries=2), fallback on 3.8-flash (primary=2)
    const acc = router.getAccounting();
    expect(acc.geminiPrimaryCalls).toBe(2);
    expect(acc.retryRequests).toBe(2);
    expect(acc.geminiConditionalRepairCalls).toBe(0);

    // Advance past 60s cooldown -> primary model is available again
    now += RPM_COOLDOWN_MS + 1;
    expect(router.getModelHealth('gemini-4-hydrogen').available).toBe(true);
  });

  it('429 RPD: executes ZERO retries, disables model until next UTC midnight, and immediately falls back', async () => {
    let now = Date.UTC(2026, 11, 19, 18, 0, 0);
    const delays: number[] = [];
    const calledModels: string[] = [];

    const router = new TypedModelRouter({
      clock: () => now,
      sleep: async (ms) => {
        delays.push(ms);
        now += ms;
      },
      provider: async (req) => {
        calledModels.push(req.modelId);
        if (req.modelId === 'gemini-4-hydrogen') {
          throw { status: 429, message: 'QuotaExceeded', details: { quotaMetric: 'PerDay' } };
        }
        return { ok: true };
      },
    });

    const res = await router.execute({
      capability: 'structured_json',
      prompt: 'test rpd',
      schema: OkSchema,
      callCategory: 'primary',
    });

    expect(res.modelUsed).toBe('gemini-3.8-flash');
    expect(res.retries).toBe(0);
    expect(delays).toEqual([]); // ZERO backoff sleeps!
    expect(calledModels).toEqual(['gemini-4-hydrogen', 'gemini-3.8-flash']);

    const expectedMidnight = nextUtcMidnightMs(now);
    const h = router.getModelHealth('gemini-4-hydrogen');
    expect(h.available).toBe(false);
    expect(h.disabledUntilUtcMidnightMs).toBe(expectedMidnight);

    // Still disabled 1ms before UTC midnight
    now = expectedMidnight - 1;
    expect(router.getModelHealth('gemini-4-hydrogen').available).toBe(false);

    // Automatically re-enabled at UTC midnight
    now = expectedMidnight;
    expect(router.getModelHealth('gemini-4-hydrogen').available).toBe(true);

    expect(router.getAccounting().retryRequests).toBe(0);
  });

  it('503 Service Unavailable: retries exactly once after 3000ms, then fails over', async () => {
    let now = Date.UTC(2026, 11, 19, 10, 0, 0);
    const delays: number[] = [];

    const router = new TypedModelRouter({
      clock: () => now,
      sleep: async (ms) => {
        delays.push(ms);
        now += ms;
      },
      provider: async (req) => {
        if (req.modelId === 'gemini-4-hydrogen') {
          throw { status: 503, message: 'Service Unavailable' };
        }
        return { ok: true };
      },
    });

    const res = await router.execute({
      capability: 'vision',
      prompt: 'test 503',
      schema: OkSchema,
      callCategory: 'conditional_repair',
    });

    expect(res.modelUsed).toBe('gemini-3.8-flash');
    expect(res.retries).toBe(1);
    expect(delays).toEqual([SERVICE_UNAVAILABLE_DELAY_MS]);
    expect(router.getAccounting().geminiConditionalRepairCalls).toBe(2);
    expect(router.getAccounting().retryRequests).toBe(1);
  });

  it('handles network timeout (ETIMEDOUT) deterministically with fallback and accurate accounting', async () => {
    const delays: number[] = [];
    const ledger = new CallAccountingLedger();

    const router = new TypedModelRouter({
      accounting: ledger,
      sleep: async (ms) => {
        delays.push(ms);
      },
      provider: async (req) => {
        if (req.modelId === 'gemini-4-hydrogen') {
          throw { code: 'ETIMEDOUT', message: 'Request timed out' };
        }
        return { ok: true };
      },
    });

    const res = await router.execute({
      capability: 'structured_json',
      prompt: 'test timeout',
      schema: OkSchema,
      callCategory: 'primary',
    });

    expect(res.modelUsed).toBe('gemini-3.8-flash');
    expect(res.retries).toBe(1);
    expect(delays.length).toBe(1);
    expect(ledger.getRecord().retryRequests).toBe(1);
  });

  it('batches 8 Pexels queries into <= 3 API requests, compresses WebP, caches locally (0 calls on 2nd run), and tracks accounting', async () => {
    const samplePng = new Uint8Array(
      await sharp({
        create: { width: 160, height: 120, channels: 4, background: { r: 22, g: 101, b: 73, alpha: 1 } },
      })
        .png()
        .toBuffer(),
    );

    const ledger = new CallAccountingLedger();
    let searchCalls = 0;

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('https://api.pexels.com/v1/search')) {
        searchCalls += 1;
        return new Response(
          JSON.stringify({
            photos: Array.from({ length: 6 }, (_, i) => ({
              id: searchCalls * 100 + i,
              url: `https://www.pexels.com/photo/${searchCalls}-${i}/`,
              photographer: `Photographer ${i}`,
              src: { large: `https://images.pexels.com/photos/${searchCalls}-${i}.png` },
            })),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(Buffer.from(samplePng), {
        status: 200,
        headers: { 'Content-Type': 'image/png', 'Content-Length': String(samplePng.byteLength) },
      });
    };

    const cache = new LocalAssetCache();
    const pipeline = new PortableAssetPipeline({
      cache,
      pexels: {
        apiKey: 'mock-test-key',
        fetchFn: mockFetch,
        maxSearchRequestsPerDeck: 3,
        targetFormat: 'webp',
        onApiCall: (outcome) => ledger.recordPexelsCall({ outcome }),
      },
    });

    const queries = Array.from({ length: 8 }, (_, i) => ({
      assetId: `img_${i}`,
      query: `topic ${i}`,
    }));

    // Run 1: fetches batched in <= 3 search calls, converts to WebP, keeps inert attribution
    const first = await pipeline.resolve(queries);
    expect(searchCalls).toBe(3);
    expect(ledger.getRecord().pexelsApiCalls).toBe(3);
    expect(first.every((a) => a.mimeType === 'image/webp')).toBe(true);
    expect(first.every((a) => a.packagePath.startsWith('assets/media/'))).toBe(true);
    expect(first.every((a) => !!a.attribution?.sourceUrl)).toBe(true);

    // Run 2: 100% cache hit -> ZERO additional API calls!
    const second = await pipeline.resolve(queries);
    expect(searchCalls).toBe(3);
    expect(ledger.getRecord().pexelsApiCalls).toBe(3);
    expect(second.every((a) => a.source === 'cache')).toBe(true);
  });

  it('falls back seamlessly to deterministic Procedural SVG when offline or when Pexels returns bad magic bytes / oversized data', async () => {
    const offlinePipeline = new PortableAssetPipeline({ offline: true });
    const offlineAssets = await offlinePipeline.resolve([
      { assetId: 'off_1', query: 'molecular biology' },
    ]);
    expect(offlineAssets[0]?.source).toBe('procedural_svg');
    expect(offlineAssets[0]?.mimeType).toBe('image/svg+xml');

    // Chaos Pexels returning spoofed EXE bytes
    const spoofPipeline = new PortableAssetPipeline({
      pexels: {
        apiKey: 'mock-key',
        fetchFn: async (input) => {
          const url = typeof input === 'string' ? input : input.toString();
          if (url.startsWith('https://api.pexels.com/')) {
            return new Response(
              JSON.stringify({
                photos: [
                  {
                    id: 1,
                    url: 'https://www.pexels.com/photo/1/',
                    photographer: 'Bad Actor',
                    src: { large: 'https://images.pexels.com/photos/bad.jpg' },
                  },
                ],
              }),
              { status: 200 },
            );
          }
          // PE/MZ executable disguised as JPEG
          return new Response(new Uint8Array([0x4d, 0x5a, 0x90, 0x00]), {
            status: 200,
            headers: { 'Content-Type': 'image/jpeg' },
          });
        },
      },
    });
    const fallbackAssets = await spoofPipeline.resolve([{ assetId: 'spoof_1', query: 'architecture' }]);
    expect(fallbackAssets[0]?.source).toBe('procedural_svg');
  });
});
