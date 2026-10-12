import React from 'react';
import { R1TubeShell } from '@/components/r1tube/R1TubeShell';

/** Video-platform chrome shared by every student-facing R1Tube page. */
export default function R1TubeLayout({ children }: { children: React.ReactNode }) {
  return <R1TubeShell>{children}</R1TubeShell>;
}
