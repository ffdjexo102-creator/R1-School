import type { Metadata } from 'next';

/**
 * The Welcome flow and AI connection screens are authenticated onboarding
 * steps, private to the signed-in user. noindex keeps them out of search.
 */
export const metadata: Metadata = {
  robots: { index: false },
};

/**
 * Bare layout for the R1 Welcome flow (no app chrome — the AppShell renders
 * this group without the sidebar/header).
 */
export default function WelcomeGroupLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}