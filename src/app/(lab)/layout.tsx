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
 * so bottom clearance for the fixed MobileBottomNav (home indicator included)
 * is added back here — exactly as the standard (app) group does.
 */
export default function LabGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="flex-1 min-h-0 min-w-0 overflow-hidden flex flex-col pb-[calc(env(safe-area-inset-bottom)+5.5rem)] lg:pb-0">
      {children}
    </main>
  );
}
