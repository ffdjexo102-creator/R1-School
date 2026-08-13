'use client';

// ─── LabControls — HUD overlay: run controls, parameter sliders, readouts ─────

import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Timer, AlertTriangle } from 'lucide-react';
import { useLab } from '@/context/LabContext';

const fmt = (v: number, digits = 3): string => {
  if (!Number.isFinite(v)) return '—';
  if (Math.abs(v) >= 1000) return v.toExponential(2);
  return v.toFixed(digits).replace(/\.?0+$/, '');
};

/** Tiny live chart of the last ~120 samples of one measurement. */
function Sparkline({ measurementId }: { measurementId: string }) {
  const { engine } = useLab();
  const [points, setPoints] = useState<number[]>([]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      const buf = engine?.sensors.buffer(measurementId);
      if (!buf || buf.count === 0) {
        setPoints([]);
        return;
      }
      const n = Math.min(buf.count, 120);
      const pts: number[] = [];
      for (let i = 0; i < n; i++) {
        const s = buf.at(i);
        if (s) pts.push(s.v);
      }
      setPoints(pts);
    }, 150);
    return () => window.clearInterval(interval);
  }, [engine, measurementId]);

  if (points.length < 2) return <div className="h-8 w-24" />;

  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const w = 96;
  const h = 32;
  const step = w / (points.length - 1);
  const poly = points
    .map((v, i) => `${(i * step).toFixed(1)},${(h - 3 - ((v - min) / span) * (h - 6)).toFixed(1)}`)
    .join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0">
      <polyline
        points={poly}
        fill="none"
        stroke="#3b82f6"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        opacity="0.9"
      />
    </svg>
  );
}

export function LabControls() {
  const {
    definition,
    running,
    toggleRun,
    reset,
    time,
    params,
    paramValues,
    setParam,
    readings,
    landed,
  } = useLab();

  if (!definition) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col p-4 md:p-6">
      {/* top bar */}
      <div className="pointer-events-auto flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/80 p-3 shadow-card backdrop-blur dark:border-slate-800 dark:bg-slate-900/80">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100 md:text-base">
            {definition.title}
          </h2>
          <p className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
            <Timer className="h-3.5 w-3.5" />
            t = {fmt(time)} s
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={toggleRun}
            className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-500"
          >
            {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {running ? 'Pause' : 'Run'}
          </button>
          <button
            onClick={reset}
            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RotateCcw className="h-4 w-4" />
            Reset
          </button>
        </div>
      </div>

      {landed && (
        <div className="pointer-events-auto mt-3 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4" />
          The tracked object has landed — the run paused automatically.
        </div>
      )}

      <div className="mt-4 flex flex-1 flex-col justify-end gap-3">
        {params && params.length > 0 && (
          <div className="pointer-events-auto w-full max-w-md self-end rounded-2xl border border-slate-200 bg-white/85 p-4 shadow-card backdrop-blur dark:border-slate-800 dark:bg-slate-900/85">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Parameters
            </h3>
            <div className="space-y-3">
              {params.map((p) => (
                <label key={p.key} className="block">
                  <div className="mb-1 flex items-baseline justify-between text-sm">
                    <span className="text-slate-700 dark:text-slate-200">{p.label}</span>
                    <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                      {fmt(paramValues[p.key] ?? p.value)} {p.unit}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={p.min}
                    max={p.max}
                    step={p.step}
                    value={paramValues[p.key] ?? p.value}
                    onChange={(e) => setParam(p.key, Number(e.target.value))}
                    className="w-full accent-blue-600"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {(definition.measurements?.length ?? 0) > 0 && (
          <div className="pointer-events-auto w-full max-w-md self-end rounded-2xl border border-slate-200 bg-white/85 p-4 shadow-card backdrop-blur dark:border-slate-800 dark:bg-slate-900/85">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Measurements
            </h3>
            <div className="space-y-1.5">
              {definition.measurements.map((m) => {
                const r = readings[m.id];
                return (
                  <div key={m.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="shrink-0 text-slate-600 dark:text-slate-300">{m.label}</span>
                    <Sparkline measurementId={m.id} />
                    <span className="flex shrink-0 items-baseline gap-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                      <span>min {r ? fmt(r.min) : '—'}</span>
                      <span className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {r?.latest ? `${fmt(r.latest.v)} ${m.unit}` : '—'}
                      </span>
                      <span>max {r ? fmt(r.max) : '—'}</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}