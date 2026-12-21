import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Code2, ExternalLink, Instagram, MapPin, Wrench, Youtube } from 'lucide-react';
import { CREATOR } from '@/data/creator';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildBreadcrumbJsonLd, buildWebPageJsonLd } from '@/lib/seo/schema';
import { openGraphFor, twitterFor } from '@/lib/site-config';

const chip =
  'rounded-[var(--radius-full)] border border-[var(--color-border)] bg-[var(--color-background-muted)] px-3 py-1 text-xs font-medium text-[var(--color-text-primary)]';
const label =
  'text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]';

const SOCIAL_ICONS: Record<string, typeof Youtube> = { Instagram, YouTube: Youtube };

const PORTFOLIO_TITLE = `Portfolio — ${CREATOR.creatorName} (${CREATOR.name})`;
const PORTFOLIO_DESCRIPTION = `Profile and projects of ${CREATOR.name} (${CREATOR.creatorName}), creator of R1 University (R1 Univercity) — ${CREATOR.role} (${CREATOR.age}) from ${CREATOR.country}.`;

export const metadata: Metadata = {
  title: PORTFOLIO_TITLE,
  description: PORTFOLIO_DESCRIPTION,
  alternates: { canonical: '/portfolio' },
  openGraph: openGraphFor(PORTFOLIO_TITLE, PORTFOLIO_DESCRIPTION, '/portfolio'),
  twitter: twitterFor(PORTFOLIO_TITLE, PORTFOLIO_DESCRIPTION),
};

export default function PortfolioPage() {
  return (
    <main className="relative min-h-screen overflow-x-clip bg-[var(--color-background-body)] px-6 py-10 text-[var(--color-text-primary)] md:px-16">
      <JsonLd
        data={buildWebPageJsonLd({
          path: '/portfolio',
          name: PORTFOLIO_TITLE,
          description: PORTFOLIO_DESCRIPTION,
          aboutSoftware: true,
        })}
      />
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Portfolio', path: '/portfolio' },
        ])}
      />
      <div className="relative z-10 mx-auto w-full max-w-4xl">
        {/* Back */}
        <Link
          href="/"
          className="group inline-flex items-center gap-2 text-sm font-medium text-[var(--color-text-secondary)] transition-colors hover:text-[var(--color-text-primary)]"
        >
          <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-1" />
          Back to R1 University
        </Link>

        {/* Header */}
        <header className="mt-8 flex flex-col items-start gap-8 rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-6 shadow-[var(--shadow-low)] sm:flex-row sm:items-center sm:p-8">
          <img
            src="/Owner.jpg"
            alt={`${CREATOR.name} — ${CREATOR.role}`}
            className="h-32 w-32 shrink-0 rounded-[var(--radius-container,12px)] border border-[var(--color-border-emphasized)] object-cover shadow-[var(--shadow-med)]"
          />
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--color-text-accent)]">
              Portfolio — {CREATOR.creatorName}
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[var(--color-text-primary)] md:text-4xl">
              {CREATOR.name}
            </h1>
            <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--color-text-secondary)]">
              <span>{CREATOR.role}</span>
              <span className="h-1 w-1 rounded-full bg-[var(--color-border-emphasized)]" />
              <span className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" /> {CREATOR.age} · {CREATOR.country}
              </span>
              <span className="h-1 w-1 rounded-full bg-[var(--color-border-emphasized)]" />
              <span>{CREATOR.grade}</span>
            </p>
          </div>
        </header>

        {/* Projects */}
        <section className="mt-10">
          <h2 className="text-lg font-semibold tracking-tight text-[var(--color-text-primary)]">
            Selected Work
          </h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {CREATOR.projects.map((p) => (
              <article
                key={p.name}
                className="flex flex-col justify-between rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-6 shadow-[var(--shadow-low)] transition-colors hover:border-[var(--color-border-emphasized)]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-semibold text-[var(--color-text-primary)]">{p.name}</h3>
                    <span className="shrink-0 rounded-[var(--radius-inner,4px)] bg-[var(--color-accent-muted)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-accent)]">
                      {p.tag}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--color-text-secondary)]">
                    {p.description}
                  </p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)]">
                  Under development
                  <ExternalLink className="h-3 w-3" />
                </span>
              </article>
            ))}
          </div>
        </section>

        {/* Stack */}
        <section className="mt-10">
          <h2 className="text-lg font-semibold tracking-tight text-[var(--color-text-primary)]">Stack</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {(['languages', 'frameworks', 'tools'] as const).map((group) => (
              <div
                key={group}
                className="rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-5 shadow-[var(--shadow-low)]"
              >
                <p className={`${label} flex items-center gap-1.5`}>
                  {group === 'languages' ? (
                    <Code2 className="h-3.5 w-3.5" />
                  ) : group === 'tools' ? (
                    <Wrench className="h-3.5 w-3.5" />
                  ) : null}
                  {group}
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {CREATOR.stack[group].map((item) => (
                    <span key={item} className={chip}>
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Connect */}
        <section className="mt-10 flex flex-col items-start gap-4 rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-[var(--color-text-primary)]">Connect</h2>
            <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
              Updates, experiments and builds under {CREATOR.creatorName}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {CREATOR.socials.map((s) => {
              const Icon = SOCIAL_ICONS[s.label];
              if (!Icon) return null;
              return (
                <a
                  key={s.label}
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center gap-2 rounded-[var(--radius-element,8px)] border border-[var(--color-border-emphasized)] bg-[var(--color-background-surface)] px-4 py-2 text-sm font-medium text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-overlay-hover)]"
                >
                  <Icon className="h-4 w-4 text-[var(--color-icon-secondary)] transition-colors group-hover:text-[var(--color-icon-accent)]" />
                  {s.handle}
                </a>
              );
            })}
          </div>
        </section>

        {/* CTA */}
        <section className="mt-10 rounded-[var(--radius-container,12px)] border border-[var(--color-border-emphasized)] bg-[var(--color-background-surface)] p-8 text-center shadow-[var(--shadow-med)]">
          <h2 className="text-2xl font-semibold tracking-tight text-[var(--color-text-primary)]">
            See the flagship build
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[var(--color-text-secondary)]">
            R1 University is the platform the {CREATOR.role.toLowerCase()} built — an AI-powered education
            experience.
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center justify-center gap-2 rounded-[var(--radius-element,8px)] bg-[var(--color-accent)] px-6 py-2.5 text-sm font-semibold text-[var(--color-on-accent)] shadow-[var(--shadow-low)] transition-all hover:brightness-110"
          >
            Explore R1 University
            <ArrowRight className="h-4 w-4" />
          </Link>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-4 text-xs font-medium text-[var(--color-text-secondary)]">
            <Link href="/about" className="hover:text-[var(--color-text-primary)] underline underline-offset-4">
              About R1 University
            </Link>
            <Link href="/features" className="hover:text-[var(--color-text-primary)] underline underline-offset-4">
              Features
            </Link>
            <Link href="/faq" className="hover:text-[var(--color-text-primary)] underline underline-offset-4">
              FAQ
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
