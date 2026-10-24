import type { Metadata } from 'next';

/**
 * The presentation editor is a per-user private workspace. The middleware
 * auth gate protects it; noindex keeps any rendered page out of search
 * indexes as defense in depth.
 */
export const metadata: Metadata = {
  robots: { index: false },
};

/**
 * Presentation Studio workspace.
 *
 * The editor is a full application workspace, not a page: it receives the exact
 * height the application shell has left below the global R1 header and consumes
 * all of it. Unlike the standard (app) pages there is no page padding and no
 * page-level scrolling — every scroll region lives inside the editor itself
 * (filmstrip, canvas, agent, properties), which is what makes it read as a
 * presentation editor rather than a card inside a page.
 */
export default function StudioLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden">
      {children}
    </main>
  );
}
