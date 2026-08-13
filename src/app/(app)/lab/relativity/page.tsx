// ─── Relativity lab — γ, time dilation, length contraction, E = γmc² ─────────
import { RelativityLab } from '@/components/lab/RelativityLab';

export default function RelativityPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Special Relativity — Time, Length & Energy</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
          Every number comes from γ = 1/√(1−v²/c²) — dilation, contraction, momentum and E = γmc².
        </p>
      </div>
      <RelativityLab />
    </div>
  );
}