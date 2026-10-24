// ─── R1 University: site identity ───────────────────────────────────────────
// Single source of truth for the site's canonical origin and public identity.
// Shared by the Metadata API (src/app/layout.tsx, page-level metadata),
// sitemap.xml (src/app/sitemap.ts) and robots.txt (src/app/robots.ts) so the
// canonical origin can never drift between them.
//
// NEXT_PUBLIC_APP_URL stays authoritative when set — it is the same build-time
// variable the auth layer (src/lib/auth/origin.ts) uses for trusted origins
// and the one documented in docs/CLOUDFLARE_DEPLOYMENT.md. The constant below
// is the verified production origin (live-checked by the owner) used as the
// build-safe fallback so sitemap, robots.txt and canonical URLs are always
// absolute — even without deployment variables present.

function originOf(value: string | undefined | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** Canonical production origin — every absolute URL is built from this. */
export const SITE_URL =
  originOf(process.env.NEXT_PUBLIC_APP_URL) ?? 'https://r1-univercity.vercel.app';

export const SITE_NAME = 'R1 University';

export const SITE_TITLE = 'R1 University — AI-Powered Learning Platform';

export const SITE_DESCRIPTION =
  'Master any subject with AI-powered learning. R1 University combines structured Stage 1–4 curricula, a 24/7 AI tutor and gamified progress, free to join.';

/** Square site logo — used as favicon, Open Graph image and Twitter card. */
export const SITE_OG_IMAGE_PATH = '/logo.png';

/**
 * Open Graph object for a public, indexable page. Restated per page (instead
 * of left to inheritance) because nested metadata can replace parent values
 * rather than deep-merge — each indexable page gets a complete, correct set.
 */
export function openGraphFor(title: string, description: string, path: string) {
  return {
    type: 'website' as const,
    url: path,
    title,
    description,
    siteName: SITE_NAME,
    images: [{ url: SITE_OG_IMAGE_PATH }],
  };
}

/** Twitter/X card for a public, indexable page (square logo → summary card). */
export function twitterFor(title: string, description: string) {
  return {
    card: 'summary' as const,
    title,
    description,
    images: [SITE_OG_IMAGE_PATH],
  };
}
