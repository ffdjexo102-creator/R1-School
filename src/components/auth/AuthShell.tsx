'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import LiquidGlassPanel from '@/components/landing/LiquidGlassPanel';
import { glassSurface, btnGhostSm, btnPrimarySm } from '@/components/landing/glass';
import { ArrowLeft } from 'lucide-react';

/**
 * Shared cinematic shell for the auth screens: the same liquid-glass
 * language as the landing page, with a brand column on desktop and a
 * glass form card on the right.
 */
export default function AuthShell({
  title,
  subtitle,
  brandTitle,
  brandSub,
  brandFooter,
  children,
}: {
  title: string;
  subtitle: string;
  brandTitle: ReactNode;
  brandSub: string;
  brandFooter: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#0A0A0A] text-white">
      {/* Static background: subtle radial glow, no video, no motion */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(60% 50% at 50% 0%, rgba(59,130,246,0.12), transparent 70%), radial-gradient(40% 40% at 80% 90%, rgba(37,99,235,0.06), transparent 70%)',
        }}
      />

      {/* Top bar — back to landing (safe-pt clears the notch on phones) */}
      <header className="safe-pt fixed inset-x-0 top-0 z-40 flex justify-center px-3 pt-4 sm:px-4">
        <nav className={`${glassSurface} flex w-full max-w-6xl items-center justify-between gap-2 rounded-full px-4 py-2.5 sm:px-5`}>
          <Link href="/" className="flex items-center gap-2.5">
            <img src="/logo.png" alt="R1 University" className="h-8 w-8 object-contain bg-transparent" />
            <span className="hidden text-sm font-bold tracking-tight min-[420px]:inline">R1 University</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link href="/" className={btnGhostSm} aria-label="Back to home">
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden min-[420px]:inline"> Back to home</span>
            </Link>
            <Link href="/dashboard" className={btnPrimarySm}>Dashboard</Link>
          </div>
        </nav>
      </header>

      <div className="relative z-10 flex min-h-screen">
        {/* Brand column (desktop) — text sits in the video's negative space */}
        <div className="hidden flex-col justify-center gap-8 px-14 lg:flex lg:w-1/2">
          <span className="text-[0.7rem] font-medium uppercase tracking-[0.3em] text-blue-300">
            R1 University
          </span>
          <h1 className="max-w-lg text-5xl font-extrabold leading-[1.06] tracking-tight">
            {brandTitle}
          </h1>
          <p className="max-w-md text-lg leading-relaxed text-white/60">{brandSub}</p>
          <div>{brandFooter}</div>
        </div>

        {/* Glass form card */}
        <div className="flex w-full items-center justify-center px-5 pb-16 pt-24 lg:w-1/2 lg:px-10">
          <LiquidGlassPanel maxTilt={2.5} className={`${glassSurface} w-full max-w-md p-8`}>
            <div className="space-y-6">
              <div className="flex items-center gap-2.5 lg:hidden">
                <img src="/logo.png" alt="R1 University" className="h-10 w-10 object-contain bg-transparent" />
                <span className="text-lg font-bold tracking-tight">R1 University</span>
              </div>

              <div>
                <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
                <p className="mt-1 text-sm text-white/50">{subtitle}</p>
              </div>

              {children}
            </div>
          </LiquidGlassPanel>
        </div>
      </div>
    </div>
  );
}