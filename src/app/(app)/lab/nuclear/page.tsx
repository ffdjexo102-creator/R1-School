// ─── Nuclear lab — radioactive decay law and half-life ───────────────────────
import { NuclearLab } from '@/components/lab/NuclearLab';

export default function NuclearPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Nuclear — Decay Law & Half-Life</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
          The curve is N(t) = N₀·2^(−t/t½) — the decay law itself, with half-life checkpoints.
        </p>
      </div>
      <NuclearLab />
    </div>
  );
}