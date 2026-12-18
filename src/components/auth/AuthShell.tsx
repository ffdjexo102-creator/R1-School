'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { btnInkGhostSm, btnInkPrimarySm } from '@/components/landing/ink';

/**
 * Shared AuthShell aligned to Astryx `login-split` layout & surface tokens.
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
    <div className="relative min-h-screen overflow-x-clip bg-[var(--color-background-body)] text-[var(--color-text-primary)]">
      {/* Masthead */}
      <header className="safe-pt fixed inset-x-0 top-0 z-40 border-b border-[var(--color-border)] bg-[var(--color-background-surface)]/95 backdrop-blur">
        <nav className="mx-auto flex w-full max-w-[1400px] items-center justify-between gap-2 px-5 py-3 md:px-16">
          <Link href="/" className="flex items-center gap-2.5">
            <img src="/logo.png" alt="R1 University" className="h-7 w-7 object-contain" />
            <span className="hidden text-[13.5px] font-semibold tracking-tight text-[var(--color-text-primary)] min-[420px]:inline">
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
        </nav>
      </header>

      <div className="relative z-10 flex min-h-screen">
        {/* Brand column (desktop) */}
        <div className="hidden flex-col justify-center gap-6 border-e border-[var(--color-border)] bg-[var(--color-background-surface)] px-14 lg:flex lg:w-1/2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--color-text-secondary)]">
            <span className="text-[var(--color-text-accent)]">R1</span>
            <span aria-hidden="true" className="ms-3 inline-block h-px w-8 bg-[var(--color-border-emphasized)] align-middle" />
            <span className="ms-3">University</span>
          </p>
          <h1 className="max-w-lg text-[clamp(2.2rem,3.4vw,3.4rem)] font-semibold leading-[1.1] tracking-tight text-[var(--color-text-primary)]">
            {brandTitle}
          </h1>
          <p className="max-w-md text-[15.5px] leading-relaxed text-[var(--color-text-secondary)]">{brandSub}</p>
          <div className="max-w-md border-t border-[var(--color-border)] pt-5 text-[13px] text-[var(--color-text-secondary)]">
            {brandFooter}
          </div>
        </div>

        {/* Form card */}
        <div className="flex w-full items-center justify-center px-5 pb-16 pt-24 lg:w-1/2 lg:px-10">
          <div className="w-full max-w-md rounded-[var(--radius-container,12px)] border border-[var(--color-border-emphasized)] bg-[var(--color-background-card)] p-7 shadow-[var(--shadow-med)] sm:p-8">
            <div className="space-y-6">
              <div className="flex items-center gap-2.5 lg:hidden">
                <img src="/logo.png" alt="R1 University" className="h-9 w-9 object-contain" />
                <span className="text-[15px] font-semibold tracking-tight text-[var(--color-text-primary)]">
                  R1 University
                </span>
              </div>

              <div className="border-b border-[var(--color-border)] pb-4">
                <h2 className="text-[24px] font-semibold tracking-tight text-[var(--color-text-primary)]">{title}</h2>
                <p className="mt-1 text-[13.5px] text-[var(--color-text-secondary)]">{subtitle}</p>
              </div>

              {children}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
