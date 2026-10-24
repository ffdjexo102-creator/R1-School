import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site-config';

/**
 * Sitemap for the genuinely public, canonical indexable pages.
 *
 * Everything else on this app is deliberately excluded: the authenticated
 * product surfaces (middleware-guarded route groups), the /auth/* utility
 * screens, /s/<token> presentation share links (public by unguessable token,
 * not search content) and the entire /api/* surface — plus /login, /signup
 * and /sign-in, which are server-side legacy aliases that redirect.
 *
 * `lastModified` is intentionally omitted: there is no per-page publication
 * date to assert honestly, and a synthetic build-timestamp lastmod would
 * be a fake freshness signal to crawlers.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${SITE_URL}/` }, { url: `${SITE_URL}/portfolio` }];
}
