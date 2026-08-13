'use client';

// ─── WavesLab — superposition of waves, simulated live ───────────────────────
// Every pixel on the canvas is computed from the physics rules:
//   yᵢ(x,t) = Aᵢ·sin(kᵢx − ωᵢt + φᵢ)          individual waves
//   y(x,t)  = Σᵢ yᵢ(x,t)                       principle of superposition
//   nodes at n·λ/2, I ∝ cos²(δ/2)              interference / standing waves
// The resultant is never hand-drawn — it is the sum of the waves.

import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import {
  toWave1D,
  waveY,
  superpose,
  standingWaveY,
  nodePositions,
  interferenceKind,
} from '@/lib/lab/waveSim';
import type { Wave1D } from '@/lib/lab/waveSim';

const W = 760;
const H = 340;
const X_MIN = 0;
const X_MAX = 8;

type Mode = 'superposition' | 'standing';

function Slider({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <div className="mb-0.5 flex items-baseline justify-between text-xs">
        <span className="text-slate-600 dark:text-slate-300">{label}</span>
        <span className="font-mono text-slate-500 dark:text-slate-400">
          {value.toFixed(2)} {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-blue-600"
      />
    </label>
  );
}

export function WavesLab() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<Mode>('superposition');
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);

  const [A1, setA1] = useState(1.0);
  const [lambda1, setLambda1] = useState(2.0);
  const [phi1, setPhi1] = useState(0);
  const [A2, setA2] = useState(0.6);
  const [lambda2, setLambda2] = useState(2.0);
  const [phi2, setPhi2] = useState(Math.PI / 2);
  const [speed, setSpeed] = useState(2.0);
  const [L, setL] = useState(6.0);

  const w1: Wave1D = toWave1D({ amplitude: A1, wavelength: lambda1, phase: phi1, speed });
  const w2: Wave1D = toWave1D({ amplitude: A2, wavelength: lambda2, phase: phi2, speed });

  // simulation clock
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setT((v) => (v + 0.04) % 20), 40);
    return () => window.clearInterval(id);
  }, [playing]);

  // draw every frame
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, W, H);

    const yScale = 110; // px per metre of amplitude
    const midY = H / 2 + 10;
    const xToPx = (x: number) => ((x - X_MIN) / (X_MAX - X_MIN)) * W;
    const yToPx = (y: number) => midY - y * yScale;

    // grid + axes
    ctx.strokeStyle = 'rgba(148,163,184,0.15)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= X_MAX; x += 1) {
      const px = xToPx(x);
      ctx.moveTo(px, 10);
      ctx.lineTo(px, H - 10);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(148,163,184,0.35)';
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(W, midY);
    ctx.stroke();
    ctx.fillStyle = 'rgba(148,163,184,0.5)';
    ctx.font = '10px ui-monospace, monospace';
    for (let x = 0; x <= X_MAX; x += 1) ctx.fillText(`${x} m`, xToPx(x) - 10, H - 2);

    const drawWave = (yFn: (x: number) => number, color: string, width: number, dash?: number[]) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash ?? []);
      ctx.beginPath();
      for (let px = 0; px <= W; px += 2) {
        const x = X_MIN + (px / W) * (X_MAX - X_MIN);
        const py = yToPx(yFn(x));
        if (px === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    };

    const xRange = mode === 'standing' ? Math.min(X_MAX, L) : X_MAX;
    const X_END = mode === 'standing' ? Math.min(X_MAX, L) : X_MAX;
    const amp = Math.max(A1, A2) * 2.2 + 0.3;

    if (mode === 'superposition') {
      drawWave((x) => waveY(w1, x, t), '#38bdf8', 1.5);
      drawWave((x) => waveY(w2, x, t), '#fb923c', 1.5, [6, 4]);
      drawWave((x) => superpose([w1, w2], x, t), '#f8fafc', 2.6);

      const probeX = xRange * 0.92;
      const kind = interferenceKind(w1, w2, probeX, t);
      const kindColor =
        kind === 'constructive' ? '#4ade80' : kind === 'destructive' ? '#f87171' : '#facc15';
      ctx.beginPath();
      ctx.arc(xToPx(probeX), yToPx(superpose([w1, w2], probeX, t)), 4, 0, 2 * Math.PI);
      ctx.fillStyle = kindColor;
      ctx.fill();
      ctx.fillStyle = 'rgba(248,250,252,0.7)';
      ctx.font = '11px ui-monospace, monospace';
      ctx.fillText(`probe → ${kind}`, xToPx(probeX) - 90, 22);
      void amp;
    } else {
      drawWave((x) => waveY({ ...w1, k: (2 * Math.PI) / lambda1 }, x, t), '#38bdf8', 1.5);
      drawWave((x) => standingWaveY(A1, lambda1, x, t, speed), '#22d3ee', 2.6);
      // reflection wall at L
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(xToPx(L), 10);
      ctx.lineTo(xToPx(L), H - 10);
      ctx.stroke();
      // nodes from the rule x = n·λ/2
      const nodes = nodePositions(L, lambda1);
      ctx.fillStyle = '#f87171';
      for (const nx of nodes) {
        ctx.beginPath();
        ctx.arc(xToPx(nx), midY, 4, 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(248,250,252,0.7)';
      ctx.font = '11px ui-monospace, monospace';
      ctx.fillText(`nodes at n·λ/2 (λ = ${lambda1.toFixed(1)} m → spacing ${(lambda1 / 2).toFixed(2)} m)`, 12, 22);
      void X_END;
    }
  }, [mode, t, A1, A2, lambda1, lambda2, phi1, phi2, speed, L, w1, w2]);

  const deltaAtProbe = mode === 'superposition';
  const phaseDiffRad = deltaAtProbe ? null : 0;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <div>
        <div className="overflow-hidden rounded-2xl border border-slate-800">
          <canvas ref={canvasRef} width={W} height={H} className="block w-full" />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <div className="flex overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
            {(
              [
                ['superposition', 'Superposition'],
                ['standing', 'Standing waves'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setMode(key)}
                className={`px-3 py-1.5 text-xs font-medium transition ${
                  mode === key
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            onClick={() => setPlaying((p) => !p)}
            className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-500"
          >
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {playing ? 'Pause' : 'Run'}
          </button>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">t = {t.toFixed(2)} s</span>

          {mode === 'superposition' && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              <b className="text-slate-700 dark:text-slate-200">Rule applied:</b> y(x,t) = y₁ + y₂ (superposition) —
              the white wave is the sum, never hand-drawn.
            </span>
          )}
          {mode === 'standing' && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              <b className="text-slate-700 dark:text-slate-200">Rule applied:</b> standing wave = incident +
              reflected; red dots are nodes at x = n·λ/2; f = v/λ = {(speed / lambda1).toFixed(2)} Hz.
            </span>
          )}
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white/85 p-4 shadow-card backdrop-blur dark:border-slate-800 dark:bg-slate-900/85">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Wave 1
        </h3>
        <Slider label="Amplitude A₁" value={A1} min={0.1} max={1.4} step={0.05} unit="m" onChange={setA1} />
        <Slider label="Wavelength λ₁" value={lambda1} min={0.5} max={4} step={0.1} unit="m" onChange={setLambda1} />
        {mode === 'superposition' && (
          <>
            <Slider label="Phase φ₁" value={phi1} min={0} max={2 * Math.PI} step={Math.PI / 16} unit="rad" onChange={setPhi1} />
            <h3 className="pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Wave 2
            </h3>
            <Slider label="Amplitude A₂" value={A2} min={0.1} max={1.4} step={0.05} unit="m" onChange={setA2} />
            <Slider label="Wavelength λ₂" value={lambda2} min={0.5} max={4} step={0.1} unit="m" onChange={setLambda2} />
            <Slider label="Phase φ₂" value={phi2} min={0} max={2 * Math.PI} step={Math.PI / 16} unit="rad" onChange={setPhi2} />
          </>
        )}
        {mode === 'standing' && (
          <Slider label="Length L (to wall)" value={L} min={2} max={8} step={0.1} unit="m" onChange={setL} />
        )}
        <Slider label="Wave speed v" value={speed} min={0.5} max={5} step={0.1} unit="m/s" onChange={setSpeed} />

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
          <p>
            <b className="text-slate-700 dark:text-slate-200">Try:</b> set φ₁ = 0, φ₂ = π, same λ → the white
            resultant is flat (destructive). Set φ₂ = 0 → amplitude doubles (constructive).
            {phaseDiffRad === null && ''}
          </p>
        </div>
      </div>
    </div>
  );
}