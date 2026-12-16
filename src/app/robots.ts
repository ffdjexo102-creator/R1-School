import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site-config';

/**
 * robots.txt for the verified production origin.
 *
 * Everything public is crawlable (including the /_next static assets the
 * page needs to render). Disallowed are only the surfaces that are private
 * by design - the API surface, the auth workflow screens, and the
 * presentation share links (user content shared by unguessable link - keep
 * it out of crawlers entirely). robots.txt is crawler etiquette, not access
 * control: the real protection is the server-side token validation and the
 * noindex on every share route.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/auth/', '/s/', '/presentation/share/', '/hosted-presentations/'],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
