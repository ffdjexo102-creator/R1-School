import type { Metadata } from 'next';

/**
 * The labs (Destruction, Circuits, CAD) are interactive student workspaces,
 * private to the signed-in user. The middleware auth gate protects them;
 * noindex keeps any rendered page out of search indexes as defense in depth.
 */
export const metadata: Metadata = {
  robots: { index: false },
};

/**
 * Laboratory route group.
 *
 * Labs are fixed-workspace applications, not document pages: they own the
 * viewport below the app header and must never scroll the document or sit
 * inside page padding. This layout hands them a definite-height box so the
 * `.rlab-ws` geometry (header + toolbar + grid + dock) resolves against a
 * real height instead of collapsing to content.
 *
 * Below the desktop breakpoint the labs switch to their own tabbed layout,
 * and the five-item bottom bar is hidden here by policy — `mobileBarVisible`
 * treats `/lab*` as a full-screen surface — so the clearance they need is
 * only the home indicator. Each lab keeps its own floating overlays clear
 * of the bottom edge — see labs/shared/mobile-workspace.css.
 *
 * `dir="ltr"` is FORCED on this container regardless of the application
 * locale. A lab is a fixed instrument panel, not prose: its toolbars, grids
 * and simulation canvases have a defined left-to-right geometry, and the
 * `document.documentElement.dir = "rtl"` that Arabic sets on <html> would
 * otherwise cascade in and mirror the whole workspace (scissor/ammeter
 * orientations, canvas coordinate assumptions, slider directions).
 *
 * This pins the LAYOUT only. Arabic LABELS still render correctly, because
 * the Unicode bidirectional algorithm resolves each Arabic text run on its
 * own regardless of the surrounding paragraph direction.
 */
export default function LabGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main
      dir="ltr"
      data-locale-dir="forced-ltr"
      className="flex-1 min-h-0 min-w-0 overflow-hidden flex flex-col pb-[env(safe-area-inset-bottom)] lg:pb-0"
    >
      {children}
    </main>
  );
}
