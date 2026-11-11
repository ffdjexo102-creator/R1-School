import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/**
 * /presentation/share/<token> renders a presentation shared by an unguessable
 * link. The page is public by token, not public by design: search engines are
 * kept out of every share link so user-made presentations never surface in
 * indexes. (robots.txt also disallows the share paths for well-behaved
 * crawlers; the noindex here covers agents that ignore robots.txt.)
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function PublicShareLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
