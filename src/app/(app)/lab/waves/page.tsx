// ─── Waves lab — superposition of waves, interference, standing waves ────────
import { WavesLab } from '@/components/lab/WavesLab';

export default function WavesPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Waves — Superposition</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
          The principle of superposition is simulated exactly: the resultant wave is the sum of the
          individual waves, point by point. Standing waves and interference follow directly from it.
        </p>
      </div>
      <WavesLab />
    </div>
  );
}