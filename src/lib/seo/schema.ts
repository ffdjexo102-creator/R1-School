import { CREATOR } from '@/data/creator';
import {
  R1_PLATFORM_STATS,
  SITE_ALTERNATE_NAMES,
  SITE_DESCRIPTION,
  SITE_LOGO_PATH,
  SITE_NAME,
  SITE_OG_IMAGE_PATH,
  SITE_TITLE,
  SITE_URL,
} from '@/lib/site-config';
import type { FaqEntry } from './faq-data';

const WEBSITE_ID = `${SITE_URL}/#website`;
const ORG_ID = `${SITE_URL}/#organization`;
const APP_ID = `${SITE_URL}/#software`;
const FOUNDER_ID = `${SITE_URL}/#founder`;

/** Serialize any JSON-LD object safely for inline <script type="application/ld+json">. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function buildFounderNode() {
  return {
    '@type': 'Person',
    '@id': FOUNDER_ID,
    name: CREATOR.name,
    alternateName: CREATOR.creatorName,
    jobTitle: CREATOR.role,
    homeLocation: {
      '@type': 'Country',
      name: CREATOR.country,
    },
    url: `${SITE_URL}/portfolio`,
    image: `${SITE_URL}/Owner.jpg`,
    knowsAbout: [...CREATOR.interests],
    sameAs: CREATOR.socials.map((s) => s.url),
  };
}

/**
 * Site-wide entity graph injected in RootLayout.
 * Strictly factual fields backed by this repository and creator profile:
 * no fabricated ratings, user counts, street addresses, or awards.
 */
export function buildSiteGraphJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': WEBSITE_ID,
        name: SITE_NAME,
        alternateName: [...SITE_ALTERNATE_NAMES],
        url: `${SITE_URL}/`,
        description: SITE_DESCRIPTION,
        inLanguage: [...R1_PLATFORM_STATS.languageCodes],
        publisher: { '@id': ORG_ID },
      },
      {
        '@type': 'EducationalOrganization',
        '@id': ORG_ID,
        name: SITE_NAME,
        alternateName: [...SITE_ALTERNATE_NAMES],
        url: `${SITE_URL}/`,
        logo: {
          '@type': 'ImageObject',
          url: `${SITE_URL}${SITE_LOGO_PATH}`,
          width: 500,
          height: 500,
        },
        image: `${SITE_URL}${SITE_OG_IMAGE_PATH}`,
        description:
          'Independent AI-powered learning platform and educational software app created by Youssouf Kassmi (Youssouf R1). Distinct from the U.S. Carnegie Classification R1 doctoral research university designation.',
        founder: { '@id': FOUNDER_ID },
        sameAs: CREATOR.socials.map((s) => s.url),
        knowsAbout: [
          'AI-powered education',
          'Structured Stage 1-4 curricula',
          'Interactive STEM simulations',
          'Web-native HTML presentations (.r1pt)',
          'Gamified learning progression',
          'Multilingual RTL education (English, French, Arabic)',
        ],
      },
      {
        '@type': 'SoftwareApplication',
        '@id': APP_ID,
        name: SITE_NAME,
        alternateName: [...SITE_ALTERNATE_NAMES],
        url: `${SITE_URL}/`,
        description: SITE_DESCRIPTION,
        applicationCategory: 'EducationalApplication',
        applicationSubCategory: 'AI Learning Platform',
        operatingSystem: 'Web, Windows, Android',
        softwareVersion: R1_PLATFORM_STATS.version,
        inLanguage: [...R1_PLATFORM_STATS.languageCodes],
        isAccessibleForFree: true,
        screenshot: `${SITE_URL}${SITE_OG_IMAGE_PATH}`,
        featureList: [
          'Structured Stage 1-4 learning progression across 40 registered domains',
          '24/7 AI Tutor powered by Google Gemini with specialized personas and LaTeX math',
          `${R1_PLATFORM_STATS.totalSimulations} interactive simulations (${R1_PLATFORM_STATS.phetSimulations} PhET HTML5 + ${R1_PLATFORM_STATS.r1CustomSimulations} custom R1 sims)`,
          '3 specialized interactive labs: CAD, Circuits, and 3D Destruction Physics (Rapier WASM)',
          'R1 Presentation Studio 4.0 with verifiable offline .r1pt packages and browser /play player',
          'R1Tube educational video hub and creator studio',
          'Gamified XP, streaks, and cohort leaderboard separated from academic mastery',
          'Full trilingual UI: English, French, and Arabic with native RTL support',
          'Cross-platform: Web app, Windows Electron Desktop app, and Android Expo mobile app',
        ],
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
          availability: 'https://schema.org/InStock',
        },
        author: { '@id': ORG_ID },
        creator: { '@id': FOUNDER_ID },
        publisher: { '@id': ORG_ID },
      },
      buildFounderNode(),
    ],
  };
}

export function buildWebPageJsonLd(opts: {
  path: string;
  name?: string;
  description: string;
  speakableSelectors?: string[];
  aboutSoftware?: boolean;
}) {
  const url = opts.path === '/' ? `${SITE_URL}/` : `${SITE_URL}${opts.path}`;
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    url,
    name: opts.name ?? SITE_TITLE,
    description: opts.description,
    inLanguage: [...R1_PLATFORM_STATS.languageCodes],
    isPartOf: { '@id': WEBSITE_ID },
    publisher: { '@id': ORG_ID },
    ...(opts.aboutSoftware ? { about: { '@id': APP_ID } } : {}),
    ...(opts.speakableSelectors && opts.speakableSelectors.length > 0
      ? {
          speakable: {
            '@type': 'SpeakableSpecification',
            cssSelector: opts.speakableSelectors,
          },
        }
      : {}),
  };
}

export function buildBreadcrumbJsonLd(
  items: readonly { name: string; path: string }[],
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.path === '/' ? `${SITE_URL}/` : `${SITE_URL}${item.path}`,
    })),
  };
}

export function buildFaqPageJsonLd(entries: readonly FaqEntry[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    '@id': `${SITE_URL}/faq#faqpage`,
    url: `${SITE_URL}/faq`,
    isPartOf: { '@id': WEBSITE_ID },
    mainEntity: entries.map((entry) => ({
      '@type': 'Question',
      name: entry.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: entry.answer,
      },
    })),
  };
}

export function buildPlayerAppJsonLd(opts: {
  path: string;
  name: string;
  description: string;
}) {
  const url = `${SITE_URL}${opts.path}`;
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    '@id': `${url}#webapp`,
    name: opts.name,
    url,
    description: opts.description,
    applicationCategory: 'EducationalApplication',
    operatingSystem: 'Any (modern desktop or mobile browser)',
    isAccessibleForFree: true,
    isPartOf: { '@id': WEBSITE_ID },
    publisher: { '@id': ORG_ID },
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
    },
    featureList: [
      'Opens self-contained .r1pt presentation packages directly in the browser',
      'SHA-256 package integrity verification',
      'Ed25519 digital signature checks',
      'Sandboxed offline HTML/CSS/3D slide playback with zero installation required',
    ],
  };
}
