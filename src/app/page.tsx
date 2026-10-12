import CursorGlow from '@/components/landing/CursorGlow';
import LandingNav from '@/components/landing/LandingNav';
import LandingStage from '@/components/landing/LandingStage';
import HeroSection from '@/components/landing/HeroSection';
import ProductSection from '@/components/landing/ProductSection';
import TutorSection from '@/components/landing/TutorSection';
import LearnSection from '@/components/landing/LearnSection';
import ProgressSection from '@/components/landing/ProgressSection';
import CreatorSection from '@/components/landing/CreatorSection';
import FinalSection from '@/components/landing/FinalSection';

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
    <main className="ink-scope relative isolate min-h-screen overflow-x-clip bg-ink-000 text-bone">
      <div
        aria-hidden="true"
        className="bg-noise pointer-events-none fixed inset-0 opacity-[0.035]"
      />
      <CursorGlow />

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
