// ─── Optics lab — Snell's law, total internal reflection, thin lens ──────────
import { OpticsLab } from '@/components/lab/OpticsLab';

export default function OpticsPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Optics — Refraction & Lenses</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
          Rays drawn exactly from Snell's law; images placed exactly by the thin-lens equation.
        </p>
      </div>
      <OpticsLab />
    </div>
  );
}