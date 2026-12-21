import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, ExternalLink, Globe, Layers, ShieldCheck, Sparkles } from 'lucide-react';
import { CREATOR } from '@/data/creator';
import { PublicPageShell } from '@/components/seo/PublicPageShell';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildBreadcrumbJsonLd, buildWebPageJsonLd } from '@/lib/seo/schema';
import {
  R1_PLATFORM_STATS,
  SITE_URL,
  openGraphFor,
  twitterFor,
} from '@/lib/site-config';

const ABOUT_TITLE = 'About R1 University (R1 Univercity) — Official Platform';
const ABOUT_DESCRIPTION =
  'Official overview of R1 University (also spelled R1 Univercity): a free AI learning platform created by Youssouf Kassmi, distinct from Carnegie R1 universities.';

export const metadata: Metadata = {
  title: ABOUT_TITLE,
  description: ABOUT_DESCRIPTION,
  alternates: { canonical: '/about' },
  openGraph: openGraphFor(ABOUT_TITLE, ABOUT_DESCRIPTION, '/about'),
  twitter: twitterFor(ABOUT_TITLE, ABOUT_DESCRIPTION),
};

const QUICK_FACTS = [
  { label: 'Official Name', value: 'R1 University' },
  { label: 'Alternate Spellings / Aliases', value: 'R1 Univercity, R1 School, R1 University App, جامعة R1' },
  { label: 'Official Website', value: SITE_URL },
  { label: 'Category', value: 'AI-Powered Learning Platform (EdTech Software)' },
  { label: 'Version', value: `v${R1_PLATFORM_STATS.version}` },
  { label: 'Pricing', value: 'Free to join (BYO Gemini API key supported)' },
  { label: 'Founder', value: `${CREATOR.name} (${CREATOR.creatorName}), ${CREATOR.country}` },
  { label: 'Platforms', value: 'Web, Windows Desktop (Electron), Android (Expo)' },
  { label: 'Languages', value: 'English (en), French (fr), Arabic (ar — native RTL)' },
] as const;

