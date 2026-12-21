import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { SITE_NAME } from '@/lib/site-config';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

const NAV_LINKS = [
  { href: '/about', label: 'About' },
  { href: '/features', label: 'Features' },
  { href: '/faq', label: 'FAQ' },
  { href: '/portfolio', label: 'Creator' },
  { href: '/play', label: '.r1pt Player' },
] as const;

export function PublicPageShell({
  currentPath,
  breadcrumbs,
  children,
}: {
  currentPath: string;
  breadcrumbs: readonly BreadcrumbItem[];
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[var(--color-background-body)] text-[var(--color-text-primary)]">
      <header className="sticky top-0 z-20 border-b border-[var(--color-border)] bg-[var(--color-background-body)]/95 backdrop-blur">
        <nav
          aria-label="Primary"
          className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-4 md:px-10"
        >
          <Link href="/" className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt="R1 University logo"
              width={28}
              height={28}
              className="h-7 w-7 object-contain"
            />
            <span className="text-sm font-semibold tracking-tight text-[var(--color-text-primary)]">
              {SITE_NAME}
            </span>
          </Link>

          <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[var(--color-text-secondary)]">
            {NAV_LINKS.map((item) => {
              const active = currentPath === item.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={
                      active
                        ? 'text-[var(--color-text-accent)]'
                        : 'transition-colors hover:text-[var(--color-text-primary)]'
                    }
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="flex items-center gap-2.5">
            <Link
              href="/auth/login"
              className="rounded-[var(--radius-element,8px)] border border-[var(--color-border)] px-3 py-1.5 text-xs font-semibold text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-overlay-hover)]"
            >
              Sign in
            </Link>
            <Link
              href="/auth/signup"
              className="inline-flex items-center gap-1 rounded-[var(--radius-element,8px)] bg-[var(--color-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--color-on-accent)] transition-opacity hover:opacity-90"
            >
              Get started
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-5xl px-6 py-10 md:px-10 md:py-14">
        <nav aria-label="Breadcrumb" className="mb-8">
          <ol className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--color-text-secondary)]">
            {breadcrumbs.map((crumb, index) => (
              <li key={crumb.label} className="inline-flex items-center gap-1.5">
                {index > 0 ? (
                  <ChevronRight className="h-3 w-3 opacity-60" aria-hidden="true" />
                ) : null}
                {crumb.href ? (
                  <Link
                    href={crumb.href}
                    className="transition-colors hover:text-[var(--color-text-primary)]"
                  >
                    {crumb.label}
                  </Link>
                ) : (
                  <span aria-current="page" className="font-medium text-[var(--color-text-primary)]">
                    {crumb.label}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>

        {children}
      </main>

      <footer className="mt-16 border-t border-[var(--color-border)] bg-[var(--color-background-body)]">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-10 md:flex-row md:items-center md:justify-between md:px-10">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <img
                src="/logo.png"
                alt="R1 University"
                width={24}
                height={24}
                className="h-6 w-6 object-contain"
              />
              <span className="text-sm font-semibold text-[var(--color-text-primary)]">
                R1 University (R1 Univercity)
              </span>
            </div>
            <p className="text-xs text-[var(--color-text-secondary)]">
              © 2026 R1 University — Independent AI-powered learning platform by Youssouf Kassmi (Youssouf R1).
            </p>
          </div>

          <nav aria-label="Footer">
            <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[var(--color-text-secondary)]">
              <li>
                <Link href="/" className="hover:text-[var(--color-text-primary)]">
                  Home
                </Link>
              </li>
              {NAV_LINKS.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="hover:text-[var(--color-text-primary)]">
                    {item.label}
                  </Link>
                </li>
              ))}
              <li>
                <a href="/llms.txt" className="hover:text-[var(--color-text-primary)]">
                  llms.txt
                </a>
              </li>
            </ul>
          </nav>
        </div>
      </footer>
    </div>
  );
}
