import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site-config';

const DISALLOWED_PATHS = [
  '/api/',
  '/auth/',
  '/s/',
  '/presentation/share/',
  '/hosted-presentations/',
  '/admin/',
  '/teacher/',
  '/dashboard/',
  '/settings/',
  '/profile/',
  '/notifications/',
  '/chat/',
  '/ai-tutor/',
  '/welcome/',
  '/connect-ai/',
];

/**
 * robots.txt for the verified production origin.
 *
 * Explicitly welcomes traditional search engines (Google, Bing, Applebot)
 * and AI answer/retrieval crawlers (OpenAI GPTBot/OAI-SearchBot/ChatGPT-User,
 * Anthropic ClaudeBot/Claude-SearchBot/anthropic-ai, PerplexityBot, Google
 * Extended, DuckAssistBot) across public content so R1 University
 * (R1 Univercity) can be indexed and cited across ChatGPT, Claude, Gemini,
 * Perplexity, Copilot, and Google Search.
 *
 * Private authenticated surfaces, APIs, and capability-URL presentation share
 * links remain disallowed (backed by server-side auth and noindex headers).
 */
export default function robots(): MetadataRoute.Robots {
  const aiAndSearchBots = [
    'Googlebot',
    'Google-Extended',
    'Bingbot',
    'GPTBot',
    'OAI-SearchBot',
    'ChatGPT-User',
    'ClaudeBot',
    'Claude-SearchBot',
    'anthropic-ai',
    'PerplexityBot',
    'Perplexity-User',
    'Applebot',
    'Applebot-Extended',
    'DuckAssistBot',
    'meta-externalagent',
  ];

  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/llms.txt', '/llms-full.txt'],
        disallow: DISALLOWED_PATHS,
      },
      ...aiAndSearchBots.map((userAgent) => ({
        userAgent,
        allow: ['/', '/llms.txt', '/llms-full.txt'],
        disallow: DISALLOWED_PATHS,
      })),
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