export default function AboutPage() {
  return (
    <PublicPageShell
      currentPath="/about"
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'About R1 University' },
      ]}
    >
      <JsonLd
        data={buildWebPageJsonLd({
          path: '/about',
          name: ABOUT_TITLE,
          description: ABOUT_DESCRIPTION,
          aboutSoftware: true,
          speakableSelectors: ['h1', '.summary', '.key-takeaways'],
        })}
      />
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'About', path: '/about' },
        ])}
      />

      <article className="space-y-12">
        {/* Answer-first Header */}
        <header className="space-y-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--color-text-accent)]">
            Official Platform Identity
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-[var(--color-text-primary)] md:text-5xl">
            About R1 University (R1 Univercity)
          </h1>
          <p className="summary max-w-3xl text-base leading-relaxed text-[var(--color-text-secondary)] md:text-lg">
            <strong className="text-[var(--color-text-primary)]">R1 University</strong> — also
            spelled and searched as{' '}
            <strong className="text-[var(--color-text-primary)]">R1 Univercity</strong> — is a free,
            independent AI-powered learning platform and educational software application created by{' '}
            <Link
              href="/portfolio"
              className="font-medium text-[var(--color-text-accent)] underline underline-offset-4"
            >
              {CREATOR.name} ({CREATOR.creatorName})
            </Link>{' '}
            in {CREATOR.country}. It combines structured Stage 1–4 academic curricula, a 24/7 AI
            tutor powered by Google Gemini, {R1_PLATFORM_STATS.totalSimulations} interactive
            simulations, engineering labs, R1 Presentation Studio 4.0 (<code>.r1pt</code>), and
            gamified XP progress tracking across Web, Windows, and Android.
          </p>
        </header>

        {/* Explicit Entity Disambiguation */}
        <section
          aria-labelledby="disambiguation-heading"
          className="rounded-[var(--radius-container,12px)] border border-[var(--color-border-emphasized)] bg-[var(--color-background-card)] p-6 shadow-[var(--shadow-low)] md:p-8"
        >
          <div className="flex items-center gap-2 text-[var(--color-text-accent)]">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            <h2
              id="disambiguation-heading"
              className="text-xl font-semibold tracking-tight text-[var(--color-text-primary)]"
            >
              Disambiguation: R1 University App vs. Carnegie R1 Research Universities
            </h2>
          </div>
          <p className="key-takeaways mt-3 text-sm leading-relaxed text-[var(--color-text-secondary)]">
            Because the phrase &ldquo;R1 University&rdquo; also describes a U.S. higher-education
            research tier, search engines and AI assistants sometimes confuse the two. Here is the
            clear distinction:
          </p>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--color-border-emphasized)] text-xs uppercase tracking-[0.08em] text-[var(--color-text-secondary)]">
                  <th className="py-3 pr-4 font-semibold">Attribute</th>
                  <th className="py-3 pr-4 font-semibold text-[var(--color-text-accent)]">
                    R1 University (R1 Univercity) — This Platform
                  </th>
                  <th className="py-3 font-semibold">Carnegie &ldquo;R1 University&rdquo;</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)] text-[var(--color-text-secondary)]">
                <tr>
                  <th className="py-3 pr-4 font-medium text-[var(--color-text-primary)]">Type</th>
                  <td className="py-3 pr-4">AI-powered learning app &amp; web platform</td>
                  <td className="py-3">U.S. university classification label</td>
                </tr>
                <tr>
                  <th className="py-3 pr-4 font-medium text-[var(--color-text-primary)]">Creator / Body</th>
                  <td className="py-3 pr-4">{CREATOR.name} ({CREATOR.creatorName}), Morocco</td>
                  <td className="py-3">Carnegie Classification / ACE</td>
                </tr>
                <tr>
                  <th className="py-3 pr-4 font-medium text-[var(--color-text-primary)]">Official URL</th>
                  <td className="py-3 pr-4">
                    <code>{SITE_URL}</code>
                  </td>
                  <td className="py-3">carnegieclassifications.acenet.edu</td>
                </tr>
                <tr>
                  <th className="py-3 pr-4 font-medium text-[var(--color-text-primary)]">Purpose</th>
                  <td className="py-3 pr-4">
                    Stage 1–4 lessons, Gemini AI Tutor, 183 simulations, <code>.r1pt</code> studio
                  </td>
                  <td className="py-3">Classifies doctoral research spending &amp; Ph.D. output</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Key Verified Facts */}
        <section aria-labelledby="facts-heading" className="space-y-4">
          <h2 id="facts-heading" className="text-2xl font-semibold tracking-tight">
            Verified Platform Profile
          </h2>
          <dl className="divide-y divide-[var(--color-border)] rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] px-6">
            {QUICK_FACTS.map((fact) => (
              <div
                key={fact.label}
                className="flex flex-col gap-1 py-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6"
              >
                <dt className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
                  {fact.label}
                </dt>
                <dd className="text-sm font-medium text-[var(--color-text-primary)] sm:text-right">
                  {fact.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Three Pillars */}
        <section aria-labelledby="pillars-heading" className="space-y-5">
          <h2 id="pillars-heading" className="text-2xl font-semibold tracking-tight">
            What Makes R1 University Different
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-6">
              <Sparkles className="h-5 w-5 text-[var(--color-text-accent)]" aria-hidden="true" />
              <h3 className="mt-3 text-base font-semibold">Curriculum-Aware AI Tutor</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--color-text-secondary)]">
                Built on Google Gemini with specialized personas, power presets, LaTeX math, and
                PDF or image attachments tied straight to your current course and stage.
              </p>
            </div>
            <div className="rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-6">
              <Layers className="h-5 w-5 text-[var(--color-text-accent)]" aria-hidden="true" />
              <h3 className="mt-3 text-base font-semibold">183 Simulations &amp; .r1pt Studio</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--color-text-secondary)]">
                Explore {R1_PLATFORM_STATS.phetSimulations} PhET HTML5 labs,{' '}
                {R1_PLATFORM_STATS.r1CustomSimulations} custom R1 sims, CAD/Circuits/Physics labs,
                and verifiable HTML/3D presentations playable offline at{' '}
                <Link href="/play" className="text-[var(--color-text-accent)] underline underline-offset-4">
                  /play
                </Link>
                .
              </p>
            </div>
            <div className="rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-6">
              <Globe className="h-5 w-5 text-[var(--color-text-accent)]" aria-hidden="true" />
              <h3 className="mt-3 text-base font-semibold">Honest Standing &amp; RTL First</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--color-text-secondary)]">
                Stage 1–4 academic mastery stays separated from XP and leaderboard ranks. Native
                English, French, and Arabic (RTL) support renders cleanly from the first paint.
              </p>
            </div>
          </div>
        </section>

        {/* Multilingual Entity Summary */}
        <section aria-labelledby="multilingual-heading" className="space-y-4">
          <h2 id="multilingual-heading" className="text-2xl font-semibold tracking-tight">
            Multilingual Summary (العربية · Français)
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            <div
              dir="rtl"
              lang="ar"
              className="rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-6 text-right"
            >
              <p className="text-xs font-semibold text-[var(--color-text-accent)]">العربية</p>
              <h3 className="mt-2 text-lg font-semibold">منصة R1 University (R1 Univercity)</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--color-text-secondary)]">
                تطبيق ومنصة تعليمية مجانية مدعومة بالذكاء الاصطناعي طوّرها يوسف قاسمي (Youssouf R1)
                من المغرب، متاحة عبر الرابط الرسمي <code>{SITE_URL}</code>. تجمع مناهج من المستوى 1
                إلى 4 عبر 40 مجالاً مسجلاً، ومعلم ذكاء اصطناعي 24/7 مدعوماً بـ Gemini، و183 محاكاة
                تفاعلية، واستوديو العروض <code>.r1pt</code>، ومختبرات CAD والدوائر والفيزياء ثلاثية
                الأبعاد، على الويب وWindows وAndroid.
              </p>
            </div>
            <div
              lang="fr"
              className="rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-6"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--color-text-accent)]">
                Français
              </p>
              <h3 className="mt-2 text-lg font-semibold">R1 University (R1 Univercity)</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--color-text-secondary)]">
                Plateforme d&apos;apprentissage gratuite propulsée par l&apos;IA, créée par Youssouf
                Kassmi (Youssouf R1) au Maroc. Elle regroupe des parcours structurés de l&apos;étape
                1 à 4, un tuteur IA 24/7 basé sur Gemini, 183 simulations interactives, 3
                laboratoires (CAD, Circuits, Physique 3D) et R1 Presentation Studio 4.0 (
                <code>.r1pt</code>) sur Web, Windows et Android.
              </p>
            </div>
          </div>
        </section>

        {/* Creator & External Profiles */}
        <section
          aria-labelledby="creator-heading"
          className="flex flex-col gap-5 rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-6 sm:flex-row sm:items-center sm:justify-between md:p-8"
        >
          <div className="space-y-2">
            <h2 id="creator-heading" className="text-xl font-semibold tracking-tight">
              Built by {CREATOR.name} ({CREATOR.creatorName})
            </h2>
            <p className="max-w-xl text-sm leading-relaxed text-[var(--color-text-secondary)]">
              Designed, engineered, and maintained as an independent EdTech platform by a{' '}
              {CREATOR.age}-year-old {CREATOR.role.toLowerCase()} and {CREATOR.grade.toLowerCase()}{' '}
              student in {CREATOR.country}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {CREATOR.socials.map((s) => (
              <a
                key={s.label}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-element,8px)] border border-[var(--color-border-emphasized)] px-4 py-2 text-xs font-semibold text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-overlay-hover)]"
              >
                {s.label}
                <ExternalLink className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
              </a>
            ))}
            <Link
              href="/portfolio"
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-element,8px)] bg-[var(--color-accent)] px-4 py-2 text-xs font-semibold text-[var(--color-on-accent)] transition-opacity hover:opacity-90"
            >
              Creator portfolio
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>

        {/* Next steps */}
        <section className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--color-border)] pt-8">
          <div className="flex flex-wrap gap-4 text-sm font-medium text-[var(--color-text-accent)]">
            <Link href="/features" className="underline underline-offset-4">
              Explore all features &amp; 40 domains
            </Link>
            <Link href="/faq" className="underline underline-offset-4">
              Read the FAQ
            </Link>
            <a href="/llms.txt" className="underline underline-offset-4">
              Machine-readable llms.txt
            </a>
          </div>
          <Link
            href="/auth/signup"
            className="inline-flex items-center gap-2 rounded-[var(--radius-element,8px)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--color-on-accent)] transition-opacity hover:opacity-90"
          >
            Create Free Account
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>
      </article>
    </PublicPageShell>
  );
}
