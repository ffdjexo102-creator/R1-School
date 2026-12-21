import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';
import { CREATOR } from '@/data/creator';
import { LOCALES } from '@/lib/i18n/config';
import { R1_DOMAIN_REGISTRY, R1_DOMAIN_REGISTRY_COUNT } from '@/lib/r1/domains/registry';
import {
  PUBLIC_INDEXABLE_PATHS,
  R1_PLATFORM_STATS,
  SITE_ALTERNATE_NAMES,
  SITE_DESCRIPTION,
  SITE_TITLE,
  SITE_URL,
} from '@/lib/site-config';
import { R1_FAQ_ENTRIES } from './faq-data';
import {
  buildBreadcrumbJsonLd,
  buildFaqPageJsonLd,
  buildPlayerAppJsonLd,
  buildSiteGraphJsonLd,
  buildWebPageJsonLd,
  serializeJsonLd,
} from './schema';

const REPO_ROOT = process.cwd();

describe('R1 University SEO/GEO configuration', () => {
  it('keeps platform statistics aligned with the actual repository', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
    const phetCount = fs
      .readdirSync(path.join(REPO_ROOT, 'public/phet/sims'), { withFileTypes: true })
      .filter((d) => d.isDirectory()).length;
    const r1SimCount = fs
      .readdirSync(path.join(REPO_ROOT, 'public/r1sims'), { withFileTypes: true })
      .filter((d) => d.isDirectory()).length;
    const completeDomains = R1_DOMAIN_REGISTRY.filter(
      (d) => d.assessment_coverage === 'complete',
    ).length;

    expect(R1_PLATFORM_STATS.version).toBe(pkg.version);
    expect(R1_PLATFORM_STATS.learningDomains).toBe(R1_DOMAIN_REGISTRY_COUNT);
    expect(R1_PLATFORM_STATS.fullySeededDiagnosticDomains).toBe(completeDomains);
    expect(R1_PLATFORM_STATS.phetSimulations).toBe(phetCount);
    expect(R1_PLATFORM_STATS.r1CustomSimulations).toBe(r1SimCount);
    expect(R1_PLATFORM_STATS.totalSimulations).toBe(phetCount + r1SimCount);
    expect(R1_PLATFORM_STATS.languages).toBe(LOCALES.length);
  });

  it('includes both R1 University and R1 Univercity in core identity metadata', () => {
    expect(SITE_TITLE).toContain('R1 University');
    expect(SITE_TITLE).toContain('R1 Univercity');
    expect(SITE_TITLE.length).toBeGreaterThanOrEqual(40);
    expect(SITE_TITLE.length).toBeLessThanOrEqual(65);

    expect(SITE_DESCRIPTION).toContain('R1 University');
    expect(SITE_DESCRIPTION).toContain('R1 Univercity');
    expect(SITE_DESCRIPTION.length).toBeGreaterThanOrEqual(130);
    expect(SITE_DESCRIPTION.length).toBeLessThanOrEqual(165);

    expect(SITE_ALTERNATE_NAMES).toContain('R1 Univercity');
    expect(SITE_ALTERNATE_NAMES).toContain('جامعة R1');
  });

  it('builds a factual, XSS-safe site-wide JSON-LD @graph without fake ratings', () => {
    const graph = buildSiteGraphJsonLd();
    const serialized = serializeJsonLd(graph);
    expect(() => JSON.parse(serialized)).not.toThrow();

    const byType = new Map(graph['@graph'].map((n) => [n['@type'], n]));
    expect(byType.has('WebSite')).toBe(true);
    expect(byType.has('EducationalOrganization')).toBe(true);
    expect(byType.has('SoftwareApplication')).toBe(true);
    expect(byType.has('Person')).toBe(true);

    const org = byType.get('EducationalOrganization') as Record<string, unknown>;
    expect(org.alternateName).toContain('R1 Univercity');
    expect(org.sameAs).toEqual(CREATOR.socials.map((s) => s.url));
    expect(org.description).toMatch(/Carnegie/i);

    const software = byType.get('SoftwareApplication') as Record<string, unknown>;
    expect(software.alternateName).toContain('R1 Univercity');
    expect(software.aggregateRating).toBeUndefined();
    expect(software.review).toBeUndefined();
    expect(software.isAccessibleForFree).toBe(true);

    // Ensure `<` is escaped against script-tag breakout.
    expect(serializeJsonLd({ note: '</script><script>alert(1)</script>' })).not.toContain('<');
  });

  it('builds valid FAQPage, WebPage, BreadcrumbList, and WebApplication schemas', () => {
    const faq = buildFaqPageJsonLd(R1_FAQ_ENTRIES);
    expect(faq['@type']).toBe('FAQPage');
    expect(faq.mainEntity).toHaveLength(R1_FAQ_ENTRIES.length);
    expect(
      faq.mainEntity.some((q) => q.name.toLowerCase().includes('carnegie')),
    ).toBe(true);
    expect(
      faq.mainEntity.some((q) => q.acceptedAnswer.text.includes('منصة R1 University')),
    ).toBe(true);

    const webPage = buildWebPageJsonLd({
      path: '/about',
      name: 'About',
      description: 'Desc',
      speakableSelectors: ['h1'],
      aboutSoftware: true,
    });
    expect(webPage.url).toBe(`${SITE_URL}/about`);
    expect(webPage.speakable).toEqual({
      '@type': 'SpeakableSpecification',
      cssSelector: ['h1'],
    });

    const crumbs = buildBreadcrumbJsonLd([
      { name: 'Home', path: '/' },
      { name: 'FAQ', path: '/faq' },
    ]);
    expect(crumbs.itemListElement).toHaveLength(2);
    expect(crumbs.itemListElement[1].position).toBe(2);

    const player = buildPlayerAppJsonLd({
      path: '/play',
      name: 'R1 Presentation Player',
      description: 'Browser player',
    });
    expect(player['@type']).toBe('WebApplication');
    expect(player.url).toBe(`${SITE_URL}/play`);
  });

  it('welcomes search and AI crawlers while disallowing private and share paths', () => {
    const config = robots();
    expect(config.sitemap).toBe(`${SITE_URL}/sitemap.xml`);
    const rules = Array.isArray(config.rules) ? config.rules : [config.rules];
    const agents = rules.map((r) => r.userAgent);

    for (const bot of [
      '*',
      'Googlebot',
      'Bingbot',
      'GPTBot',
      'OAI-SearchBot',
      'ChatGPT-User',
      'ClaudeBot',
      'Claude-SearchBot',
      'anthropic-ai',
      'PerplexityBot',
    ]) {
      expect(agents).toContain(bot);
    }

    for (const rule of rules) {
      expect(rule.allow).toContain('/');
      expect(rule.allow).toContain('/llms.txt');
      expect(rule.disallow).toContain('/api/');
      expect(rule.disallow).toContain('/auth/');
      expect(rule.disallow).toContain('/s/');
      expect(rule.disallow).toContain('/presentation/share/');
      expect(rule.disallow).toContain('/hosted-presentations/');
    }
  });

  it('lists every public canonical route in sitemap.xml with zero private paths', () => {
    const entries = sitemap();
    const urls = entries.map((e) => e.url);

    for (const p of PUBLIC_INDEXABLE_PATHS) {
      expect(urls).toContain(p === '/' ? `${SITE_URL}/` : `${SITE_URL}${p}`);
    }

    for (const entry of entries) {
      expect(entry.lastModified).toBeUndefined();
      expect(entry.url).not.toMatch(/\/(api|auth|s|dashboard|admin|teacher|presentation\/share)(\/|$)/);
    }
  });

  it('ships llms.txt, llms-full.txt, and 1200x630 og-image.png in public/', () => {
    const llms = fs.readFileSync(path.join(REPO_ROOT, 'public/llms.txt'), 'utf8');
    const llmsFull = fs.readFileSync(path.join(REPO_ROOT, 'public/llms-full.txt'), 'utf8');

    for (const doc of [llms, llmsFull]) {
      expect(doc).toContain('R1 University');
      expect(doc).toContain('R1 Univercity');
      expect(doc).toContain(SITE_URL);
      expect(doc).toContain('Carnegie');
      expect(doc).toContain('جامعة R1');
    }

    const ogBytes = fs.readFileSync(path.join(REPO_ROOT, 'public/og-image.png'));
    expect(ogBytes.length).toBeGreaterThan(10_000);
    // PNG IHDR width/height bytes (big-endian uint32 at offsets 16 and 20)
    expect(ogBytes.readUInt32BE(16)).toBe(1200);
    expect(ogBytes.readUInt32BE(20)).toBe(630);
  });
});
