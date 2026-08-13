import HeroSection from '@/components/landing/HeroSection';
import AISection from '@/components/landing/AISection';
import GamificationSection from '@/components/landing/GamificationSection';
import PlatformSection from '@/components/landing/PlatformSection';
import CreatorSection from '@/components/landing/CreatorSection';
import FinalSection from '@/components/landing/FinalSection';
import ScrollProgress from '@/components/landing/ScrollProgress';
import InteractiveGlass from '@/components/landing/InteractiveGlass';
import { glassSurface, btnGhostSm, btnPrimarySm } from '@/components/landing/glass';

export default function LandingPage() {
  return (
    <main className="relative min-h-screen overflow-x-clip bg-[#0A0A0A] text-white">
      {/* Static background: subtle radial glow, no video, no motion */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(60% 50% at 50% 0%, rgba(59,130,246,0.12), transparent 70%), radial-gradient(40% 40% at 80% 90%, rgba(37,99,235,0.06), transparent 70%)',
        }}
      />

      {/* Reading progress */}
      <ScrollProgress />

      {/* Glass top bar — normal document flow: scrolls away naturally */}
      <header className="relative z-10 px-4 pt-4">
        <nav className="mx-auto w-full max-w-6xl">
          <InteractiveGlass method="sheen" className={`${glassSurface} flex items-center justify-between rounded-full px-5 py-2.5`}>
            <a href="/" className="flex items-center gap-2.5">
              <img src="/logo.png" alt="R1 School" className="h-8 w-8 rounded-lg object-contain" />
              <span className="text-sm font-bold tracking-tight">R1 School</span>
            </a>

            <div className="hidden items-center gap-7 text-sm text-white/60 md:flex">
              <a href="#ai" className="nav-link transition-colors hover:text-white">AI Tutor</a>
              <a href="#gamification" className="nav-link transition-colors hover:text-white">Gamification</a>
              <a href="#platform" className="nav-link transition-colors hover:text-white">Platform</a>
              <a href="#creator" className="nav-link transition-colors hover:text-white">Creator</a>
            </div>

            <div className="flex items-center gap-2.5">
              <a href="/auth/login" className={btnGhostSm}>Sign In</a>
              <a href="/auth/signup" className={btnPrimarySm}>Get Started</a>
            </div>
          </InteractiveGlass>
        </nav>
      </header>

      <div className="relative z-10">
        <HeroSection />
        <AISection />
        <GamificationSection />
        <PlatformSection />
        <CreatorSection />
        <FinalSection />
      </div>
    </main>
  );
}