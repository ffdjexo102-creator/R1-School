import type { MetadataRoute } from 'next';
import { PUBLIC_INDEXABLE_PATHS, SITE_URL } from '@/lib/site-config';

/**
 * Sitemap for every genuinely public, canonical indexable page.
 *
 * Authenticated product surfaces (middleware-guarded route groups), /auth/*
 * utility screens, /s/<token> and /presentation/share/<token> capability links,
 * legacy redirects (/login, /signup, /sign-in), and /api/* are excluded.
 *
 * `lastModified` is intentionally omitted: there is no per-page publication
 * timestamp to assert honestly, and a synthetic build timestamp would be a
 * fake freshness signal to crawlers.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const priorityByPath: Record<string, number> = {
    '/': 1.0,
    '/about': 0.9,
    '/features': 0.9,
    '/faq': 0.9,
    '/portfolio': 0.8,
    '/play': 0.7,
    '/presentation/offline': 0.6,
  };

  return PUBLIC_INDEXABLE_PATHS.map((path) => ({
    url: path === '/' ? `${SITE_URL}/` : `${SITE_URL}${path}`,
    changeFrequency: path === '/' || path === '/features' || path === '/faq' ? 'weekly' : 'monthly',
    priority: priorityByPath[path] ?? 0.5,
  }));
}
