'use client';

// ─── NuclearLab — radioactive decay N(t) = N₀·e^(−λt), half-life ─────────────

import { useEffect, useRef, useState } from 'react';
import { decayCount, halfLifeFromLambda, lambdaFromHalfLife, decayByHalfLives, activity } from '@/lib/lab/nuclearSim';

const W = 760;
const H = 360;

const fmt = (v: number, d = 1): string => (Number.isFinite(v) ? v.toFixed(d) : '—');

function Slider({ label, value, min, max, step, unit, onChange }: {
  label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <div className="mb-0.5 flex items-baseline justify-between text-xs">
        <span className="text-slate-600 dark:text-slate-300">{label}</span>
        <span className="font-mono text-slate-500 dark:text-slate-400">{value.toFixed(1)} {unit}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-blue-600" />
    </label>
  );
}

export function NuclearLab() {
  const [N0, setN0] = useState(1000);
  const [tHalf, setTHalf] = useState(10);
  const [tMax, setTMax] = useState(50);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setT((v) => (v + 0.2 >= tMax ? 0 : v + 0.2)), 60);
    return () => window.clearInterval(id);
  }, [playing, tMax]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, W, H);

    const px = (tv: number) => 70 + (tv / tMax) * (W - 110);
    const py = (n: number) => H - 40 - (n / N0) * (H - 70);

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
    ctx.fillText('t (s)', W - 70, H - 20);
    ctx.fillText('N(t)', 10, 22);
    for (let h = 0; h <= N0; h += N0 / 4) {
      const y = py(h);
      ctx.fillStyle = 'rgba(148,163,184,0.4)';
      ctx.fillText(String(Math.round(h)), 12, y + 4);
      ctx.strokeStyle = 'rgba(148,163,184,0.08)';
      ctx.beginPath();
      ctx.moveTo(70, y);
      ctx.lineTo(W - 40, y);
      ctx.stroke();
    }

    // the decay law curve
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i <= 300; i++) {
      const tv = (i / 300) * tMax;
      const n = decayByHalfLives(N0, tHalf, tv);
      if (i === 0) ctx.moveTo(px(tv), py(n));
      else ctx.lineTo(px(tv), py(n));
    }
    ctx.stroke();

    // half-life markers
    const h1 = tHalf;
    const h2 = 2 * tHalf;
    const h3 = 3 * tHalf;
    for (const [h, label] of [[h1, 't½'], [h2, '2·t½'], [h3, '3·t½']] as const) {
      if (h > tMax) continue;
      const n = decayByHalfLives(N0, tHalf, h);
      ctx.strokeStyle = 'rgba(251,146,60,0.5)';
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(px(h), py(n));
      ctx.lineTo(px(h), H - 40);
      ctx.lineTo(70, py(n));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(251,146,60,0.9)';
      ctx.fillText(`${label}: ${Math.round(n)} = N₀/2^${h / tHalf}`, px(h) + 6, py(n) - 6);
    }

    // live marker
    ctx.beginPath();
    ctx.arc(px(t), py(decayByHalfLives(N0, tHalf, t)), 5, 0, 2 * Math.PI);
    ctx.fillStyle = '#f472b6';
    ctx.fill();
    ctx.fillStyle = 'rgba(248,250,252,0.8)';
    ctx.font = '11px ui-monospace, monospace';
    ctx.fillText(`t = ${fmt(t, 1)} s → N = ${Math.round(decayByHalfLives(N0, tHalf, t))}`, px(t) + 10, py(decayByHalfLives(N0, tHalf, t)) - 10);
  }, [N0, tHalf, tMax, t]);

  const lambda = lambdaFromHalfLife(tHalf);
  const nNow = decayCount(N0, lambda, t);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <div>
        <canvas ref={canvasRef} width={W} height={H} className="block w-full rounded-2xl border border-slate-800" />
        <p className="mt-3 max-w-2xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          <b className="text-slate-700 dark:text-slate-200">Rules applied:</b> the curve is <code className="font-mono">N(t) = N₀·e^(−λt) = N₀·2^(−t/t½)</code> with <code className="font-mono">t½ = ln2/λ</code>. Half-life markers: after one half-life the sample is exactly N₀/2, after two N₀/4 — the rule, drawn from the same formula.
        </p>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white/85 p-4 shadow-card backdrop-blur dark:border-slate-800 dark:bg-slate-900/85">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Sample</h3>
        <Slider label="Initial nuclei N₀" value={N0} min={100} max={5000} step={100} onChange={setN0} />
        <Slider label="Half-life t½" value={tHalf} min={2} max={30} step={0.5} unit="s" onChange={setTHalf} />
        <Slider label="Chart horizon" value={tMax} min={10} max={150} step={5} unit="s" onChange={setTMax} />

        <div className="flex items-center gap-2">
          <button
            onClick={() => setPlaying((p) => !p)}
            className="flex-1 rounded-xl bg-blue-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-blue-500"
          >
            {playing ? 'Pause' : 'Run decay'}
          </button>
          <button onClick={() => setT(0)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
            Reset t
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 font-mono text-xs dark:border-slate-800 dark:bg-slate-800/40">
          <p className="flex justify-between text-slate-500 dark:text-slate-400"><span>λ = ln2/t½</span><span>{lambda.toExponential(2)} s⁻¹</span></p>
          <p className="flex justify-between text-slate-500 dark:text-slate-400"><span>N(t) at t = {fmt(t, 1)} s</span><span className="text-slate-800 dark:text-slate-200">{Math.round(nNow)}</span></p>
          <p className="flex justify-between text-slate-500 dark:text-slate-400"><span>Activity A = λN</span><span className="text-slate-800 dark:text-slate-200">{activity(nNow, lambda).toExponential(2)} Bq</span></p>
          <p className="mt-1.5 flex justify-between border-t border-slate-200 pt-1.5 dark:border-slate-700">
            <span className="text-slate-600 dark:text-slate-300">Check N(t½)</span>
            <span className={Math.abs(nNow - decayByHalfLives(N0, tHalf, t)) < 1e-6 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-800 dark:text-slate-200'}>
              {Math.round(nNow)} ≈ N₀·2^(−t/t½)
            </span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
          <p><b>Try:</b> (t½ = 10 s) at t = 10 s the live dot sits exactly at 500 = N₀/2; at 20 s at 250 = N₀/4; 30 s → 125. Every state is computed from the decay law.</p>
        </div>
      </div>
    </div>
  );
}