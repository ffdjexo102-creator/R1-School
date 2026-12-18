import { Loader2 } from 'lucide-react';

export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading R1 Destruction Lab"
      className="flex min-h-[60dvh] flex-col items-center justify-center gap-3"
    >
      <Loader2 className="h-6 w-6 animate-spin text-[var(--color-text-disabled)]" aria-hidden />
      <p className="text-sm font-medium text-[var(--color-text-secondary)]">
        Loading R1 Destruction Lab…
      </p>
    </div>
  );
}
