// ─── R1Tube Studio shell ────────────────────────────────────────────────────
// Every studio screen renders inside this layout, which gives it the persistent
// section nav (YouTube-Studio style rail) and a top-level page title. The
// layout itself is server-rendered; the nav is a client component that tracks
// the active section via usePathname.

import React from 'react';
import { StudioShell } from '@/components/r1tube/studio/StudioShell';

export const metadata = {
  title: 'R1Tube Studio',
};

export default function R1TubeStudioLayout({ children }: { children: React.ReactNode }) {
  return <StudioShell>{children}</StudioShell>;
}
