'use client';

import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';

function LabLoadingSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading R1 Destruction Lab"
      className="flex min-h-[50dvh] flex-col items-center justify-center gap-3"
    >
      <Loader2 className="h-6 w-6 animate-spin text-[var(--color-text-disabled)]" aria-hidden />
      <p className="text-[13px] font-medium text-[var(--color-text-secondary)]">
        Initializing physics engine…
      </p>
      <p className="text-[11px] text-[var(--color-text-disabled)]">
        Three.js + Rapier WASM load only on this route
      </p>
    </div>
  );
}

const Island = dynamic(() => import('./DestructionIsland'), {
  ssr: false,
  loading: () => <LabLoadingSkeleton />,
});

export function DestructionLoader() {
  return <Island />;
}
