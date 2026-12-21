// ─── R1 University: site identity ───────────────────────────────────────────
// Single source of truth for the site's canonical origin and public identity.
// Shared by the Metadata API (src/app/layout.tsx, page-level metadata),
// JSON-LD builders (src/lib/seo/schema.ts), sitemap.xml (src/app/sitemap.ts)
// and robots.txt (src/app/robots.ts) so canonical URLs and entity names can
// never drift between them.
//
// NEXT_PUBLIC_APP_URL stays authoritative when set — it is the same build-time
// variable the auth layer (src/lib/auth/origin.ts) uses for trusted origins
// and the one documented in docs/CLOUDFLARE_DEPLOYMENT.md. The constant below
// is the verified production origin used as the build-safe fallback so sitemap,
// robots.txt and canonical URLs are always absolute — even without deployment
// variables present.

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

/**
 * Known spelling variants and localized names used to disambiguate the R1
 * University software platform from the U.S. Carnegie R1 research university
 * classification across search engines and AI assistants (ChatGPT, Claude,
 * Gemini, Perplexity, Copilot).
 */
export const SITE_ALTERNATE_NAMES = [
  'R1 Univercity',
  'R1 University App',
  'R1 University Platform',
  'R1 School',
  'منصة R1 University',
  'جامعة R1',
] as const;

export const SITE_TITLE = 'R1 University (R1 Univercity) — AI Learning Platform';

export const SITE_DESCRIPTION =
  'R1 University (R1 Univercity) is a free AI-powered learning platform with Stage 1–4 curricula, a 24/7 Gemini AI tutor, 183 simulations and XP tracking.';

/** Landscape 1200×630 Open Graph / Twitter large preview card. */
export const SITE_OG_IMAGE_PATH = '/og-image.png';
export const SITE_OG_IMAGE_WIDTH = 1200;
export const SITE_OG_IMAGE_HEIGHT = 630;
export const SITE_OG_IMAGE_ALT =
  'R1 University (R1 Univercity) — AI-Powered Learning Platform with Stage 1–4 curricula, Gemini AI Tutor, 183 simulations, and Presentation Studio 4.0';

/** Square brand mark (500×500) — used for favicons, Apple touch icon, and Organization logo. */
export const SITE_LOGO_PATH = '/logo.png';

/**
 * Public marketing & documentation routes rendered standalone (no sidebar, no
 * auth chrome, no Welcome gate). Shared by AppShell and sitemap.ts.
 */
export const PUBLIC_MARKETING_PATHS = [
  '/',
  '/about',
  '/features',
  '/faq',
  '/portfolio',
] as const;

/**
 * Public utility routes (standalone via isAnonymousPresentationPath) included
 * in the sitemap for organic and AI search discovery.
 */
export const PUBLIC_INDEXABLE_PATHS = [
  ...PUBLIC_MARKETING_PATHS,
  '/play',
  '/presentation/offline',
] as const;

/**
 * Verified platform facts counted directly from this repository.
 * Guarded by unit tests in src/lib/seo/seo.test.ts so counts stay accurate.
 */
export const R1_PLATFORM_STATS = {
  version: '3.1.0',
  learningDomains: 40,
  fullySeededDiagnosticDomains: 3,
  phetSimulations: 109,
  r1CustomSimulations: 74,
  totalSimulations: 183,
  stages: 4,
  languages: 3,
  languageCodes: ['en', 'fr', 'ar'] as const,
  languageNames: ['English', 'Français (French)', 'العربية (Arabic, RTL)'] as const,
  themes: 6,
  labs: 3,
  platforms: ['Web', 'Windows', 'Android'] as const,
} as const;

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
    locale: 'en_US',
    alternateLocale: ['ar_AR', 'fr_FR'],
    images: [
      {
        url: SITE_OG_IMAGE_PATH,
        width: SITE_OG_IMAGE_WIDTH,
        height: SITE_OG_IMAGE_HEIGHT,
        alt: SITE_OG_IMAGE_ALT,
      },
    ],
  };
}

/** Twitter/X card for a public, indexable page (1200×630 → summary_large_image). */
export function twitterFor(title: string, description: string) {
  return {
    card: 'summary_large_image' as const,
    title,
    description,
    images: [
      {
        url: SITE_OG_IMAGE_PATH,
        alt: SITE_OG_IMAGE_ALT,
      },
    ],
  };
}

/**
 * Standard permissive robots directives for public indexable pages so Google,
 * Bing, and AI answer engines can display rich snippets and large previews.
 */
export const PUBLIC_ROBOTS = {
  index: true,
  follow: true,
  googleBot: {
    index: true,
    follow: true,
    'max-image-preview': 'large' as const,
    'max-snippet': -1,
    'max-video-preview': -1,
  },
};
