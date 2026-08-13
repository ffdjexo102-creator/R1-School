'use client';

// ─── SandboxPanel — interactive experiment builder for the free lab ───────────
// Real physics, hands-on setup: choose objects, drop them at any height, set
// launch velocities, tune the world (gravity, floor, bounds), then run and
// measure with live sensors. Everything runs on the real Rapier engine.

import { useEffect, useRef, useState } from 'react';
import {
  Box,
  Circle,
  Cylinder,
  FlaskConical,
  Move,
  Pause,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useLab } from '@/context/LabContext';
import type { LabObjectTypeId, MeasurementConfig } from '@/lib/lab/types';
import { emptyDefinition } from '@/lib/lab/experimentSchema';

const PALETTE: { type: LabObjectTypeId; label: string; y: number; Icon: typeof Box }[] = [
  { type: 'ball', label: 'Ball', y: 3.0, Icon: Circle },
  { type: 'sphere', label: 'Sphere', y: 3.0, Icon: Circle },
  { type: 'box', label: 'Box', y: 1.0, Icon: Box },
  { type: 'block', label: 'Block', y: 1.0, Icon: Box },
  { type: 'cylinder', label: 'Cylinder', y: 1.5, Icon: Cylinder },
  { type: 'ramp', label: 'Ramp', y: 0.4, Icon: Move },
  { type: 'platform', label: 'Platform', y: 1.0, Icon: Box },
  { type: 'weight', label: 'Weight', y: 2.5, Icon: FlaskConical },
];

const fmt = (v: number): string => (Number.isFinite(v) ? v.toFixed(3).replace(/\.?0+$/, '') : '—');

/** Sensor configs for one object so every placed body can be measured. */
function sensorConfigsFor(objectId: string): MeasurementConfig[] {
  return [
    { id: `${objectId}:y`, kind: 'position', objectId, axis: 'y', label: 'Height', unit: 'm' },
    { id: `${objectId}:v`, kind: 'velocity', objectId, axis: 'magnitude', label: 'Speed', unit: 'm/s' },
    { id: `${objectId}:E`, kind: 'energy', objectId, axis: 'magnitude', label: 'Mechanical energy', unit: 'J' },
  ];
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
          {fmt(value)} {unit}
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

export function SandboxPanel() {
  const {
    engine,
    definition,
    selectedId,
    select,
    running,
    toggleRun,
    reset,
    spawnObject,
    removeObject,
    setProp,
    loadDefinition,
  } = useLab();
  const [gravity, setGravity] = useState(9.81);
  const [sensorConfigs, setSensorConfigs] = useState<MeasurementConfig[]>([]);
  const [live, setLive] = useState<Record<string, string>>({});
  const gravityRef = useRef(gravity);
  gravityRef.current = gravity;

  // load the empty world once the engine is ready
  const loadedRef = useRef(false);
  useEffect(() => {
    if (!engine || loadedRef.current) return;
    loadedRef.current = true;
    loadDefinition(emptyDefinition('free_lab', 'Free Lab — Sandbox'));
  }, [engine, loadDefinition]);

  // keep the sensor bank in sync with the objects present
  useEffect(() => {
    const objects = engine?.getDefinition()?.objects ?? [];
    const configs = objects.flatMap((o) => (o.fixed ? [] : sensorConfigsFor(o.id)));
    engine?.sensors.setConfigs(configs);
    setSensorConfigs(configs);
  }, [engine, definition?.objects.length]);

  // live instrument readouts
  useEffect(() => {
    const interval = window.setInterval(() => {
      const map: Record<string, string> = {};
      for (const cfg of sensorConfigs) {
        const r = engine?.sensors.reading(cfg);
        map[cfg.id] = r?.latest ? `${fmt(r.latest.v)} ${cfg.unit}` : '—';
      }
      setLive(map);
    }, 120);
    return () => window.clearInterval(interval);
  }, [engine, sensorConfigs]);

  const selected = definition?.objects.find((o) => o.id === selectedId) ?? null;

  const changeGravity = (g: number) => {
    setGravity(g);
    if (!definition) return;
    loadDefinition({ ...definition, world: { ...definition.world, gravity: g } });
  };

  const addObject = (type: LabObjectTypeId, y: number) => {
    spawnObject(type, { x: 0, y, z: 0 });
  };

  const patch = (prop: string, value: unknown) => {
    if (selectedId) setProp(selectedId, prop, value);
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col">
      {/* top bar */}
      <div className="pointer-events-auto flex items-center justify-between gap-3 self-end rounded-2xl border border-slate-200 bg-white/85 p-3 shadow-card backdrop-blur dark:border-slate-800 dark:bg-slate-900/85">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Free Lab — Sandbox</h2>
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

      {/* left dock */}
      <div className="pointer-events-auto mt-4 w-72 max-h-[70vh] space-y-3 overflow-y-auto self-start rounded-2xl border border-slate-200 bg-white/90 p-4 shadow-card backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
        <div>
          <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            World
          </h3>
          <Slider label="Gravity g" value={gravity} min={0} max={30} step={0.1} unit="m/s²" onChange={changeGravity} />
        </div>

        <div>
          <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Place objects
          </h3>
          <div className="grid grid-cols-2 gap-1.5">
            {PALETTE.map(({ type, label, y, Icon }) => (
              <button
                key={type}
                onClick={() => addObject(type, y)}
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 transition hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-500 dark:hover:text-blue-300"
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>

        {selected ? (
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Selected — {selected.name}
              </h3>
              <button
                onClick={() => removeObject(selected.id)}
                className="rounded-lg p-1 text-red-500 transition hover:bg-red-50 dark:hover:bg-red-950/40"
                title="Remove object"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-2">
              <Slider label="Position y" value={selected.position.y} min={0} max={15} step={0.1} unit="m" onChange={(v) => patch('positionY', v)} />
              <Slider label="Velocity x" value={selected.velocity.x} min={-30} max={30} step={0.5} unit="m/s" onChange={(v) => patch('velocity', { ...selected.velocity, x: v })} />
              <Slider label="Velocity y" value={selected.velocity.y} min={-30} max={30} step={0.5} unit="m/s" onChange={(v) => patch('velocity', { ...selected.velocity, y: v })} />
              <Slider label="Radius" value={selected.radius || selected.size?.x || 0.5} min={0.1} max={3} step={0.05} unit="m" onChange={(v) => patch('radius', v)} />
              <Slider label="Mass" value={selected.mass} min={0.1} max={20} step={0.1} unit="kg" onChange={(v) => patch('mass', v)} />
              <Slider label="Friction" value={selected.friction} min={0} max={1} step={0.05} onChange={(v) => patch('friction', v)} />
              <Slider label="Restitution" value={selected.restitution} min={0} max={1} step={0.05} onChange={(v) => patch('restitution', v)} />
            </div>

            <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-800/40">
              <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Instruments
              </h4>
              <div className="space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                <p className="flex justify-between">
                  <span>Stopwatch</span>
                  <span className="font-mono">{engine ? fmt(engine.simTime) : '—'} s</span>
                </p>
                {sensorConfigsFor(selected.id).map((c) => (
                  <p key={c.id} className="flex justify-between">
                    <span>{c.label}</span>
                    <span className="font-mono">{live[c.id] ?? '—'}</span>
                  </p>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-400 dark:text-slate-500">
            Select an object in the scene to edit its physics and measure it.
          </p>
        )}
      </div>
    </div>
  );
}