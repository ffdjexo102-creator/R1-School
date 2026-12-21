import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { PublicPageShell } from '@/components/seo/PublicPageShell';
import { JsonLd } from '@/components/seo/JsonLd';
import { R1_FAQ_ENTRIES } from '@/lib/seo/faq-data';
import {
  buildBreadcrumbJsonLd,
  buildFaqPageJsonLd,
  buildWebPageJsonLd,
} from '@/lib/seo/schema';
import { openGraphFor, twitterFor } from '@/lib/site-config';

const FAQ_TITLE = 'FAQ — R1 University (R1 Univercity) Learning Platform';
const FAQ_DESCRIPTION =
  'Answers about R1 University (R1 Univercity): how it differs from Carnegie R1 universities, AI Tutor, 183 simulations, .r1pt Studio, pricing, Arabic RTL & apps.';

export const metadata: Metadata = {
  title: FAQ_TITLE,
  description: FAQ_DESCRIPTION,
  alternates: { canonical: '/faq' },
  openGraph: openGraphFor(FAQ_TITLE, FAQ_DESCRIPTION, '/faq'),
  twitter: twitterFor(FAQ_TITLE, FAQ_DESCRIPTION),
};

const CATEGORIES = ['Identity', 'Features', 'Platform & Pricing', 'Multilingual'] as const;

export default function FaqPage() {
  return (
    <PublicPageShell
      currentPath="/faq"
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'FAQ' },
      ]}
    >
      <JsonLd
        data={buildWebPageJsonLd({
          path: '/faq',
          name: FAQ_TITLE,
          description: FAQ_DESCRIPTION,
          aboutSoftware: true,
          speakableSelectors: ['h1', '.summary', '.faq-answer'],
        })}
      />
      <JsonLd data={buildFaqPageJsonLd(R1_FAQ_ENTRIES)} />
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'FAQ', path: '/faq' },
        ])}
      />

      <article className="space-y-10">
        <header className="space-y-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--color-text-accent)]">
            Answers &amp; Entity Reference
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-[var(--color-text-primary)] md:text-5xl">
            Frequently Asked Questions
          </h1>
          <p className="summary max-w-3xl text-base leading-relaxed text-[var(--color-text-secondary)] md:text-lg">
            Direct answers about <strong className="text-[var(--color-text-primary)]">R1 University</strong>{' '}
            (also searched as <strong className="text-[var(--color-text-primary)]">R1 Univercity</strong>),
            its AI tutor, simulations, <code>.r1pt</code> presentation player, platform support, and
            how it differs from U.S. Carnegie R1 research universities.
          </p>
          <nav aria-label="FAQ categories" className="pt-2">
            <ul className="flex flex-wrap gap-2">
              {CATEGORIES.map((category) => (
                <li key={category}>
                  <a
                    href={`#category-${category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                    className="inline-block rounded-full border border-[var(--color-border)] bg-[var(--color-background-card)] px-3.5 py-1.5 text-xs font-medium text-[var(--color-text-secondary)] transition-colors hover:border-[var(--color-border-emphasized)] hover:text-[var(--color-text-primary)]"
                  >
                    {category}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </header>

        <div className="space-y-10">
          {CATEGORIES.map((category) => {
            const entries = R1_FAQ_ENTRIES.filter((item) => item.category === category);
            const headingId = `category-${category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
            return (
              <section key={category} id={headingId} aria-labelledby={`${headingId}-title`} className="space-y-4">
                <h2
                  id={`${headingId}-title`}
                  className="text-xl font-semibold tracking-tight text-[var(--color-text-primary)]"
                >
                  {category}
                </h2>
                <div className="divide-y divide-[var(--color-border)] rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] px-6">
                  {entries.map((entry) => {
                    const isArabic = entry.id === 'arabic-summary';
                    return (
                      <article
                        key={entry.id}
                        id={entry.id}
                        dir={isArabic ? 'rtl' : undefined}
                        lang={isArabic ? 'ar' : undefined}
                        className={isArabic ? 'py-5 text-right' : 'py-5'}
                      >
                        <h3 className="text-base font-semibold text-[var(--color-text-primary)]">
                          {entry.question}
                        </h3>
                        <p className="faq-answer mt-2 text-sm leading-relaxed text-[var(--color-text-secondary)]">
                          {entry.answer}
                        </p>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        <section className="flex flex-col gap-4 rounded-[var(--radius-container,12px)] border border-[var(--color-border-emphasized)] bg-[var(--color-background-card)] p-6 sm:flex-row sm:items-center sm:justify-between md:p-8">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-tight">Still exploring R1 University?</h2>
            <p className="text-sm text-[var(--color-text-secondary)]">
              Read the official platform profile on{' '}
              <Link href="/about" className="text-[var(--color-text-accent)] underline underline-offset-4">
                /about
              </Link>{' '}
              or inspect all 40 domains on{' '}
              <Link href="/features" className="text-[var(--color-text-accent)] underline underline-offset-4">
                /features
              </Link>
              .
            </p>
          </div>
          <Link
            href="/auth/signup"
            className="inline-flex shrink-0 items-center gap-2 rounded-[var(--radius-element,8px)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--color-on-accent)] transition-opacity hover:opacity-90"
          >
            Create Free Account
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>
      </article>
    </PublicPageShell>
  );
}
