import type { Metadata } from 'next';

/**
 * Authenticated product surfaces (dashboard, lessons, community, admin…) are
 * private by policy. The middleware already redirects anonymous crawlers to
 * /auth/login; the explicit noindex keeps any page that renders before that
 * redirect out of search indexes — defense in depth.
 */
export const metadata: Metadata = {
  robots: { index: false },
};

/**
 * Standard pages: padded, internally-scrolling container.
 * Bottom clearance only on mobile (the five-item bottom bar + home indicator).
 * The 5rem floor leaves 56px for the bar row plus breathing room; pages that
 * hide the bar (Chat conversation, assistant, labs, editor) own their own
 * full-height layout instead of this container.
 *
 * `relative` makes this scroll container the containing block for
 * absolutely-positioned descendants (e.g. Tailwind `sr-only` helpers, which
 * are `position: absolute`). Without it, those 1px boxes escape to the root
 * scrollable overflow at their deep static positions and inflate
 * `document.scrollHeight` far beyond the viewport — a document-level
 * scrollbar scrolling into empty space. No offsets are set, so layout,
 * paint order, sticky and fixed behavior are unchanged.
 */
export default function AppGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="relative flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 md:p-8 pb-[calc(env(safe-area-inset-bottom)+5rem)] md:pb-8">
      {children}
    </main>
  );
}