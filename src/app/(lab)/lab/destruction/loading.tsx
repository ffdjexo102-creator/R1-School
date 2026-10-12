import { Loader2 } from 'lucide-react';

export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading R1 Destruction Lab"
      className="flex min-h-[60dvh] flex-col items-center justify-center gap-3"
    >
      <Loader2 className="h-6 w-6 animate-spin text-slate-400" aria-hidden />
      <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
        Loading R1 Destruction Lab…
      </p>
    </div>
  );
}
