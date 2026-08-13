'use client';

// ─── CircuitLab — Ohm's law + Kirchhoff's laws, live ─────────────────────────

import { useMemo, useState } from 'react';
import { solveCircuit, type CircuitTopology, type CircuitBranch } from '@/lib/lab/circuitSim';

const fmt = (v: number, digits = 2): string => (Number.isFinite(v) ? v.toFixed(digits) : '—');

function Slider({ label, value, min, max, step, unit, onChange }: {
  label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <div className="mb-0.5 flex items-baseline justify-between text-xs">
        <span className="text-slate-600 dark:text-slate-300">{label}</span>
        <span className="font-mono text-slate-500 dark:text-slate-400">{value.toFixed(0)} {unit}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-blue-600" />
    </label>
  );
}

type MeterKeys = 'V' | 'I' | 'P';

export function CircuitLab() {
  const [topology, setTopology] = useState<CircuitTopology>('mixed');
  const [emf, setEmf] = useState(12);
  const [r1, setR1] = useState(100);
  const [r2, setR2] = useState(200);
  const [r3, setR3] = useState(300);
  const [meter, setMeter] = useState<MeterKeys>('I');

  const branches: CircuitBranch[] = useMemo(
    () => [{ id: 'r1', resistance: r1 }, { id: 'r2', resistance: r2 }, { id: 'r3', resistance: r3 }],
    [r1, r2, r3],
  );
  const sol = useMemo(() => solveCircuit(emf, branches, topology), [emf, branches, topology]);

  const values = {
    V: Object.entries(sol.branchVoltages).map(([id, v]) => [id, v] as const),
    I: Object.entries(sol.branchCurrents).map(([id, v]) => [id, v] as const),
    P: Object.entries(sol.powers).map(([id, v]) => [id, v] as const),
  }[meter];

  const meterName = { V: 'Voltmeter (V)', I: 'Ammeter (A)', P: 'Power meter (W)' }[meter];

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <div className="flex h-[380px] flex-col rounded-2xl border border-slate-800 bg-[#0b1220] p-6">
        {/* schematic */}
        <div className="relative mx-auto h-full w-full max-w-2xl">
          {/* loop wire */}
          <svg viewBox="0 0 640 300" className="h-full w-full">
            <path d="M 80 150 H 190" stroke="#64748b" strokeWidth="3" fill="none" />
            <path d="M 190 150 H 250" stroke="#94a3b8" strokeWidth="3" fill="none" />
            <path d="M 250 150 H 430" stroke="#64748b" strokeWidth="3" fill="none" />
            <path d="M 430 150 H 560" stroke="#94a3b8" strokeWidth="3" fill="none" />
            <path d="M 560 150 V 240" stroke="#64748b" strokeWidth="3" fill="none" />
            <path d="M 560 240 H 320" stroke="#94a3b8" strokeWidth="3" fill="none" />
            <path d="M 320 240 V 210" stroke="#64748b" strokeWidth="3" fill="none" />
            <path d="M 320 210 H 200" stroke="#94a3b8" strokeWidth="3" fill="none" />
            <path d="M 200 210 H 120" stroke="#64748b" strokeWidth="3" fill="none" />
            <path d="M 80 150 V 210 H 120" stroke="#94a3b8" strokeWidth="3" fill="none" />

            {/* battery */}
            <g transform="translate(120,150)">
              <line x1="0" y1="-14" x2="0" y2="14" stroke="#e2e8f0" strokeWidth="3" />
              <line x1="-4" y1="-24" x2="-4" y2="-14" stroke="#e2e8f0" strokeWidth="3" />
              <line x1="4" y1="24" x2="4" y2="14" stroke="#e2e8f0" strokeWidth="3" />
              <text x="-6" y="-32" fill="#e2e8f0" fontSize="13" fontFamily="monospace">V = {emf} V</text>
            </g>

            {/* resistor R1 (series leg, top) */}
            <g transform="translate(290,150)">
              <rect x="-26" y="-10" width="52" height="20" rx="3" fill="#334155" stroke="#94a3b8" strokeWidth="2" />
              <text x="-14" y="4" fill="#e2e8f0" fontSize="11" fontFamily="monospace">R₁</text>
            </g>

            {/* parallel pair */}
            <g transform="translate(430,150)">
              <rect x="-26" y="-22" width="52" height="18" rx="3" fill="#334155" stroke="#94a3b8" strokeWidth="2" />
              <text x="-14" y="-9" fill="#e2e8f0" fontSize="11" fontFamily="monospace">R₂</text>
              {topology === 'mixed' && (
                <>
                  <line x1="0" y1="0" x2="0" y2="18" stroke="#94a3b8" strokeWidth="2" />
                  <rect x="-26" y="16" width="52" height="18" rx="3" fill="#334155" stroke="#94a3b8" strokeWidth="2" />
                  <text x="-14" y="29" fill="#e2e8f0" fontSize="11" fontFamily="monospace">R₃</text>
                </>
              )}
            </g>

            {/* ammeter display */}
            <g transform="translate(470,240)">
              <circle r="14" fill="#1e293b" stroke="#38bdf8" strokeWidth="2" />
              <line x1="-8" y1="4" x2="6" y2="-6" stroke="#38bdf8" strokeWidth="1.5" />
              <text x="20" y="4" fill="#38bdf8" fontSize="11" fontFamily="monospace">I = {fmt(sol.supplyCurrent * 1000, 1)} mA</text>
            </g>
          </svg>
        </div>

        {/* rule badges */}
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          <span className={`rounded-lg px-2.5 py-1 font-mono ${Math.abs(sol.loopVoltageSum) < 1e-9 ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'}`}>
            ΣV loop = {fmt(sol.loopVoltageSum, 4)} {Math.abs(sol.loopVoltageSum) < 1e-9 ? '✓ KVL' : '✗'}
          </span>
          {topology === 'mixed' && (
            <span className={`rounded-lg px-2.5 py-1 font-mono ${Math.abs(sol.junctionError) < 1e-9 ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'}`}>
              I₂ + I₃ − I₁ = {fmt(sol.junctionError, 4)} {Math.abs(sol.junctionError) < 1e-9 ? '✓ KCL' : '✗'}
            </span>
          )}
          <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {sol.resistanceLabel}
          </span>
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white/85 p-4 shadow-card backdrop-blur dark:border-slate-800 dark:bg-slate-900/85">
        <div className="flex overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
          {([['series', 'Series'], ['parallel', 'Parallel'], ['mixed', 'Mixed']] as const).map(([key, label]) => (
            <button key={key} onClick={() => setTopology(key)} className={`flex-1 px-2 py-1.5 text-xs font-medium transition ${topology === key ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>{label}</button>
          ))}
        </div>
        <Slider label="Battery emf" value={emf} min={3} max={24} step={1} unit="V" onChange={setEmf} />
        <Slider label="R₁" value={r1} min={10} max={1000} step={10} unit="Ω" onChange={setR1} />
        <Slider label="R₂" value={r2} min={10} max={1000} step={10} unit="Ω" onChange={setR2} />
        {topology === 'mixed' && <Slider label="R₃" value={r3} min={10} max={1000} step={10} unit="Ω" onChange={setR3} />}

        <div>
          <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Instruments</h3>
          <div className="flex gap-1.5">
            {(['V', 'I', 'P'] as MeterKeys[]).map((k) => (
              <button key={k} onClick={() => setMeter(k)} className={`flex-1 rounded-lg border px-2 py-1 text-xs font-medium transition ${meter === k ? 'border-blue-400 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300' : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}>
                {k === 'V' ? 'Voltage' : k === 'I' ? 'Current' : 'Power'}
              </button>
            ))}
          </div>
          <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2 text-xs dark:border-slate-800 dark:bg-slate-800/40">
            <p className="mb-1 font-mono text-slate-500 dark:text-slate-400">{meterName}</p>
            {values.map(([id, v]) => (
              <p key={id} className="flex justify-between text-slate-700 dark:text-slate-200">
                <span>{id.toUpperCase()}</span>
                <span className="font-mono">{fmt(v, 3)}</span>
              </p>
            ))}
            <p className="mt-1 flex justify-between border-t border-slate-200 pt-1 font-medium text-slate-800 dark:border-slate-700 dark:text-slate-100">
              <span>Supply</span>
              <span className="font-mono">{meter === 'V' ? fmt(emf) : meter === 'I' ? fmt(sol.supplyCurrent * 1000, 1) + ' mA' : fmt(emf * sol.supplyCurrent, 2) + ' W'}</span>
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
          <p><b>Try:</b> parallel mode → current splits by 1/R (junction rule); series → same current through both, voltages add to the emf (loop rule); mixed → classic R₁ + (R₂∥R₃) with both Kirchhoff checks live.</p>
        </div>
      </div>
    </div>
  );
}