// ─── Circuits lab — Ohm's law + Kirchhoff's laws ─────────────────────────────
import { CircuitLab } from '@/components/lab/CircuitLab';

export default function CircuitsPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Circuits — Ohm & Kirchhoff</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
          Every current and voltage comes from V = IR and the resistance rules; KVL and KCL are checked live.
        </p>
      </div>
      <CircuitLab />
    </div>
  );
}