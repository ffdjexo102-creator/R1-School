'use client';

import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';

function LabLoadingSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading R1 CAD Lab"
      className="flex min-h-[50dvh] flex-col items-center justify-center gap-3"
    >
      <Loader2 className="h-6 w-6 animate-spin text-slate-400" aria-hidden />
      <p className="text-[13px] font-medium text-slate-500 dark:text-slate-400">
        Preparing the drafting table…
      </p>
    </div>
  );
}

const Island = dynamic(() => import('./CadIsland'), {
  ssr: false,
  loading: () => <LabLoadingSkeleton />,
});

export function CadLoader() {
  return <Island />;
}
