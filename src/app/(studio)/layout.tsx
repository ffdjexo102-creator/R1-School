/**
 * R1 Studio route group — IDE workbench inside the R1 University shell.
 *
 * The university shell (AppShell) already provides the h-screen layout,
 * sidebar and header. This group only ensures the workbench fills the
 * remaining main pane without the padded scrolling container used by
 * normal (app) pages.
 */
export default function StudioGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="flex flex-1 min-h-0 flex-col overflow-hidden">{children}</div>;
}
