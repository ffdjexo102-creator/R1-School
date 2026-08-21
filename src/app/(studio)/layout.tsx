/**
 * R1 Studio route group — full-viewport IDE chrome.
 *
 * Unlike the (app) group, this layout provides no padding and no scrolling
 * container: the workbench manages its own internal layout end to end.
 */
export default function StudioGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="h-screen w-full overflow-hidden">{children}</div>;
}
