'use client';

// ─── QuantumLab — photoelectric effect + hydrogen levels (the rules are the
// ─── simulation): E = hf, K_max = hf − Φ, V₀ = K_max/e, λ₀ = hc/Φ, Eₙ = −13.6/n²

import { useMemo, useState } from 'react';
import {
  H_PLANCK,
  EV_TO_J,
  photonEnergyFromFrequency,
  maxKineticEnergyJ,
  stoppingVoltage,
  thresholdWavelength,
  hydrogenLevel,
  hydrogenTransition,
} from '@/lib/lab/quantumSim';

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

const C = 299_792_458;

const METALS: Record<string, number> = {
  'Sodium Φ = 2.28 eV': 2.28,
  'Calcium Φ = 2.87 eV': 2.87,
  'Cesium Φ = 2.14 eV': 2.14,
  'Gold Φ = 5.10 eV': 5.1,
};

export function QuantumLab() {
  const [metal, setMetal] = useState<keyof typeof METALS>('Sodium Φ = 2.28 eV');
  const [lambdaNm, setLambdaNm] = useState(450);
  const [nFrom, setNFrom] = useState(3);
  const [nTo, setNTo] = useState(2);

  const phi = METALS[metal] * EV_TO_J;
  const f = C / (lambdaNm * 1e-9);
  const photonEv = photonEnergyFromFrequency(f) / EV_TO_J;
  const kMax = maxKineticEnergyJ(f, phi);
  const emitted = kMax > 0;
  const vStop = stoppingVoltage(f, phi);
  const lambda0Nm = thresholdWavelength(phi) * 1e9;

  const effectiveNTo = Math.min(nTo, nFrom - 1);
  const transition = useMemo(() => hydrogenTransition(nFrom, effectiveNTo), [nFrom, effectiveNTo]);
  const level1 = hydrogenLevel(effectiveNTo);
  const level2 = hydrogenLevel(nFrom);

  // photoelectric energy diagram: bar heights proportional to energy
  const maxBar = Math.max(photonEv, phi, emitted ? photonEv - phi : 0, 1);
  const bar = (e: number, color: string) => (
    <div className="flex items-center gap-2">
      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
        <div className="w-full rounded-t-lg transition-all duration-200" style={{ height: `${(e / maxBar) * 100}%`, backgroundColor: color }} />
      </div>
      <span className="font-mono text-xs text-slate-600 dark:text-slate-300">{e.toFixed(2)} eV</span>
    </div>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* photoelectric */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white/85 p-4 shadow-card backdrop-blur dark:border-slate-800 dark:bg-slate-900/85">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Photoelectric effect — K_max = hf − Φ</h3>
        <div className="flex flex-wrap gap-1.5">
          {Object.keys(METALS).map((k) => (
            <button key={k} onClick={() => setMetal(k)} className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${metal === k ? 'bg-blue-600 text-white' : 'border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}>{k}</button>
          ))}
        </div>
        <Slider label="Light wavelength λ" value={lambdaNm} min={200} max={900} step={1} unit="nm" onChange={setLambdaNm} />

        <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
          {bar(photonEv, '#38bdf8')}
          {bar(phi, '#64748b')}
          {bar(emitted ? photonEv - phi : 0, emitted ? '#4ade80' : '#f87171')}
            <p className="pt-1 text-xs text-slate-500 dark:text-slate-400">
              hf = {photonEv.toFixed(2)} eV · work function Φ = {phi / EV_TO_J} eV · threshold λ₀ = hc/Φ = {lambda0Nm.toFixed(0)} nm
            </p>
          </div>

        {emitted ? (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm dark:border-emerald-800 dark:bg-emerald-950/40">
            <p className="font-semibold text-emerald-800 dark:text-emerald-300">Photoelectrons emitted</p>
            <p className="mt-1 font-mono text-xs text-emerald-700 dark:text-emerald-400">
              K_max = hf − Φ = {((photonEv - phi / EV_TO_J)).toFixed(2)} eV · stopping voltage V₀ = K_max/e = {vStop.toFixed(2)} V
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm dark:border-red-900 dark:bg-red-950/40">
            <p className="font-semibold text-red-700 dark:text-red-400">No emission — photon energy below the work function</p>
            <p className="mt-1 font-mono text-xs text-red-600 dark:text-red-500">
              hf = {photonEv.toFixed(2)} eV &lt; Φ = {phi / EV_TO_J} eV; threshold λ₀ = {lambda0Nm.toFixed(0)} nm (this λ = {lambdaNm.toFixed(0)} nm is longer)
            </p>
          </div>
        )}
      </div>

      {/* hydrogen */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white/85 p-4 shadow-card backdrop-blur dark:border-slate-800 dark:bg-slate-900/85">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Hydrogen levels — Eₙ = −13.6/n² eV</h3>
        <Slider label="Transition from n" value={nFrom} min={2} max={8} step={1} onChange={setNFrom} />
        <Slider label="Transition to n" value={effectiveNTo} min={1} max={Math.max(1, nFrom - 1)} step={1} onChange={(v) => setNTo(Math.min(v, nFrom - 1))} />

        <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50/70 p-3 font-mono text-xs dark:border-slate-800 dark:bg-slate-800/40">
          <p className="flex justify-between text-slate-500 dark:text-slate-400"><span>E(n = {nFrom})</span><span>{level2.toFixed(2)} eV</span></p>
          <p className="flex justify-between text-slate-500 dark:text-slate-400"><span>E(n = {nTo})</span><span>{level1.toFixed(2)} eV</span></p>
          <div className="my-2 border-t border-dashed border-slate-300 dark:border-slate-700" />
          <p className="flex justify-between text-slate-700 dark:text-slate-200">
            <span>Photon λ = hc/ΔE</span>
            <span className="font-semibold">{transition ? `${transition.wavelengthNm.toFixed(1)} nm` : '—'}</span>
          </p>
          <p className="flex justify-between text-slate-700 dark:text-slate-200">
            <span>Photon energy</span>
            <span className="font-semibold">{transition ? `${transition.energyEv.toFixed(3)} eV` : '—'}</span>
          </p>
        </div>

        {transition && (
          <div
            className="rounded-xl p-3 text-sm text-slate-900"
            style={{
              backgroundColor:
                transition.wavelengthNm < 400 ? '#8b5cf6' :
                transition.wavelengthNm < 500 ? '#3b82f6' :
                transition.wavelengthNm < 560 ? '#22d3ee' :
                transition.wavelengthNm < 620 ? '#4ade80' :
                transition.wavelengthNm < 700 ? '#f87171' : '#1f2937',
              color: transition.wavelengthNm < 500 || transition.wavelengthNm > 700 ? '#f8fafc' : '#0f172a',
            }}
          >
            <p className="font-semibold">
              {transition.wavelengthNm >= 620 && transition.wavelengthNm <= 700
                ? 'Balmer series — red line (Hα)'
                : transition.wavelengthNm >= 380 && transition.wavelengthNm <= 750
                  ? 'Visible spectrum line'
                  : 'Emission outside the visible range'}
            </p>
            <p className="mt-0.5 font-mono text-xs opacity-80">
              ΔE = E({nTo}) − E({nFrom}) = {(level1 - level2).toFixed(3)} eV → λ = {transition.wavelengthNm.toFixed(1)} nm
            </p>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
          <p><b>Rules applied:</b> E = hf = hc/λ with h = {H_PLANCK.toExponential(2)} J·s; photoelectric emission iff hf &gt; Φ, K_max = hf − Φ, V₀ = K_max/e; hydrogen lines from Eₙ = −13.6/n² (n=3→2 is Hα at {hydrogenTransition(3, 2)!.wavelengthNm.toFixed(0)} nm).</p>
        </div>
      </div>
    </div>
  );
}