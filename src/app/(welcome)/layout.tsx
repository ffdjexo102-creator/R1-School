/**
 * Bare layout for the R1 Welcome flow (no app chrome — the AppShell renders
 * this group without the sidebar/header).
 */
export default function WelcomeGroupLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}