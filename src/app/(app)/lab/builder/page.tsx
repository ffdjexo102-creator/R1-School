'use client';

// ─── Lab Builder — place objects, edit properties, preview & test the run ─────

import { useEffect, useMemo, useState } from 'react';
import { Trash2, Plus, Play, Pause, RotateCcw, Save, Copy, Check } from 'lucide-react';
import { LabProvider, useLab, OBJECT_REGISTRY } from '@/context/LabContext';
import { LabHost } from '@/components/lab/LabHost';
import { AiWorldBuilder } from '@/components/lab/AiWorldBuilder';
import { getObjectTypeDef, type EditablePropKey } from '@/lib/lab/objectRegistry';
import type { ExperimentDefinition, LabObjectTypeId } from '@/lib/lab/types';

const DRAFT_KEY = 'r1lab.builder.draft';
const DEFAULT_OBJECT_POSITION = { x: 0, y: 1.5, z: 0 };

function emptyDefinition(title = 'Untitled experiment'): ExperimentDefinition {
  return {
    schemaVersion: 1,
    id: 'builder_draft',
    title,
    subject: 'Physics',
    description: '',
    difficulty: 1,
    objectives: [],
    hypothesis: '',
    world: { gravity: 9.81, groundY: 0, bounds: 6 },
    objects: [],
    forces: [],
    measurements: [],
    timeLimit: 0,
    uiParams: [],
  };
}

function NumberField({
  label,
  value,
  step = 0.1,
  onChange,
}: {
  label: string;
  value: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      <span className="text-slate-500 dark:text-slate-400">{label}</span>
      <input
        type="number"
        step={step}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1 text-right text-sm dark:border-slate-700 dark:bg-slate-800"
      />
    </label>
  );
}

