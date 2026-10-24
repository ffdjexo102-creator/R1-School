import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Code2, ExternalLink, Instagram, MapPin, Wrench, Youtube } from 'lucide-react';
import { CREATOR } from '@/data/creator';
import { openGraphFor, twitterFor } from '@/lib/site-config';

const chip = 'rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-white/65';
const label = 'text-[0.65rem] font-medium uppercase tracking-[0.22em] text-white/40';

const SOCIAL_ICONS: Record<string, typeof Youtube> = { Instagram, YouTube: Youtube };

const PORTFOLIO_TITLE = `Portfolio — ${CREATOR.creatorName}`;
const PORTFOLIO_DESCRIPTION = `Selected projects and profile of ${CREATOR.name}, ${CREATOR.role} (${CREATOR.age}) from ${CREATOR.country}.`;

export const metadata: Metadata = {
  title: PORTFOLIO_TITLE,
  description: PORTFOLIO_DESCRIPTION,
  alternates: { canonical: '/portfolio' },
  openGraph: openGraphFor(PORTFOLIO_TITLE, PORTFOLIO_DESCRIPTION, '/portfolio'),
  twitter: twitterFor(PORTFOLIO_TITLE, PORTFOLIO_DESCRIPTION),
};

export default function PortfolioPage() {
  return (
    <main className="relative min-h-screen overflow-x-clip bg-[#0A0A0A] px-6 py-10 text-white md:px-16">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(60% 50% at 50% 0%, rgba(59,130,246,0.10), transparent 70%)',
        }}
      />

      <div className="relative z-10 mx-auto w-full max-w-4xl">
        {/* Back */}
        <Link
          href="/"
          className="group inline-flex items-center gap-2 text-sm text-white/50 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4 transition-transform duration-300 group-hover:-translate-x-1" />
          Back to R1 University
        </Link>

        {/* Header */}
        <header className="mt-10 flex flex-col items-start gap-8 sm:flex-row sm:items-center">
          <img
            src="/Owner.jpg"
            alt={`${CREATOR.name} — ${CREATOR.role}`}
            className="h-36 w-36 shrink-0 rounded-3xl border border-white/10 object-cover shadow-[0_20px_60px_-20px_rgba(59,130,246,0.35)]"
          />
          <div>
            <p className="text-[0.7rem] font-medium uppercase tracking-[0.3em] text-blue-300">
              Portfolio — {CREATOR.creatorName}
            </p>
            <h1 className="mt-2 text-4xl font-bold tracking-tight md:text-5xl">{CREATOR.name}</h1>
            <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/60">
              <span>{CREATOR.role}</span>
              <span className="h-1 w-1 rounded-full bg-white/25" />
              <span className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" /> {CREATOR.age} · {CREATOR.country}
              </span>
              <span className="h-1 w-1 rounded-full bg-white/25" />
              <span>{CREATOR.grade}</span>
            </p>
          </div>
        </header>

        {/* Projects */}
        <section className="mt-14">
          <h2 className="text-xl font-semibold tracking-tight">Selected Work</h2>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {CREATOR.projects.map((p) => (
              <article
                key={p.name}
                className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-6 transition-colors duration-300 hover:border-white/20"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-semibold text-white/95">{p.name}</h3>
                    <span className="text-[0.6rem] font-medium uppercase tracking-[0.18em] text-white/30">
                      {p.tag}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-white/50">{p.description}</p>
                </div>
                <span className="mt-6 inline-flex items-center gap-1.5 text-xs text-white/40">
                  Under development
                  <ExternalLink className="h-3 w-3" />
                </span>
              </article>
            ))}
          </div>
        </section>

        {/* Stack */}
        <section className="mt-14">
          <h2 className="text-xl font-semibold tracking-tight">Stack</h2>
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            {(['languages', 'frameworks', 'tools'] as const).map((group) => (
              <div
                key={group}
                className="rounded-2xl border border-white/10 bg-white/[0.03] p-5"
              >
                <p className={`${label} flex items-center gap-1.5 capitalize`}>
                  {group === 'languages' ? (
                    <Code2 className="h-3 w-3" />
                  ) : group === 'tools' ? (
                    <Wrench className="h-3 w-3" />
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
        <section className="mt-14 flex flex-col items-start gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Connect</h2>
            <p className="mt-1 text-sm text-white/50">Updates, experiments and builds under {CREATOR.creatorName}.</p>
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
                  className="group flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-white/70 transition-colors duration-300 hover:border-white/25 hover:text-white"
                >
                  <Icon className="h-4 w-4 text-white/50 transition-colors group-hover:text-blue-300" />
                  {s.handle}
                </a>
              );
            })}
          </div>
        </section>

        {/* CTA back to platform */}
        <section className="mt-16 rounded-3xl border border-white/10 bg-white/[0.03] p-10 text-center">
          <h2 className="text-2xl font-bold tracking-tight">See the flagship build</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-white/50">
            R1 University is the platform the {CREATOR.role.toLowerCase()} built — an AI-powered education
            experience.
          </p>
          <Link
            href="/"
            className="group mt-6 inline-flex items-center justify-center gap-2 rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-slate-950 shadow-[0_10px_30px_-10px_rgba(255,255,255,0.35)] transition-all duration-300 hover:-translate-y-0.5 hover:bg-slate-100"
          >
            Explore R1 University
            <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
          </Link>
        </section>
      </div>
    </main>
  );
}