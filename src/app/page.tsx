import HeroSection from '@/components/landing/HeroSection';
import AISection from '@/components/landing/AISection';
import GamificationSection from '@/components/landing/GamificationSection';
import PlatformSection from '@/components/landing/PlatformSection';
import CreatorSection from '@/components/landing/CreatorSection';
import FinalSection from '@/components/landing/FinalSection';
import LandingStage from '@/components/landing/LandingStage';
import InteractiveGlass from '@/components/landing/InteractiveGlass';
import { glassSurface, btnGhostSm, btnPrimarySm } from '@/components/landing/glass';

export default function LandingPage() {
  return (
    <main className="relative isolate min-h-screen overflow-x-clip bg-[#0A0A0A] text-white">
      {/* Static background: layered radial glows + film grain, no motion */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(60% 50% at 50% 0%, rgba(59,130,246,0.14), transparent 70%), radial-gradient(45% 40% at 85% 90%, rgba(37,99,235,0.07), transparent 70%), radial-gradient(35% 35% at 8% 65%, rgba(99,102,241,0.05), transparent 70%)',
        }}
      />
      <div aria-hidden="true" className="bg-noise pointer-events-none fixed inset-0 opacity-[0.04]" />

      {/* Continuous scroll stage: sections + persistent logo */}
      <LandingStage
        nav={
          <header className="px-3 pt-4 sm:px-4">
            <nav className="mx-auto w-full max-w-6xl">
              <InteractiveGlass method="sheen" className={`${glassSurface} flex items-center justify-between gap-2 rounded-full px-4 py-2.5 sm:px-5`}>
                <a href="/" className="flex items-center gap-2.5">
                  <img src="/logo.png" alt="R1 University" className="h-8 w-8 object-contain bg-transparent" />
                  <span className="hidden text-sm font-bold tracking-tight min-[420px]:inline">R1 University</span>
                </a>

                <div className="hidden items-center gap-8 text-sm text-white/60 md:flex">
                  <a href="#ai" className="nav-link transition-colors hover:text-white">AI Tutor</a>
                  <a href="#gamification" className="nav-link transition-colors hover:text-white">Gamification</a>
                  <a href="#platform" className="nav-link transition-colors hover:text-white">Platform</a>
                  <a href="#creator" className="nav-link transition-colors hover:text-white">Creator</a>
                </div>

                <div className="flex items-center gap-2 sm:gap-2.5">
                  <a href="/auth/login" className={btnGhostSm}>Sign In</a>
                  <a href="/auth/signup" className={btnPrimarySm}>Get Started</a>
                </div>
              </InteractiveGlass>
            </nav>
          </header>
        }
      >
        <HeroSection />
        <AISection />
        <GamificationSection />
        <PlatformSection />
        <CreatorSection />
        <FinalSection />
      </LandingStage>
    </main>
  );
}