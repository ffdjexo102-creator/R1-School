// ─── Fields lab — electrostatic superposition (Coulomb's law) ────────────────
import { FieldLab } from '@/components/lab/FieldLab';

export default function FieldsPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Electric Fields — Superposition</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
          Every field vector and every potential level is computed by superposition of Coulomb
          contributions: E(r) = Σ k·q·(r−rᵢ)/|r−rᵢ|³. Place charges, inspect the field, and launch a
          charged particle to watch F = qE.
        </p>
      </div>
      <FieldLab />
    </div>
  );
}