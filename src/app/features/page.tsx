import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { R1_DOMAIN_REGISTRY } from '@/lib/r1/domains/registry';
import { PublicPageShell } from '@/components/seo/PublicPageShell';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildBreadcrumbJsonLd, buildWebPageJsonLd } from '@/lib/seo/schema';
import {
  R1_PLATFORM_STATS,
  openGraphFor,
  twitterFor,
} from '@/lib/site-config';

const FEATURES_TITLE = 'R1 University Features — AI Tutor, 183 Sims & Studio 4.0';
const FEATURES_DESCRIPTION =
  'Explore R1 University (R1 Univercity): 40 learning domains, Gemini AI Tutor, 109 PhET + 74 custom R1 simulations, 3 engineering labs, .r1pt Studio & R1Tube.';

export const metadata: Metadata = {
  title: FEATURES_TITLE,
  description: FEATURES_DESCRIPTION,
  alternates: { canonical: '/features' },
  openGraph: openGraphFor(FEATURES_TITLE, FEATURES_DESCRIPTION, '/features'),
  twitter: twitterFor(FEATURES_TITLE, FEATURES_DESCRIPTION),
};

const CAPABILITY_MATRIX = [
  {
    surface: 'Curriculum & Diagnostic Engine',
    capability: 'Stage 1–4 progression, welcome diagnostic placement, focus areas, prerequisite graphs',
    scope: `${R1_PLATFORM_STATS.learningDomains} domains (${R1_PLATFORM_STATS.fullySeededDiagnosticDomains} complete seeded banks)`,
    access: 'Web, Windows, Android',
  },
  {
    surface: 'AI Tutor (Study Assistant)',
    capability: 'Google Gemini chat with personas, power presets, LaTeX math, PDF & image attachments',
    scope: '24/7 context-aware tutoring',
    access: 'Web, Windows, Android',
  },
  {
    surface: 'Interactive Simulations',
    capability: 'Locally hosted STEM simulations covering physics, chemistry, math, optics & quantum topics',
    scope: `${R1_PLATFORM_STATS.totalSimulations} total (${R1_PLATFORM_STATS.phetSimulations} PhET + ${R1_PLATFORM_STATS.r1CustomSimulations} R1 custom)`,
    access: 'Web, Windows',
  },
  {
    surface: 'Engineering Workspace Labs',
    capability: 'Interactive CAD modeling, Circuits lab, and 3D Destruction Physics (Rapier WASM)',
    scope: `${R1_PLATFORM_STATS.labs} specialized labs`,
    access: 'Web, Windows',
  },
  {
    surface: 'R1 Presentation Studio 4.0',
    capability: 'AI-authored HTML/CSS/3D decks packaged as SHA-256 + Ed25519 verified .r1pt files',
    scope: 'Sandboxed offline + browser playback',
    access: 'Studio + public /play player',
  },
  {
    surface: 'R1Tube',
    capability: 'Educational video channels, playlists, watch history, subscriptions & teacher studio',
    scope: 'Full learner & creator flow',
    access: 'Web, Windows, Android',
  },
  {
    surface: 'Gamification & Community',
    capability: 'XP awards, streaks, cohort leaderboard (teachers/admins excluded), community posts & chat',
    scope: 'Separated from academic mastery',
    access: 'Web, Windows, Android',
  },
  {
    surface: 'Languages & Themes',
    capability: 'Full server-rendered locale switching and curated light/dark editorial palettes',
    scope: `${R1_PLATFORM_STATS.languages} locales (en, fr, ar RTL) · ${R1_PLATFORM_STATS.themes} palettes × 2`,
    access: 'All platforms',
  },
] as const;

const STAT_CARDS = [
  { value: String(R1_PLATFORM_STATS.totalSimulations), label: 'Interactive Simulations', sub: `${R1_PLATFORM_STATS.phetSimulations} PhET + ${R1_PLATFORM_STATS.r1CustomSimulations} R1 custom` },
  { value: String(R1_PLATFORM_STATS.learningDomains), label: 'Registered Domains', sub: 'Stage 1–4 prerequisite graphs' },
  { value: String(R1_PLATFORM_STATS.labs), label: 'Engineering Labs', sub: 'CAD · Circuits · Rapier 3D' },
  { value: 'EN · FR · AR', label: 'Native Locales', sub: 'Full Arabic RTL from first paint' },
] as const;

