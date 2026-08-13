// ─── Quantum lab — photoelectric effect + hydrogen levels ────────────────────
import { QuantumLab } from '@/components/lab/QuantumLab';

export default function QuantumPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Quantum — Photoelectric Effect & Spectra</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
          E = hf, K_max = hf − Φ, V₀ = K_max/e and hydrogen lines from Eₙ = −13.6/n² — all computed live.
        </p>
      </div>
      <QuantumLab />
    </div>
  );
}