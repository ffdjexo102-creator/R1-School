'use client';

// ─── FieldLab — electrostatic superposition, simulated live ──────────────────
// The rules of physics are THE simulation:
//   E(r) = Σᵢ k·qᵢ·(r−rᵢ)/|r−rᵢ|³   field superposition (drawn as vectors)
//   V(r) = Σᵢ k·qᵢ/|r−rᵢ|            potential superposition (heat map)
//   F = q·E,  a = F/m                 test-charge trajectory (Euler)
// Click the canvas to place charges; select one to edit its charge.

import { useEffect, useRef, useState } from 'react';
import { Minus, Play, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  COULOMB_K,
  electricField,
  electricPotential,
  traceParticle,
  type ChargedParticle,
  type PointCharge,
} from '@/lib/lab/fieldSim';

const W = 760;
const H = 440;
const X_RANGE = 8; // world half-extent (m)
const Y_RANGE = 5;

function fmtE(v: number): string {
  if (!Number.isFinite(v) || Math.abs(v) < 1e-9) return '0';
  return v.toExponential(1);
}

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

let chargeSeq = 0;

export function FieldLab() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [charges, setCharges] = useState<PointCharge[]>([
    { id: 'c1', q: 2e-9, x: -3, y: 0 },
    { id: 'c2', q: -2e-9, x: 3, y: 0 },
  ]);
  const [armed, setArmed] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [particle, setParticle] = useState<ChargedParticle | null>(null);
  const [trace, setTrace] = useState<{ x: number; y: number }[]>([]);
  const [qT, setQT] = useState(1e-9);
  const [mT, setMT] = useState(1e-5);
  const [vxT, setVXT] = useState(6);
  const [vyT, setVYT] = useState(0);

  const chargesRef = useRef(charges);
  chargesRef.current = charges;
  const traceRef = useRef(trace);
  traceRef.current = trace;

  const selected = charges.find((c) => c.id === selectedId) ?? null;

  const worldToCanvas = (x: number, y: number): [number, number] => [
    (x / X_RANGE) * (W / 2) + W / 2,
    H / 2 - (y / Y_RANGE) * (H / 2),
  ];

  const click = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const py = ((e.clientY - rect.top) / rect.height) * H;
    const wx = ((px - W / 2) / (W / 2)) * X_RANGE;
    const wy = ((H / 2 - py) / (H / 2)) * Y_RANGE;

    const hit = charges.find((c) => Math.hypot(c.x - wx, c.y - wy) < 0.6);
    if (hit) {
      setSelectedId(hit.id);
      setArmed(null);
      return;
    }
    if (armed !== null) {
      setCharges((prev) => [...prev, { id: `c${++chargeSeq}`, q: armed, x: wx, y: wy }]);
      setArmed(null);
    }
  };

  const launch = () => {
    if (!particle) return;
    const tr = traceParticle(particle, chargesRef.current, 0.02, 600, {
      width: X_RANGE * 2,
      height: Y_RANGE * 2,
    });
    setTrace(tr);
  };

  // reveal the trace progressively
  useEffect(() => {
    if (trace.length === 0) return;
    let i = 0;
    const id = window.setInterval(() => {
      i += 8;
      setTrace((prev) => prev.slice(0, Math.min(i, prev.length)));
      if (i >= trace.length) window.clearInterval(id);
    }, 30);
    return () => window.clearInterval(id);
  }, []);

  // draw
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, W, H);

    // equipotential heat map (scalar superposition V = Σ kq/r)
    const gridX = 48;
    const gridY = 30;
    let vMin = Infinity;
    let vMax = -Infinity;
    const grid: number[][] = [];
    for (let gy = 0; gy < gridY; gy++) {
      const wy = Y_RANGE - (2 * Y_RANGE * gy) / gridY;
      grid.push([]);
      for (let gx = 0; gx < gridX; gx++) {
        const wx = -X_RANGE + (2 * X_RANGE * gx) / gridX;
        const v = electricPotential(charges, { x: wx, y: wy }, 0.5);
        grid[gy].push(v);
        if (v < vMin) vMin = v;
        if (v > vMax) vMax = v;
      }
    }
    const span = Math.max(vMax - vMin, 1e-12);
    for (let gy = 0; gy < gridY; gy++) {
      for (let gx = 0; gx < gridX; gx++) {
        const n = (grid[gy][gx] - vMin) / span;
        const px = (gx / gridX) * W;
        const py = (gy / gridY) * H;
        const r = Math.round(20 + n * 215);
        const b = Math.round(215 - n * 195);
        ctx.fillStyle = `rgba(${r}, 60, ${b}, 0.28)`;
        ctx.fillRect(px, py, W / gridX + 1, H / gridY + 1);
      }
    }

    // field vectors (superposition E = Σ kq/r² r̂)
    const cols = 13;
    const rows = 8;
    ctx.lineWidth = 1.4;
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const wx = -X_RANGE * 0.85 + (2 * X_RANGE * 0.85 * gx) / (cols - 1);
        const wy = Y_RANGE * 0.85 - (2 * Y_RANGE * 0.85 * gy) / (rows - 1);
        const e = electricField(charges, { x: wx, y: wy }, 0.6);
        const mag = Math.hypot(e.x, e.y);
        if (mag < 1e-6) continue;
        const [px, py] = worldToCanvas(wx, wy);
        const len = Math.min(10 + Math.log10(1 + mag) * 8, 26);
        const ux = e.x / mag;
        const uy = e.y / mag;
        const strength = Math.min(Math.log10(1 + mag) / 5, 1);
        ctx.strokeStyle = `rgba(${Math.round(96 + 160 * strength)}, ${Math.round(220 - 80 * strength)}, 255, 0.85)`;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + ux * len, py - uy * len);
        ctx.stroke();
        const head = 4;
        ctx.beginPath();
        ctx.moveTo(px + ux * len, py - uy * len);
        ctx.lineTo(px + ux * (len - head) - uy * head * 0.5, py - uy * (len - head) + ux * head * 0.5);
        ctx.lineTo(px + ux * (len - head) + uy * head * 0.5, py - uy * (len - head) - ux * head * 0.5);
        ctx.closePath();
        ctx.fillStyle = ctx.strokeStyle as string;
        ctx.fill();
      }
    }

    // charges
    for (const c of charges) {
      const [px, py] = worldToCanvas(c.x, c.y);
      ctx.beginPath();
      ctx.arc(px, py, c.q > 0 ? 9 : 8, 0, 2 * Math.PI);
      ctx.fillStyle = c.q > 0 ? '#ef4444' : '#3b82f6';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(c.q > 0 ? '+' : '−', px, py + 3.5);
      if (c.id === selectedId) {
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 15, 0, 2 * Math.PI);
        ctx.stroke();
      }
    }

    // test particle trace
    if (trace.length > 1) {
      ctx.strokeStyle = 'rgba(250,204,21,0.9)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < trace.length; i++) {
        const [px, py] = worldToCanvas(trace[i].x, trace[i].y);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      const last = trace[trace.length - 1];
      if (last) {
        const [px, py] = worldToCanvas(last.x, last.y);
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, 2 * Math.PI);
        ctx.fillStyle = '#facc15';
        ctx.fill();
      }
    }
    ctx.textAlign = 'left';
  }, [charges, selectedId, trace, particle]);

  // midpoint superposition check (2 charges)
  const two = charges.length === 2;
  const mid = two
    ? electricField(charges, { x: 0, y: 0 }, 0.05)
    : null;
  const midMag = mid ? Math.hypot(mid.x, mid.y) : null;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <div>
        <div className="overflow-hidden rounded-2xl border border-slate-800">
          <canvas ref={canvasRef} width={W} height={H} className="block w-full cursor-crosshair" onClick={click} />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="rounded-lg bg-slate-100 px-2 py-1 dark:bg-slate-800">Click canvas to place a charge</span>
          <button
            onClick={() => setArmed(2e-9)}
            className={`flex items-center gap-1 rounded-lg border px-2 py-1 font-medium transition ${
              armed === 2e-9
                ? 'border-red-400 bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-300'
                : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Plus className="h-3 w-3" /> +2 nC
          </button>
          <button
            onClick={() => setArmed(-2e-9)}
            className={`flex items-center gap-1 rounded-lg border px-2 py-1 font-medium transition ${
              armed === -2e-9
                ? 'border-blue-400 bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300'
                : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Minus className="h-3 w-3" /> −2 nC
          </button>

          {two && (
            <span className="rounded-lg bg-slate-100 px-2 py-1 font-mono dark:bg-slate-800">
              midpoint: E = {fmtE(mid?.x ?? 0)} + {fmtE(mid?.y ?? 0)} ŷ N/C (|E| = {fmtE(midMag ?? 0)})
            </span>
          )}
        </div>

        <p className="mt-3 max-w-2xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          <b className="text-slate-700 dark:text-slate-200">Rules applied (the simulation IS the rule):</b>{' '}
          field vectors and the heat map are computed by superposition —{' '}
          <code className="font-mono">E(r) = Σ k·q·(r−rᵢ)/|r−rᵢ|³</code>, <code className="font-mono">V(r) = Σ kq/|r−rᵢ|</code>,
          k = {COULOMB_K.toExponential(1)} N·m²/C². Same-sign equal charges cancel at the midpoint; opposite charges
          double the field there (|E| = 2kq/d²).
        </p>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white/85 p-4 shadow-card backdrop-blur dark:border-slate-800 dark:bg-slate-900/85">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Charges
          </h3>
          {selected && (
            <button
              onClick={() => {
                setCharges((prev) => prev.filter((c) => c.id !== selected.id));
                setSelectedId(null);
              }}
              className="flex items-center gap-1 rounded-lg p-1 text-xs text-red-500 transition hover:bg-red-50 dark:hover:bg-red-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" /> remove
            </button>
          )}
        </div>
        {charges.length === 0 && <p className="text-xs text-slate-400">No charges — click the canvas to place one.</p>}
        <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
          {charges.map((c) => (
            <li
              key={c.id}
              onClick={() => setSelectedId(c.id)}
              className={`flex cursor-pointer justify-between rounded-lg border px-2 py-1 transition ${
                c.id === selectedId
                  ? 'border-blue-400 bg-blue-50 dark:bg-blue-950/40'
                  : 'border-slate-200 hover:border-blue-300 dark:border-slate-700'
              }`}
            >
              <span>
                {c.q > 0 ? '+' : '−'} charge at ({c.x.toFixed(1)}, {c.y.toFixed(1)})
              </span>
              <span className="font-mono text-slate-400">{(c.q * 1e9).toFixed(1)} nC</span>
            </li>
          ))}
        </ul>

        {selected && (
          <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Selected charge
            </h3>
            <Slider
              label="Charge q"
              value={selected.q * 1e9}
              min={-10}
              max={10}
              step={0.5}
              unit="nC"
              onChange={(v) =>
                setCharges((prev) => prev.map((c) => (c.id === selected.id ? { ...c, q: v * 1e-9 } : c)))
              }
            />
          </div>
        )}

        <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Test particle (F = qE)
          </h3>
          <Slider label="Charge q" value={qT * 1e9} min={-10} max={10} step={0.5} unit="nC" onChange={(v) => setQT(v * 1e-9)} />
          <Slider label="Mass m" value={mT * 1e5} min={0.1} max={100} step={0.1} unit="×10⁻⁵ kg" onChange={(v) => setMT(v * 1e-5)} />
          <Slider label="Launch vₓ" value={vxT} min={-15} max={15} step={0.5} unit="m/s" onChange={setVXT} />
          <Slider label="Launch vᵧ" value={vyT} min={-15} max={15} step={0.5} unit="m/s" onChange={setVYT} />
          <div className="flex gap-2">
            <button
              onClick={() => setParticle({ id: 'p', q: qT, m: mT, x: -7, y: 3, vx: vxT, vy: vyT })}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-2 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Place particle
            </button>
            <button
              onClick={launch}
              disabled={!particle}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-2 py-1.5 text-xs font-medium text-white transition hover:bg-blue-500 disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5" /> Launch
            </button>
            <button
              onClick={() => {
                setParticle(null);
                setTrace([]);
              }}
              className="flex items-center justify-center rounded-xl border border-slate-200 px-2 py-1.5 text-xs text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
          <p>
            <b className="text-slate-700 dark:text-slate-200">Try:</b> two equal <b>same-sign</b> charges → the
            midpoint vectors cancel (E = 0). Flip one charge → the field doubles at the midpoint (superposition of
            two equal contributions).
          </p>
        </div>
      </div>
    </div>
  );
}