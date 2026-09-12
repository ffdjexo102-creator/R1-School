// ─── Infinite Tower — faculty asset mapping ─────────────────────────────────
// The seven faculty illustrations live in public/Infinity Tower Assets/*.png
// (vertical 768×1376). This helper returns the public URL for a tower slug
// so the UI can integrate them naturally without hard-coding paths elsewhere.

const ASSET_BY_SLUG: Record<string, string> = {
  mathematics: '/Infinity Tower Assets/Math.png',
  physics: '/Infinity Tower Assets/Phisics.png',
  svt: '/Infinity Tower Assets/SVT.png',
  st: '/Infinity Tower Assets/ST.png',
  cybersecurity: '/Infinity Tower Assets/cybersecurity.png',
  coding: '/Infinity Tower Assets/Coding.png',
  medicine: '/Infinity Tower Assets/Medcine.png',
};

/** Full asset URL for a tower slug, or null if no illustration exists. */
export function towerAssetForSlug(slug: string | null | undefined): string | null {
  if (!slug) return null;
  return ASSET_BY_SLUG[slug] ?? null;
}

/** All faculty slugs that have an illustration (used for preloading / audit). */
export const TOWER_ASSET_SLUGS = Object.keys(ASSET_BY_SLUG);
