import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/**
 * /s/<token> is the legacy short form of a presentation share link. It
 * redirects to the canonical /presentation/share/<token> route. The page is
 * public by token, not public by design: search engines are kept out of all
 * share links so user-made presentations never surface in indexes.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function ShareTokenLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
