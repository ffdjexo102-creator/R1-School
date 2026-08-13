/**
 * Standard pages: padded, internally-scrolling container.
 * Bottom clearance only on mobile (fixed bottom nav + home indicator).
 */
export default function AppGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="flex-1 min-h-0 overflow-y-auto p-6 md:p-8 pb-[calc(env(safe-area-inset-bottom)+5.5rem)] md:pb-8">
      {children}
    </main>
  );
}