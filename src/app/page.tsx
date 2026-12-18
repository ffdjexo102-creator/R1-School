import CursorGlow from '@/components/landing/CursorGlow';
import LandingNav from '@/components/landing/LandingNav';
import LandingStage from '@/components/landing/LandingStage';
import AuthErrorNotice from '@/components/auth/AuthErrorNotice';
import HeroSection from '@/components/landing/HeroSection';
import ProductSection from '@/components/landing/ProductSection';
import TutorSection from '@/components/landing/TutorSection';
import LearnSection from '@/components/landing/LearnSection';
import ProgressSection from '@/components/landing/ProgressSection';
import CreatorSection from '@/components/landing/CreatorSection';
import FinalSection from '@/components/landing/FinalSection';
import type { Metadata } from 'next';
import { SITE_DESCRIPTION, SITE_TITLE, openGraphFor, twitterFor } from '@/lib/site-config';

/**
 * The landing page is the site's one core indexable identity page, so the
 * full social set and a self-referencing canonical are stated explicitly —
 * the resolved tags are complete regardless of what inherits from the root
 * layout. Copy mirrors the page itself: what the product is, told the way
 * the hero tells it.
 */
export const metadata: Metadata = {
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  alternates: { canonical: '/' },
  openGraph: openGraphFor(SITE_TITLE, SITE_DESCRIPTION, '/'),
  twitter: twitterFor(SITE_TITLE, SITE_DESCRIPTION),
};

/**
 * The R1 University landing page — ink on paper.
 *
 * Seven panels on a continuous virtual scroll: hero, the four product
 * surfaces shown running, the creator dossier, and the closing register.
 * All motion runs through the scroll controller and is skipped entirely
 * for reduced-motion users.
 */
export default function LandingPage() {
  return (
    <main className="ink-scope relative isolate min-h-screen overflow-x-clip bg-[var(--color-background-body)] text-[var(--color-text-primary)]">
      <div
        aria-hidden="true"
        className="bg-noise pointer-events-none fixed inset-0 opacity-[0.035]"
      />
      <CursorGlow />

      {/* Auth failures GoTrue redirects here as ?error=&error_code=… */}
      <AuthErrorNotice />

      <LandingStage nav={<LandingNav />}>
        <HeroSection />
        <ProductSection />
        <TutorSection />
        <LearnSection />
        <ProgressSection />
        <CreatorSection />
        <FinalSection />
      </LandingStage>
    </main>
  );
}
