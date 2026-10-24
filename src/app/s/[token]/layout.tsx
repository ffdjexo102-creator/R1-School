import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/**
 * /s/<token> renders a presentation shared by an unguessable link. The page
 * is public by token, not public by design: search engines are kept out of
 * all share links so user-made presentations never surface in indexes.
 * (robots.txt also disallows /s/ for well-behaved crawlers; the noindex here
 * covers agents that ignore robots.txt.)
 */
export const metadata: Metadata = {
  robots: { index: false },
};

export default function ShareTokenLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