export default function FeaturesPage() {
  return (
    <PublicPageShell
      currentPath="/features"
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'Features' },
      ]}
    >
      <JsonLd
        data={buildWebPageJsonLd({
          path: '/features',
          name: FEATURES_TITLE,
          description: FEATURES_DESCRIPTION,
          aboutSoftware: true,
          speakableSelectors: ['h1', '.summary'],
        })}
      />
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Features', path: '/features' },
        ])}
      />

      <article className="space-y-12">
        <header className="space-y-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--color-text-accent)]">
            Platform Capabilities · v{R1_PLATFORM_STATS.version}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-[var(--color-text-primary)] md:text-5xl">
            Everything Inside R1 University
          </h1>
          <p className="summary max-w-3xl text-base leading-relaxed text-[var(--color-text-secondary)] md:text-lg">
            R1 University (R1 Univercity) brings structured coursework, Gemini-powered AI tutoring,{' '}
            {R1_PLATFORM_STATS.totalSimulations} interactive simulations, specialized engineering
            labs, and verifiable <code>.r1pt</code> presentations into a single free educational
            platform across Web, Windows Desktop, and Android.
          </p>
        </header>

        {/* Verified Numbers */}
        <section aria-label="Platform statistics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STAT_CARDS.map((card) => (
            <div
              key={card.label}
              className="rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-5 shadow-[var(--shadow-low)]"
            >
              <p className="text-2xl font-semibold tracking-tight text-[var(--color-text-accent)]">
                {card.value}
              </p>
              <p className="mt-1 text-sm font-semibold text-[var(--color-text-primary)]">
                {card.label}
              </p>
              <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">{card.sub}</p>
            </div>
          ))}
        </section>

        {/* Capability Matrix Table */}
        <section aria-labelledby="matrix-heading" className="space-y-4">
          <h2 id="matrix-heading" className="text-2xl font-semibold tracking-tight">
            Platform Capability Matrix
          </h2>
          <div className="overflow-x-auto rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)]">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--color-border-emphasized)] text-xs uppercase tracking-[0.08em] text-[var(--color-text-secondary)]">
                  <th className="px-5 py-3.5 font-semibold">Surface</th>
                  <th className="px-5 py-3.5 font-semibold">Capabilities</th>
                  <th className="px-5 py-3.5 font-semibold">Verified Scope</th>
                  <th className="px-5 py-3.5 font-semibold">Availability</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)] text-[var(--color-text-secondary)]">
                {CAPABILITY_MATRIX.map((row) => (
                  <tr key={row.surface}>
                    <th className="px-5 py-4 align-top font-semibold text-[var(--color-text-primary)]">
                      {row.surface}
                    </th>
                    <td className="px-5 py-4 align-top">{row.capability}</td>
                    <td className="px-5 py-4 align-top font-medium text-[var(--color-text-primary)]">
                      {row.scope}
                    </td>
                    <td className="px-5 py-4 align-top whitespace-nowrap">{row.access}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* All 40 Canonical Domains */}
        <section aria-labelledby="domains-heading" className="space-y-4">
          <div className="space-y-2">
            <h2 id="domains-heading" className="text-2xl font-semibold tracking-tight">
              All {R1_DOMAIN_REGISTRY.length} Canonical Learning Domains
            </h2>
            <p className="max-w-3xl text-sm leading-relaxed text-[var(--color-text-secondary)]">
              Every domain below is registered inside R1 University&apos;s canonical domain registry
              with prerequisite graphs. Domains marked{' '}
              <strong className="text-[var(--color-text-primary)]">Complete diagnostics</strong>{' '}
              currently ship seeded question banks and skill graphs.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {R1_DOMAIN_REGISTRY.map((domain) => {
              const isComplete = domain.assessment_coverage === 'complete';
              return (
                <article
                  key={domain.slug}
                  className="flex flex-col justify-between rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
                        {domain.name}
                      </h3>
                      <span className="shrink-0 rounded-[var(--radius-inner,4px)] bg-[var(--color-background-muted)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--color-text-secondary)]">
                        {domain.category}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--color-text-secondary)]">
                      {domain.description}
                    </p>
                  </div>
                  <p className="mt-3 flex items-center gap-1.5 text-[11px] font-medium">
                    {isComplete ? (
                      <>
                        <CheckCircle2
                          className="h-3.5 w-3.5 text-[var(--color-text-accent)]"
                          aria-hidden="true"
                        />
                        <span className="text-[var(--color-text-accent)]">
                          Complete diagnostics
                        </span>
                      </>
                    ) : (
                      <span className="text-[var(--color-text-secondary)]">
                        Registered curriculum graph
                      </span>
                    )}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        {/* Cross-platform & CTA */}
        <section className="flex flex-col gap-5 rounded-[var(--radius-container,12px)] border border-[var(--color-border-emphasized)] bg-[var(--color-background-card)] p-6 sm:flex-row sm:items-center sm:justify-between md:p-8">
          <div className="space-y-1.5">
            <h2 className="text-xl font-semibold tracking-tight">Try the .r1pt Player or Join Free</h2>
            <p className="max-w-xl text-sm text-[var(--color-text-secondary)]">
              Inspect a self-contained presentation directly in your browser without an account, or
              create a free R1 University account to start your welcome diagnostic.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/play"
              className="rounded-[var(--radius-element,8px)] border border-[var(--color-border-emphasized)] px-4 py-2.5 text-sm font-semibold text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-overlay-hover)]"
            >
              Open /play
            </Link>
            <Link
              href="/auth/signup"
              className="inline-flex items-center gap-2 rounded-[var(--radius-element,8px)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--color-on-accent)] transition-opacity hover:opacity-90"
            >
              Create Free Account
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </article>
    </PublicPageShell>
  );
}
