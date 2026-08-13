// ─── Thermodynamics lab — ideal gas laws + first law ─────────────────────────
import { ThermoLab } from '@/components/lab/ThermoLab';

export default function ThermoPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Thermodynamics — Ideal Gas & First Law</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
          P–V processes computed from PV = nRT with work, heat and ΔU from the first law, checked every step.
        </p>
      </div>
      <ThermoLab />
    </div>
  );
}