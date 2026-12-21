import type { DesignTokens, ResolvedAsset } from '@r1/contracts';
import { sanitizeSvg } from '@r1/security';

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function safeFileStem(assetId: string): string {
  const cleaned = assetId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned || 'asset';
}

/**
 * Deterministic Offline Procedural SVG Generator (Priority #3 fallback in Spec §4.2).
 * Produces lightweight, palette-harmonized geometric mesh gradients with zero network dependency.
 */
export function generateProceduralSvgAsset(params: {
  assetId: string;
  query: string;
  tokens?: DesignTokens;
}): ResolvedAsset {
  const seed = hashSeed(`${params.assetId}:${params.query}`);
  const accent = params.tokens?.palette.accent ?? '#166549';
  const secondary = params.tokens?.palette.secondary ?? '#1C1917';
  const primary = params.tokens?.palette.primary ?? '#FAF8F5';

  const cx1 = 140 + (seed % 340);
  const cy1 = 100 + ((seed >>> 4) % 240);
  const r1 = 110 + ((seed >>> 8) % 90);
  const cx2 = 220 + ((seed >>> 12) % 340);
  const cy2 = 160 + ((seed >>> 16) % 240);
  const r2 = 120 + ((seed >>> 20) % 100);
  const angle = seed % 180;

  const rawSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" role="img" aria-label="Procedural background">
  <defs>
    <linearGradient id="g-${seed}" gradientTransform="rotate(${angle})">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.92"/>
      <stop offset="100%" stop-color="${secondary}" stop-opacity="0.95"/>
    </linearGradient>
    <radialGradient id="r-${seed}">
      <stop offset="0%" stop-color="${primary}" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="${primary}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="640" height="480" fill="url(#g-${seed})"/>
  <circle cx="${cx1}" cy="${cy1}" r="${r1}" fill="url(#r-${seed})"/>
  <circle cx="${cx2}" cy="${cy2}" r="${r2}" fill="${accent}" fill-opacity="0.24"/>
  <rect x="48" y="48" width="544" height="384" rx="20" fill="none" stroke="${primary}" stroke-opacity="0.16" stroke-width="2"/>
</svg>`;

  const sanitized = sanitizeSvg(rawSvg);
  const bytes = new Uint8Array(Buffer.from(sanitized.sanitizedSvg, 'utf8'));

  return {
    assetId: params.assetId,
    packagePath: `assets/media/${safeFileStem(params.assetId)}.svg`,
    bytes,
    mimeType: 'image/svg+xml',
    source: 'procedural_svg',
  };
}
