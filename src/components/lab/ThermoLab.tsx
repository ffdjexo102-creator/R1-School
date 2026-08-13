'use client';

// ─── ThermoLab — ideal gas laws + first law, live P–V simulation ─────────────

import { useMemo, useState } from 'react';
import { idealGasPressure, runThermoProcess, type ThermoProcessKind } from '@/lib/lab/thermoSim';

const W = 760;
const H = 400;
const V_MAX = 0.03; // m³
const P_MAX = 400_000; // Pa

const fmt = (v: number, d = 1): string => (Number.isFinite(v) ? v.toFixed(d) : '—');

function Slider({ label, value, min, max, step, unit, onChange }: {
  label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <div className="mb-0.5 flex items-baseline justify-between text-xs">
        <span className="text-slate-600 dark:text-slate-300">{label}</span>
        <span className="font-mono text-slate-500 dark:text-slate-400">{value.toFixed(2)} {unit}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-blue-600" />
    </label>
  );
}

export function ThermoLab() {
  const [n, setN] = useState(1);
  const [T1, setT1] = useState(300);
  const [V1, setV1] = useState(0.01);
  const [kind, setKind] = useState<ThermoProcessKind>('isothermal');
  const [V2, setV2] = useState(0.02);
  const [T2, setT2] = useState(600);

  const result = useMemo(
    () => (kind === 'isochoric' ? runThermoProcess(n, T1, V1, { kind, T2 }) : runThermoProcess(n, T1, V1, { kind, V2 })),
    [n, T1, V1, kind, V2, T2],
  );

  const label = { isothermal: 'Isothermal (T = const)', adiabatic: 'Adiabatic (Q = 0)', isobaric: 'Isobaric (P = const)', isochoric: 'Isochoric (V = const)' }[kind];
  const color = { isothermal: '#38bdf8', adiabatic: '#fb923c', isobaric: '#a3e635', isochoric: '#f472b6' }[kind];

  const curve = useMemo(() => {
    const pts: { V: number; P: number }[] = [];
    const vStart = Math.min(result.from.V, result.to.V);
    const vEnd = Math.max(result.from.V, result.to.V) * 1.05;
    for (let i = 0; i < 240; i++) {
      const V = vStart + (i / 239) * (vEnd - vStart);
      if (kind === 'isothermal') pts.push({ V, P: idealGasPressure(n, T1, V) });
      else if (kind === 'adiabatic') {
        pts.push({ V, P: result.from.P * Math.pow(result.from.V / V, 5 / 3) });
      } else if (kind === 'isobaric') pts.push({ V, P: result.from.P });
      else pts.push({ V, P: result.from.P });
    }
    return pts;
  }, [result, kind, n, T1]);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <div>
        <canvas
          width={W}
          height={H}
          ref={(el) => {
            if (!el) return;
            const ctx = el.getContext('2d');
            if (!ctx) return;
            ctx.clearRect(0, 0, W, H);
            ctx.fillStyle = '#0b1220';
            ctx.fillRect(0, 0, W, H);

            const px = (v: number) => 70 + (v / V_MAX) * (W - 110);
            const py = (p: number) => H - 40 - (p / P_MAX) * (H - 70);

            // axes
            ctx.strokeStyle = 'rgba(148,163,184,0.5)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(70, H - 40);
            ctx.lineTo(W - 40, H - 40);
            ctx.lineTo(W - 40, 20);
            ctx.stroke();
            ctx.fillStyle = 'rgba(148,163,184,0.7)';
            ctx.font = '11px ui-monospace, monospace';
            ctx.fillText('V (m³)', W - 66, H - 20);
            ctx.fillText('P (Pa)', 12, 24);
            for (let v = 0; v <= V_MAX; v += 0.005) {
              const x = px(v);
              ctx.fillStyle = 'rgba(148,163,184,0.4)';
              ctx.fillText((v * 1000).toFixed(0) + ' L', x - 8, H - 22);
              ctx.strokeStyle = 'rgba(148,163,184,0.08)';
              ctx.beginPath();
              ctx.moveTo(x, H - 40);
              ctx.lineTo(x, 20);
              ctx.stroke();
            }
            for (let p = 0; p <= P_MAX; p += 100_000) {
              const y = py(p);
              ctx.fillStyle = 'rgba(148,163,184,0.4)';
              ctx.fillText((p / 1000).toFixed(0) + 'k', 12, y + 4);
              ctx.strokeStyle = 'rgba(148,163,184,0.08)';
              ctx.beginPath();
              ctx.moveTo(70, y);
              ctx.lineTo(W - 40, y);
              ctx.stroke();
            }

            // process curve
            ctx.strokeStyle = color;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            curve.forEach((pt, i) => {
              const x = px(pt.V);
              const y = py(pt.P);
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            });
            ctx.stroke();

            // states
            const drawState = (s: { V: number; P: number }, fill: string, tag: string) => {
              ctx.beginPath();
              ctx.arc(px(s.V), py(s.P), 5, 0, 2 * Math.PI);
              ctx.fillStyle = fill;
              ctx.fill();
              ctx.fillStyle = 'rgba(248,250,252,0.8)';
              ctx.font = '11px ui-monospace, monospace';
              ctx.fillText(tag, px(s.V) + 8, py(s.P) - 8);
            };
            drawState(result.from, '#38bdf8', `A: ${fmt(result.from.V * 1000)} L, ${fmt(result.from.P / 1000)} kPa`);
            drawState(result.to, '#f87171', `B: ${fmt(result.to.V * 1000)} L, ${fmt(result.to.P / 1000)} kPa`);

            // label
            ctx.fillStyle = color;
            ctx.font = 'bold 12px ui-monospace, monospace';
            ctx.fillText(label, 80, 40);
          }}
          className="block w-full rounded-2xl border border-slate-800"
        />

        {/* rule readouts */}
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          {[
            ['Work W (J)', result.work],
            ['Heat Q (J)', result.heat],
            ['ΔU (J)', result.dU],
          ].map(([name, v]) => (
            <div key={name as string} className="rounded-xl border border-slate-200 bg-white/85 p-3 text-center dark:border-slate-800 dark:bg-slate-900/85">
              <p className="text-[11px] uppercase tracking-wide text-slate-400">{name as string}</p>
              <p className="font-mono text-lg font-semibold text-slate-900 dark:text-slate-100">{fmt(v as number, 0)}</p>
            </div>
          ))}
        </div>
        <p className="mt-2 rounded-lg bg-slate-100/70 px-3 py-1.5 font-mono text-[11px] text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
          {result.label} · <span className={Math.abs(result.firstLawError) < 1e-6 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}>first law ΔU = Q − W ✓</span>
        </p>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white/85 p-4 shadow-card backdrop-blur dark:border-slate-800 dark:bg-slate-900/85">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Process (PV = nRT)</h3>
        <Slider label="Gas amount n" value={n} min={0.5} max={3} step={0.1} unit="mol" onChange={setN} />
        <Slider label="Initial T₁" value={T1} min={200} max={800} step={10} unit="K" onChange={setT1} />
        <Slider label="Initial V₁" value={V1 * 1000} min={2} max={20} step={0.5} unit="L" onChange={(v) => setV1(v / 1000)} />
        <div className="flex flex-wrap gap-1.5">
          {(['isothermal', 'adiabatic', 'isobaric', 'isochoric'] as ThermoProcessKind[]).map((k) => (
            <button key={k} onClick={() => setKind(k)} className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${kind === k ? 'bg-blue-600 text-white' : 'border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}>
              {k}
            </button>
          ))}
        </div>
        {kind !== 'isochoric'
          ? <Slider label="Final V₂" value={V2 * 1000} min={1} max={28} step={0.5} unit="L" onChange={(v) => setV2(v / 1000)} />
          : <Slider label="Final T₂" value={T2} min={200} max={900} step={10} unit="K" onChange={setT2} />}

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
          <p><b>Try:</b> isothermal → ΔU = 0, Q = W (curve PV = const); adiabatic → Q = 0, ΔU = −W (steeper curve, PV^γ = const); isochoric → W = 0, all heat goes to ΔU (nCvΔT); isobaric → W = PΔV. The first-law check stays ✓ for every path.</p>
        </div>
      </div>
    </div>
  );
}