'use client';

// ─── RelativityLab — γ, time dilation, length contraction, E = γmc² ──────────

import { useState } from 'react';
import {
  C,
  lorentzFactor,
  timeDilation,
  lengthContraction,
  relativisticMomentum,
  relativisticKineticEnergy,
  classicalKineticEnergy,
  restEnergy,
  totalEnergy,
  velocityAddition,
} from '@/lib/lab/relativitySim';

function Slider({ label, value, min, max, step, unit, onChange }: {
  label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <div className="mb-0.5 flex items-baseline justify-between text-xs">
        <span className="text-slate-600 dark:text-slate-300">{label}</span>
        <span className="font-mono text-slate-500 dark:text-slate-400">{value.toFixed(3)} {unit}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-blue-600" />
    </label>
  );
}

const fmt = (v: number, d = 2): string => (Number.isFinite(v) ? v.toFixed(d) : '∞');

export function RelativityLab() {
  const [vFraction, setVFraction] = useState(0.8); // fraction of c
  const [t0, setT0] = useState(1); // proper years
  const [L0, setL0] = useState(10); // rest length ly
  const [m, setM] = useState(1); // kg

  const v = vFraction * C;
  const g = lorentzFactor(v);
  const tDilated = timeDilation(v, t0);
  const LContracted = lengthContraction(v, L0);
  const pRel = relativisticMomentum(v, m);
  const E0 = restEnergy(m);
  const E = totalEnergy(v, m);
  const KRel = relativisticKineticEnergy(v, m);
  const KClass = classicalKineticEnergy(v, m);
  const addTenth = velocityAddition(v, 0.1 * C);

  const bars = [
    { label: `t′ = γ·t₀  (${t0} yr proper → ${fmt(tDilated, 2)} yr lab)`, frac: Math.min(tDilated / 8, 1), color: '#38bdf8' },
    { label: `L′ = L₀/γ  (${L0} ly rest → ${fmt(LContracted, 2)} ly)`, frac: Math.min(LContracted / L0, 1), color: '#fb923c' },
    { label: `p = γmv = ${fmt(pRel / 1e8, 1)}×10⁸ kg·m/s`, frac: Math.min((pRel / 1e8) / 12, 1), color: '#a3e635' },
    { label: `E = γmc² = ${fmt(E / 1e16, 3)}×10¹⁶ J (E₀ = mc² = ${fmt(E0 / 1e16, 2)}×10¹⁶ J)`, frac: Math.min(g / 8, 1), color: '#f472b6' },
    { label: `Eₖ(rel) = ${fmt(KRel / 1e16, 4)}×10¹⁶ J vs classical ½mv² = ${fmt(KClass / 1e16, 4)}×10¹⁶ J`, frac: Math.min(KRel / (E - E0) || 0, 1), color: '#facc15' },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white/85 p-6 shadow-card backdrop-blur dark:border-slate-800 dark:bg-slate-900/85">
        <div className="flex items-baseline justify-between">
          <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Observer at rest</h3>
          <span className="font-mono text-2xl font-bold text-blue-600 dark:text-blue-400">γ = {fmt(g, 3)}</span>
        </div>
        {bars.map((b) => (
          <div key={b.label}>
            <p className="mb-1 text-xs font-medium text-slate-600 dark:text-slate-300">{b.label}</p>
            <div className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div className="h-full rounded-full transition-all duration-200" style={{ width: `${Math.max(b.frac * 100, 2)}%`, backgroundColor: b.color }} />
            </div>
          </div>
        ))}

        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-950 dark:bg-amber-950/30 dark:text-amber-200">
          <p className="font-semibold">Velocity addition w = (u+v)/(1+uv/c²)</p>
          <p className="mt-1 font-mono text-amber-800 dark:text-amber-300">
            v + 0.10c → w = {fmt(addTenth / C, 6)}c &lt; c · (classical would say {fmt((vFraction + 0.1), 2)}c)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
          <p><b>Rules applied:</b> γ = 1/√(1−v²/c²); t′ = γt; L′ = L₀/γ; p = γmv; E = γmc²; w = (u+v)/(1+uv/c²). At human speeds (v/c ≈ 10⁻⁶) every dilation/contraction factor is 1 to 12 decimals — the classical limit emerges from the same formulas.</p>
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white/85 p-4 shadow-card backdrop-blur dark:border-slate-800 dark:bg-slate-900/85">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Reference frame</h3>
        <Slider label="Speed v (fraction of c)" value={vFraction} min={0} max={0.999} step={0.001} onChange={setVFraction} />
        <Slider label="Proper time t₀" value={t0} min={0.1} max={10} step={0.1} unit="yr" onChange={setT0} />
        <Slider label="Rest length L₀" value={L0} min={1} max={100} step={1} unit="ly" onChange={setL0} />
        <Slider label="Mass m" value={m} min={0.1} max={50} step={0.1} unit="kg" onChange={setM} />
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
          <p><b>Try:</b> 0.999c → γ ≈ 22.4: a twin exposed to 1 station year ages only {fmt(timeDilation(0.999 * C, 1), 2)} yr; a 10 ly rocket shrinks to {fmt(lengthContraction(0.999 * C, 10), 2)} ly. At 0.9c the kinetic energy is {fmt(relativisticKineticEnergy(0.9 * C, 1) / classicalKineticEnergy(0.9 * C, 1), 1)}× the classical value.</p>
        </div>
      </div>
    </div>
  );
}