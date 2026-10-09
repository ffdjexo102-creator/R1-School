// ─── Regression: the three previously-untranslated pages ────────────────────
// Simulation Library, Plans and AI Assistance shipped with hardcoded English, so
// switching the app language left most of their UI in the default language.
// This test walks the source of every component those pages render and fails if
// a user-visible literal is reintroduced — which is exactly how the bug returns.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { en, type Messages } from '@/lib/i18n/messages.en';
import { fr } from '@/lib/i18n/messages.fr';
import { ar } from '@/lib/i18n/messages.ar';

const root = join(__dirname, '..', '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

/** Components that make up the three pages. */
const PAGES: Record<string, string[]> = {
  'Simulation Library': [
    'src/components/phet/SimulationLibraryPage.tsx',
    'src/components/phet/SimulationCard.tsx',
  ],
  Plans: [
    'src/components/plans/PlansView.tsx',
    'src/components/plans/PlanCard.tsx',
    'src/components/plans/BillingToggle.tsx',
    'src/components/plans/CurrentPlanBanner.tsx',
    'src/components/plans/FeatureComparison.tsx',
    'src/components/plans/PromotionCheckout.tsx',
  ],
  'AI Assistance': ['src/app/(welcome)/connect-ai/page.tsx'],
};

/**
 * User-visible literals: JSX text nodes and string props that a reader sees.
 * Deliberately narrow — it ignores className/style/import/fetch/URL values, and
 * only flags Capitalised multi-word English, so identifiers and code comments
 * never trip it.
 */
function visibleLiterals(src: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();

  // JSX text between > and < (collapse whitespace).
  for (const m of src.matchAll(/>([^<>{}]+)</g)) {
    const text = m[1].replace(/\s+/g, ' ').trim();
    if (/^[A-Z][a-z]+\s+[a-zA-Z]/.test(text) && !seen.has(text)) {
      seen.add(text);
      found.push(text);
    }
  }

  // Visible string props: title/label/placeholder/aria-label/alt/body/legend.
  for (const m of src.matchAll(
    /\b(?:title|label|placeholder|aria-label|alt|legend|caption)="([^"]{6,})"/g,
  )) {
    const text = m[1].replace(/\s+/g, ' ').trim();
    if (/^[A-Z][a-z]+\s+[a-zA-Z]/.test(text) && !seen.has(text)) {
      seen.add(text);
      found.push(text);
    }
  }

  return found;
}

describe.each(Object.entries(PAGES))('%s has no hardcoded user-facing copy', (_page, files) => {
  it.each(files)('%s routes its visible strings through the catalogue', (rel) => {
    expect(visibleLiterals(read(rel))).toEqual([]);
  });
});

describe('the three pages translate in every supported language', () => {
  const keys = Object.keys(en).filter((k) =>
    /^(plans|lab|connectAi)\./.test(k),
  ) as (keyof Messages)[];

  it('covers the new namespaces in EN, FR and AR', () => {
    // Guards against a key being added to EN only — the typed catalogues make
    // that a compile error, and this makes it an explicit test too.
    expect(keys.length).toBeGreaterThan(200);
    for (const k of keys) {
      expect(fr[k], `fr:${k}`).toBeTruthy();
      expect(ar[k], `ar:${k}`).toMatch(/[\u0600-\u06FF]/);
    }
  });

  it('keeps interpolation placeholders intact across locales', () => {
    const ph = /\{(\w+)\}/g;
    for (const k of keys) {
      const src = new Set((en[k] as string).match(ph) ?? []);
      if (src.size === 0) continue;
      for (const [name, table] of [['fr', fr], ['ar', ar]] as const) {
        const got = new Set((table[k] as string).match(ph) ?? []);
        expect([...got].sort(), `${name}:${k}`).toEqual([...src].sort());
      }
    }
  });

  it('translates the page headings that were previously English-only', () => {
    for (const k of ['lab.title', 'plans.title', 'plans.kicker', 'connectAi.step'] as const) {
      expect((fr as Messages)[k]).not.toBe((en as Messages)[k]);
    }
    expect((ar as Messages)['lab.title']).toMatch(/[\u0600-\u06FF]/);
    expect((ar as Messages)['plans.title']).toMatch(/[\u0600-\u06FF]/);
  });

  it('gives every plan its own display name in each locale', () => {
    for (const plan of ['FREE', 'MAX', 'X-MAX', 'ULTRA MAX'] as const) {
      const k = `plans.name.${plan}` as keyof Messages;
      expect((en as Messages)[k]).toBeTruthy();
      expect((fr as Messages)[k]).toBeTruthy();
      expect((ar as Messages)[k]).toBeTruthy();
    }
  });
});