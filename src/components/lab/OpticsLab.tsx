'use client';

// ─── OpticsLab — Snell's law, TIR, thin lens (the rules are the simulation) ──

import { useState } from 'react';
import { snellRefractionAngle, criticalAngle, thinLensImageDistance, thinLensMagnification } from '@/lib/lab/opticsSim';

const W = 760;
const H = 380;
const RAD = Math.PI / 180;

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

export function OpticsLab() {
  const [mode, setMode] = useState<'refraction' | 'lens'>('refraction');
  const [n2, setN2] = useState(1.5);
  const [theta1, setTheta1] = useState(40);
  const [f, setF] = useState(8);
  const [u, setU] = useState(16);

  const renderRefraction = (ctx: CanvasRenderingContext2D) => {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, W, H);
    const midY = H / 2;
    const originX = W / 2;
    const scale = 2.6; // px per degree-ish

    // interface
    ctx.strokeStyle = 'rgba(226,232,240,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(W, midY);
    ctx.stroke();
    ctx.fillStyle = 'rgba(148,163,184,0.5)';
    ctx.font = '11px ui-monospace, monospace';
    ctx.fillText(`n₁ = 1.00 (air)`, 12, midY + 16);
    ctx.fillText(`n₂ = ${n2.toFixed(2)}`, 12, midY - 8);

    // normal
    ctx.strokeStyle = 'rgba(148,163,184,0.25)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(originX, 0);
    ctx.lineTo(originX, H);
    ctx.stroke();
    ctx.setLineDash([]);

    // incident ray (down from top-left at angle θ1 to the normal)
    const drawRay = (angleDeg: number, fromX: number, fromY: number, len: number, color: string, width = 2) => {
      const a = angleDeg * RAD;
      const dx = Math.sin(a) * len;
      const dy = Math.cos(a) * len;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(fromX, fromY);
      ctx.lineTo(fromX + dx, fromY + dy);
      ctx.stroke();
    };

    // incident ray: entering from above-left heading down-right toward origin
    const theta2 = snellRefractionAngle(1.0, n2, theta1 * RAD);
    drawRay(-theta1, originX, midY - 60, 130, '#38bdf8', 2.5);
    // reflected
    drawRay(theta1, originX, midY, 130, '#fb923c', 2);
    if (theta2 !== null) {
      // refracted: angle θ2 relative to the normal, going down
      ctx.strokeStyle = '#a3e635';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(originX, midY);
      ctx.lineTo(originX + Math.sin(theta2) * 150 * (theta2 < Math.PI / 2 ? 1 : -1), midY + Math.cos(theta2) * 150);
      ctx.stroke();
      ctx.fillStyle = 'rgba(163,230,53,0.9)';
      ctx.fillText(
        `refracted θ₂ = ${(theta2 / RAD).toFixed(1)}°  (sin θ₂ = n₁/n₂·sin θ₁)`,
        originX + 10,
        midY + 70,
      );
    } else {
      ctx.fillStyle = '#f87171';
      ctx.font = 'bold 14px ui-monospace, monospace';
      ctx.fillText(`TOTAL INTERNAL REFLECTION — θ₁ > θc`, originX - 150, midY + 70);
      const thetaC = criticalAngle(1.0, n2);
      ctx.fillStyle = 'rgba(248,113,113,0.8)';
      ctx.font = '11px ui-monospace, monospace';
      ctx.fillText(`θc = sin⁻¹(n₂/n₁) = ${(thetaC! / RAD).toFixed(1)}°`, originX - 150, midY + 92);
    }
    // angle arc
    ctx.strokeStyle = 'rgba(248,250,252,0.4)';
    ctx.beginPath();
    ctx.arc(originX, midY, 40, Math.PI - theta1 * RAD, Math.PI, true);
    ctx.stroke();
    ctx.fillStyle = 'rgba(248,250,252,0.7)';
    ctx.fillText(`θ₁ = ${theta1}°`, originX - 80, midY - 14);
  };

  const renderLens = (ctx: CanvasRenderingContext2D) => {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, W, H);
    const midY = H / 2;
    const lensX = W * 0.62;
    const pxPerM = 16;
    const objX = lensX - u * pxPerM;
    const scale = (frac: number) => f * pxPerM * frac; // object height in px relative to f

    const objectH = Math.min(scale(0.6), 120);
    const v = thinLensImageDistance(f * 0.1, u * 0.1); // dm → m conversion consistent

    // optical axis
    ctx.strokeStyle = 'rgba(148,163,184,0.35)';
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(W, midY);
    ctx.stroke();

    // lens symbol
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lensX, midY - 70);
    ctx.lineTo(lensX, midY + 70);
    ctx.stroke();
    ctx.strokeStyle = '#94a3b8';
    ctx.beginPath();
    ctx.moveTo(lensX - 8, midY - 26);
    ctx.lineTo(lensX + 8, midY - 26);
    ctx.moveTo(lensX - 8, midY + 26);
    ctx.lineTo(lensX + 8, midY + 26);
    ctx.stroke();
    ctx.fillStyle = 'rgba(226,232,240,0.8)';
    ctx.fillText(`f = ${f.toFixed(0)}`, lensX - 36, midY - 82);

    // object
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(objX, midY);
    ctx.lineTo(objX, midY - objectH);
    ctx.stroke();
    ctx.fillStyle = 'rgba(248,250,252,0.7)';
    ctx.fillText('object', objX - 22, midY + 16);

    // image (computed by the thin-lens equation — the rule IS the renderer)
    if (v !== null) {
      const vPx = v * 10 * pxPerM; // dm → px
      const imgX = lensX + vPx;
      const m = thinLensMagnification(f * 0.1, u * 0.1)!;
      const imgH = objectH * Math.abs(m);
      if (imgX < W - 30 && m < 0 && Math.abs(m) < 4) {
        ctx.strokeStyle = '#a3e635';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(imgX, midY);
        ctx.lineTo(imgX, midY - imgH);
        ctx.stroke();
        ctx.fillStyle = 'rgba(163,230,53,0.9)';
        ctx.fillText(`image at v = ${(v * 10).toFixed(1)} (1/f = 1/u + 1/v)`, lensX + 20, midY - 92);
        ctx.fillText(`m = v/u = ${m.toFixed(2)} (inverted)`, lensX + 20, midY - 74);
      } else {
        ctx.fillStyle = '#facc15';
        ctx.fillText(m > 0 ? 'virtual image' : `image too far → v = ${(v * 10).toFixed(1)}`, lensX + 20, midY - 92);
      }
    } else {
      ctx.fillStyle = '#f87171';
      ctx.fillText('object at focal point → rays parallel, no image', lensX + 20, midY - 92);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <div>
        <canvas width={W} height={H} ref={(el) => {
          if (!el) return;
          const ctx = el.getContext('2d');
          if (!ctx) return;
          if (mode === 'refraction') renderRefraction(ctx);
          else renderLens(ctx);
        }} className="block w-full rounded-2xl border border-slate-800" />
        <p className="mt-3 max-w-2xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          <b className="text-slate-700 dark:text-slate-200">Rules applied:</b> the rays are drawn from{' '}
          <code className="font-mono">sin θ₂ = (n₁/n₂)·sin θ₁</code> (reflected ray at θ₁),{' '}
          <code className="font-mono">θc = sin⁻¹(n₂/n₁)</code> for TIR, and the image position from{' '}
          <code className="font-mono">1/f = 1/u + 1/v</code>.
        </p>
      </div>
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white/85 p-4 shadow-card backdrop-blur dark:border-slate-800 dark:bg-slate-900/85">
        <div className="flex overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
          {([['refraction', 'Refraction'], ['lens', 'Thin lens']] as const).map(([key, label]) => (
            <button key={key} onClick={() => setMode(key)} className={`flex-1 px-3 py-1.5 text-xs font-medium transition ${mode === key ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>{label}</button>
          ))}
        </div>
        {mode === 'refraction' && (
          <>
            <Slider label="Refractive index n₂" value={n2} min={1} max={2.4} step={0.01} onChange={setN2} />
            <Slider label="Angle of incidence θ₁" value={theta1} min={0} max={85} step={1} unit="°" onChange={setTheta1} />
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
              <p><b>Try glass→air-like setups:</b> n₂ &lt; n₁ isn't possible here (air on top) — but set n₂ = 1.0 and θ₁ = 85°: with n₂ &gt; n₁ no TIR occurs. For TIR, flip mentally: the rule needs n₁ &gt; n₂.</p>
            </div>
          </>
        )}
        {mode === 'lens' && (
          <>
            <Slider label="Focal length f" value={f} min={4} max={12} step={0.5} unit="dm" onChange={setF} />
            <Slider label="Object distance u" value={u} min={2} max={24} step={0.5} unit="dm" onChange={setU} />
          </>
        )}
      </div>
    </div>
  );
}