function Vec3Fields({
  label,
  value,
  onChange,
}: {
  label: string;
  value: { x: number; y: number; z: number };
  onChange: (v: { x: number; y: number; z: number }) => void;
}) {
  return (
    <div>
      <p className="mb-1 text-sm text-slate-500 dark:text-slate-400">{label}</p>
      <div className="grid grid-cols-3 gap-2">
        {(['x', 'y', 'z'] as const).map((axis) => (
          <label key={axis} className="flex items-center gap-1 text-xs text-slate-400">
            {axis.toUpperCase()}
            <input
              type="number"
              step={0.1}
              value={Number.isFinite(value[axis]) ? value[axis] : 0}
              onChange={(e) => onChange({ ...value, [axis]: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-right text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </label>
        ))}
      </div>
    </div>
  );
}

type SpringKey = 'stiffness' | 'restLength' | 'damping';
const springEditable: { key: SpringKey; type: EditablePropKey }[] = [
  { key: 'stiffness', type: 'stiffness' },
  { key: 'restLength', type: 'restLength' },
  { key: 'damping', type: 'damping' },
];

function ObjectsList() {
  const { definition, removeObject, select, selectedId } = useLab();
  return (
    <div className="space-y-1">
      {(definition?.objects ?? []).map((o) => {
        const def = getObjectTypeDef(o.type);
        return (
          <div
            key={o.id}
            className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-sm transition ${
              selectedId === o.id
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40'
                : 'border-slate-200 dark:border-slate-800'
            }`}
            onClick={() => select(o.id)}
          >
            <span className="flex items-center gap-2">
              <span
                className="h-3 w-3 rounded-full"
                style={{ backgroundColor: o.color, border: '1px solid rgba(0,0,0,.2)' }}
              />
              <span className="font-medium text-slate-700 dark:text-slate-200">{o.name}</span>
              <span className="text-xs text-slate-400">{def.label}</span>
            </span>
            {!o.locked && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  removeObject(o.id);
                }}
                className="rounded-md p-1 text-slate-400 transition hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/50"
                title="Remove"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
            {o.locked && <span className="text-[10px] uppercase text-slate-400">locked</span>}
          </div>
        );
      })}
    </div>
  );
}

function PropertiesPanel() {
  const { definition, selectedId, setProp, engine, refreshDefinition, select } = useLab();
  const selected = definition?.objects.find((o) => o.id === selectedId);
  const def = selected ? getObjectTypeDef(selected.type) : null;

  if (!selected || !def) {
    return (
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Select an object to edit its properties.
      </p>
    );
  }

  const editable = new Set<EditablePropKey>(def.editable);
  const st = selected;
  const setNum = (key: EditablePropKey) => (v: number) => setProp(st.id, key, v);
  // spring couplings are stored in runtime.springTargets
  const springTargets = ((definition?.runtime?.springTargets ?? {}) as Record<string, string>) || {};
  const springTarget = springTargets[st.id];
  const attach = (targetId: string) => {
    if (!engine || !targetId) return;
    engine.attachSpring(engine.getBodyState(st.id)!, targetId);
    refreshDefinition();
  };

  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{st.name}</p>
      {editable.has('mass') && <NumberField label="Mass (kg)" value={st.mass} step={0.25} onChange={setNum('mass')} />}
      {editable.has('position') && (
        <Vec3Fields label="Position" value={st.position} onChange={(v) => setProp(st.id, 'position', v)} />
      )}
      {editable.has('rotation') && (
        <Vec3Fields label="Rotation (°)" value={{ x: (st.rotation.x * 180) / Math.PI, y: (st.rotation.y * 180) / Math.PI, z: (st.rotation.z * 180) / Math.PI }} onChange={(v) => setProp(st.id, 'rotation', { x: (v.x * Math.PI) / 180, y: (v.y * Math.PI) / 180, z: (v.z * Math.PI) / 180 })} />
      )}
      {editable.has('velocity') && (
        <Vec3Fields label="Velocity (m/s)" value={st.velocity} onChange={(v) => setProp(st.id, 'velocity', v)} />
      )}
      {editable.has('friction') && <NumberField label="Friction" value={st.friction} step={0.05} onChange={setNum('friction')} />}
      {editable.has('restitution') && <NumberField label="Restitution" value={st.restitution} step={0.05} onChange={setNum('restitution')} />}
      {editable.has('gravityScale') && <NumberField label="Gravity scale" value={st.gravityScale} step={0.1} onChange={setNum('gravityScale')} />}
      {editable.has('radius') && <NumberField label="Radius (m)" value={st.radius} step={0.05} onChange={setNum('radius')} />}
      {editable.has('height') && <NumberField label="Height (m)" value={st.height} step={0.05} onChange={setNum('height')} />}
      {editable.has('size') && (
        <Vec3Fields label="Size (m)" value={st.size} onChange={(v) => setProp(st.id, 'size', v)} />
      )}
      {editable.has('color') && (
        <label className="flex items-center justify-between gap-2 text-sm">
          <span className="text-slate-500 dark:text-slate-400">Color</span>
          <input
            type="color"
            value={st.color}
            onChange={(e) => setProp(st.id, 'color', e.target.value)}
            className="h-7 w-12 rounded border border-slate-200 dark:border-slate-700"
          />
        </label>
      )}
      {st.type === 'spring' &&
        springEditable
          .filter((item) => editable.has(item.type))
          .map((item) => (
            <NumberField
              key={item.key}
              label={item.key === 'restLength' ? 'Rest length (m)' : item.key === 'stiffness' ? 'Stiffness (N/m)' : 'Damping (N·s/m)'}
              value={st.spring?.[item.key] ?? 1}
              step={item.key === 'stiffness' ? 5 : 0.1}
              onChange={setNum(item.type)}
            />
          ))}
      {st.type === 'pendulum' && (
        <NumberField label="Rod length (m)" value={st.height} step={0.1} onChange={setNum('height')} />
      )}
      {st.type === 'spring' && (
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-slate-500 dark:text-slate-400">Attached to</span>
          <select
            value={springTarget ?? ''}
            onChange={(e) => attach(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="">— none —</option>
            {(definition?.objects ?? [])
              .filter((o) => o.id !== st.id && !o.fixed)
              .map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
          </select>
        </label>
      )}
    </div>
  );
}

function BuilderBody() {
  const {
    engine,
    ready,
    initError,
    retryInit,
    definition,
    running,
    selectedId,
    spawnObject,
    toggleRun,
    reset,
    select,
    setBuilderTitle,
    time,
    refreshDefinition,
    loadDefinition,
  } = useLab();

  const [paletteOpen, setPaletteOpen] = useState(true);

  // Load the saved draft (or an empty lab) as soon as the engine is ready.
  // loadDefinition() also publishes `definition` into the context — without it
  // the page would stay on "Initialising the laboratory…" forever.
  useEffect(() => {
    if (!ready) return;
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw) {
      try {
        const draft = JSON.parse(raw) as ExperimentDefinition;
        loadDefinition(draft);
        return;
      } catch {
        /* fall through to empty draft */
      }
    }
    loadDefinition(emptyDefinition());
  }, [ready, loadDefinition]);

  const saveDraft = () => {
    if (!engine) return;
    const def = engine.getDefinition();
    if (def) localStorage.setItem(DRAFT_KEY, JSON.stringify(def));
  };

  const [copied, setCopied] = useState(false);
  const copyJson = async () => {
    const def = engine?.getDefinition();
    if (!def) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(def, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  const spawn = (type: LabObjectTypeId) => {
    spawnObject(type, DEFAULT_OBJECT_POSITION);
    setPaletteOpen(false);
  };

  const spawnable = useMemo(() => OBJECT_REGISTRY.filter((d) => d.spawnable), []);

  // explicit error state instead of a forever-loading screen
  if (initError || (engine && engine.phase === 'error')) {
    const message = initError ?? engine?.lastErrorMessage ?? 'Unknown error';
    return (
      <div className="flex h-[calc(100dvh-5.5rem)] flex-col items-center justify-center gap-4 rounded-2xl border border-red-200 bg-red-50/60 p-10 text-center dark:border-red-900 dark:bg-red-950/20">
        <h2 className="text-lg font-semibold text-red-700 dark:text-red-400">
          Laboratory initialization failed
        </h2>
        <p className="max-w-md text-sm text-slate-600 dark:text-slate-300">
          Something went wrong while the physics laboratory was being prepared.
          {process.env.NODE_ENV === 'development' && (
            <span className="mt-2 block break-words font-mono text-xs text-red-600 dark:text-red-400">
              {message}
            </span>
          )}
        </p>
        <div className="flex gap-2">
          <button
            onClick={() => void retryInit()}
            className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-500"
          >
            Retry
          </button>
          <button
            onClick={() => {
              localStorage.removeItem(DRAFT_KEY);
              loadDefinition(emptyDefinition());
            }}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Reset Lab
          </button>
        </div>
      </div>
    );
  }

  if (!engine || !definition) {
    return <div className="p-10 text-sm text-slate-500">Initialising the laboratory…</div>;
  }

  return (
    <div className="flex h-[calc(100dvh-5.5rem)] flex-col gap-3 lg:flex-row">
      <div className="relative min-h-[40dvh] flex-1 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
        <LabHost groundY={definition.world.groundY} className="h-full" />
        {/* palette */}
        {paletteOpen && (
          <div className="absolute left-4 top-4 z-10 grid max-w-md grid-cols-3 gap-2 rounded-2xl border border-slate-200 bg-white/85 p-3 shadow-card backdrop-blur dark:border-slate-800 dark:bg-slate-900/85 sm:grid-cols-4 lg:grid-cols-3">
            {spawnable.map((d) => (
              <button
                key={d.id}
                onClick={() => spawn(d.id)}
                title={d.description}
                className="flex flex-col items-center gap-1 rounded-xl border border-slate-200 px-2 py-2 text-xs font-medium text-slate-700 transition hover:border-blue-500 hover:bg-blue-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-blue-950/40"
              >
                <span
                  className="h-4 w-4 rounded-full"
                  style={{ backgroundColor: d.defaultColor }}
                />
                {d.label}
              </button>
            ))}
            <button
              onClick={() => setPaletteOpen(false)}
              className="col-span-full rounded-lg bg-slate-100 py-1 text-xs text-slate-500 transition hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700"
            >
              Close palette
            </button>
          </div>
        )}
        {!paletteOpen && (
          <button
            onClick={() => setPaletteOpen(true)}
            className="absolute left-4 top-4 z-10 flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-xs font-medium text-slate-700 shadow-card backdrop-blur transition hover:bg-white dark:border-slate-800 dark:bg-slate-900/85 dark:text-slate-200"
          >
            <Plus className="h-3.5 w-3.5" />
            Add object
          </button>
        )}
        {/* builder run controls */}
        {selectedId && (
          <div className="absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-xl border border-slate-200 bg-white/85 px-3 py-1.5 text-xs text-slate-500 shadow-card backdrop-blur dark:border-slate-800 dark:bg-slate-900/85">
            Selected: {selectedId}
          </div>
        )}
        <div className="absolute bottom-4 right-4 z-10 flex items-center gap-1.5">
          <button
            onClick={toggleRun}
            className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-blue-500"
          >
            {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {running ? 'Pause' : 'Test run'}
          </button>
          <button
            onClick={reset}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-xs font-medium text-slate-700 shadow-card backdrop-blur transition hover:bg-white dark:border-slate-800 dark:bg-slate-900/85 dark:text-slate-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <span className="ml-1 font-mono text-xs text-slate-400">{time.toFixed(1)} s</span>
        </div>
      </div>

      {/* builder sidebar */}
      <div className="flex w-full shrink-0 flex-col gap-3 overflow-y-auto rounded-2xl border border-slate-200 p-4 dark:border-slate-800 lg:w-80">
        <input
          value={definition.title}
          onChange={(e) => setBuilderTitle(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold dark:border-slate-700 dark:bg-slate-800"
          placeholder="Experiment title"
        />
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Objects ({definition.objects.length})
          </h3>
          <ObjectsList />
        </div>
        <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Properties
          </h3>
          <PropertiesPanel />
        </div>
        <button
          onClick={saveDraft}
          className="mt-auto flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-3 py-2 text-sm font-medium text-white transition hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
        >
          <Save className="h-4 w-4" />
          Save draft (browser)
        </button>
        <button
          onClick={copyJson}
          className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          {copied ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
          {copied ? 'Copied!' : 'Copy definition (JSON)'}
        </button>
        <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
          <AiWorldBuilder />
        </div>
      </div>
    </div>
  );
}

export default function BuilderPage() {
  return (
    <LabProvider>
      <BuilderBody />
    </LabProvider>
  );
}