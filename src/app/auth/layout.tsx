import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/**
 * Auth utility screens (login, signup, password reset, email verification).
 * These are private workflows — forms and one-time token links — with no
 * standalone value in search results, so the whole group is excluded from
 * indexes. The canonical sign-in experience remains the landing page.
 */
export const metadata: Metadata = {
  robots: { index: false },
};

export default function AuthGroupLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
