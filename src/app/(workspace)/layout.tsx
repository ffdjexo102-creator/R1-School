import type { Metadata } from 'next';

/**
 * Chat and AI Tutor conversations are per-user private surfaces. The
 * middleware auth gate protects them; noindex keeps any rendered page out
 * of search indexes as defense in depth.
 */
export const metadata: Metadata = {
  robots: { index: false },
};

/**
 * Workspace pages (Chat, AI Tutor): bare full-bleed container.
 * Pages own the entire area — no padding, no scroll, no bottom-nav clearance.
 */
export default function WorkspaceGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="flex-1 min-h-0 overflow-hidden">
      {children}
    </main>
  );
}