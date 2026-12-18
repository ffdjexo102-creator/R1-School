'use client';

import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';

function LabLoadingSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading R1 Circuit Lab"
      className="flex min-h-[50dvh] flex-col items-center justify-center gap-3"
    >
      <Loader2 className="h-6 w-6 animate-spin text-[var(--color-text-disabled)]" aria-hidden />
      <p className="text-[13px] font-medium text-[var(--color-text-secondary)]">
        Preparing the bench…
      </p>
    </div>
  );
}

const Island = dynamic(() => import('./CircuitLabIsland'), {
  ssr: false,
  loading: () => <LabLoadingSkeleton />,
});

export function CircuitLabLoader() {
  return <Island />;
}
