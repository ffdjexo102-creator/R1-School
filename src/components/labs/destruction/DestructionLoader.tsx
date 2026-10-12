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
      <Loader2 className="h-6 w-6 animate-spin text-slate-400" aria-hidden />
      <p className="text-[13px] font-medium text-slate-500 dark:text-slate-400">
        Initializing physics engine…
      </p>
      <p className="text-[11px] text-slate-400 dark:text-slate-500">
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
