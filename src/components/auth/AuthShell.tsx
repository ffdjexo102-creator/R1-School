'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { btnInkGhostSm, btnInkPrimarySm } from '@/components/landing/ink';

/**
 * Shared shell for the authentication screens — the same ink register as
 * the landing page: an opaque masthead strip, a serif brand column on the
 * desktop left, and a raised ink plate holding the form. Surfaces are flat
 * ink; depth comes from hairlines and spacing, never from blur.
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
    <div className="ink-scope relative min-h-screen overflow-x-clip bg-ink-000 text-bone">
      {/* Static background: a single ember wash low on the page, no motion */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(52% 42% at 50% 100%, rgba(242,100,48,0.10), transparent 70%), radial-gradient(44% 36% at 12% 0%, rgba(242,100,48,0.06), transparent 70%)',
        }}
      />
      <div aria-hidden="true" className="bg-noise pointer-events-none fixed inset-0 opacity-[0.035]" />

      {/* Masthead — solid ink strip with a hairline, same as the landing */}
      <header className="safe-pt fixed inset-x-0 top-0 z-40">
        <nav className="border-b border-bone-4 bg-ink-000">
          <div className="mx-auto flex w-full max-w-[1400px] items-center justify-between gap-2 px-5 py-3 md:px-16">
            <Link href="/" className="flex items-center gap-2.5">
              <img src="/logo.png" alt="R1 University" className="h-7 w-7 object-contain" />
              <span className="hidden text-[13.5px] font-semibold tracking-tight text-bone min-[420px]:inline">
                R1 University
              </span>
            </Link>
            <div className="flex items-center gap-2">
              <Link href="/" className={btnInkGhostSm} aria-label="Back to home">
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden min-[420px]:inline">Back to home</span>
              </Link>
              <Link href="/dashboard" className={btnInkPrimarySm}>
                Dashboard
              </Link>
            </div>
          </div>
        </nav>
      </header>

      <div className="relative z-10 flex min-h-screen">
        {/* Brand column (desktop) */}
        <div className="hidden flex-col justify-center gap-6 px-14 lg:flex lg:w-1/2">
          <p className="ink-kicker">
            <span className="text-ember">R1</span>
            <span aria-hidden="true" className="ml-3 inline-block h-px w-8 bg-bone-4 align-middle" />
            <span className="ml-3">University</span>
          </p>
          <h1 className="ink-display max-w-lg text-[clamp(2.2rem,3.4vw,3.4rem)] text-bone">
            {brandTitle}
          </h1>
          <p className="max-w-md text-[15.5px] leading-relaxed text-bone-2">{brandSub}</p>
          <div>
            <div className="ink-rule-strong max-w-md" />
            <div className="ink-rule mt-[3px] max-w-md" />
            <div className="mt-4 max-w-md text-[13px] text-bone-3">{brandFooter}</div>
          </div>
        </div>

        {/* Form plate */}
        <div className="flex w-full items-center justify-center px-5 pb-16 pt-24 lg:w-1/2 lg:px-10">
          <div className="ink-plate-raised w-full max-w-md rounded-xl p-7 sm:p-8">
            <div className="space-y-6">
              <div className="flex items-center gap-2.5 lg:hidden">
                <img src="/logo.png" alt="R1 University" className="h-9 w-9 object-contain" />
                <span className="text-[15px] font-semibold tracking-tight text-bone">
                  R1 University
                </span>
              </div>

              <div>
                <div className="ink-rule-strong" />
                <div className="ink-rule mt-[3px]" />
                <h2 className="ink-display mt-5 text-[26px] text-bone">{title}</h2>
                <p className="mt-1.5 text-[13.5px] text-bone-3">{subtitle}</p>
              </div>

              {children}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
