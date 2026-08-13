'use client';

// ─── Lab Context — the single client-side glue between the engine and the UI ─
// One engine instance per browser tab. Pages load definitions into it; the
// builder page uses it too (spawn/remove/edit while paused).

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { LabEngine } from '@/lib/lab/engine';
import { getSeed } from '@/lib/lab/experiments';
import { OBJECT_REGISTRY } from '@/lib/lab/objectRegistry';
import type {
  ExperimentDefinition,
  LabObjectTypeId,
  LabUiParam,
  MeasurementReading,
} from '@/lib/lab/types';

export interface LabUiParamValue {
  key: string;
  value: number;
}

export interface LabContextValue {
  engine: LabEngine | null;
  ready: boolean;
  /** non-null when engine initialisation or a load failed. */
  initError: string | null;
  retryInit: () => Promise<void>;
  definition: ExperimentDefinition | null;
  /** Id of the currently loaded experiment (or 'builder'). */
  mode: 'experiment' | 'builder';
  selectedId: string | null;
  running: boolean;
  time: number;
  /** bump whenever the body set changes (spawn/remove/reload). */
  objectsVersion: number;
  params: LabUiParam[] | null;
  paramValues: Record<string, number>;
  readings: Record<string, MeasurementReading>;
  /** whether the run auto-paused because the tracked object landed */
  landed: string | null;
  loadExperiment: (id: string) => Promise<void>;
  loadDefinition: (def: ExperimentDefinition) => void;
  toggleRun: () => void;
  reset: () => void;
  setParam: (key: string, value: number) => void;
  select: (id: string | null) => void;
  spawnObject: (type: LabObjectTypeId, position?: { x: number; y: number; z: number }) => void;
  removeObject: (id: string) => void;
  setProp: (objectId: string, prop: string, value: unknown) => void;
  /** Re-read the definition from the engine (after direct engine mutations). */
  refreshDefinition: () => void;
  setBuilderTitle: (title: string) => void;
}

const LabContext = createContext<LabContextValue | null>(null);

// ── Singleton engine, initialised exactly once per page lifetime ─────────────
// React 18 StrictMode double-invokes effects in dev. If engine creation ran
// inside the effect, the second mount would create a SECOND engine and call
// RAPIER.init() again while the first was still awaiting the WASM fetch —
// re-initialising the wasm module, corrupting the first world's wrappers and
// making world.createRigidBody() throw
// "recursive use of an object detected which would lead to unsafe aliasing".
// A module-level single-flight promise makes every caller (mounts, retries)
// share ONE engine and ONE Rapier init.
let enginePromise: Promise<LabEngine> | null = null;

function getEngine(): Promise<LabEngine> {
  if (!enginePromise) {
    enginePromise = (async () => {
      const e = new LabEngine();
      await e.init();
      return e;
    })();
    // allow a genuine retry after a failed init (e.g. wasm fetch error)
    enginePromise.catch(() => {
      enginePromise = null;
    });
  }
  return enginePromise;
}

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function LabProvider({ children }: { children: React.ReactNode }) {
  const [engine, setEngine] = useState<LabEngine | null>(null);
  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [definition, setDefinition] = useState<ExperimentDefinition | null>(null);
  const [mode, setMode] = useState<'experiment' | 'builder'>('experiment');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [time, setTime] = useState(0);
  const [params, setParams] = useState<LabUiParam[] | null>(null);
  const [paramValues, setParamValues] = useState<Record<string, number>>({});
  const [readings, setReadings] = useState<Record<string, MeasurementReading>>({});
  const [landedId, setLandedId] = useState<string | null>(null);
  const [objectsVersion, setObjectsVersion] = useState(0);
  const loadToken = useRef(0);
  const engineRef = useRef<LabEngine | null>(null);
  if (engine !== engineRef.current) engineRef.current = engine;

  // create (or reuse) the singleton engine — idempotent across StrictMode
  // double-mounts, remounts and rapid route switches
  useEffect(() => {
    let cancelled = false;
    getEngine()
      .then((e) => {
        if (cancelled) return;
        e.startLoop();
        setEngine(e);
        setReady(e.ready);
      })
      .catch((err) => {
        if (!cancelled) setInitError(errMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const retryInit = useCallback(async () => {
    enginePromise = null;
    // stop the old engine's loop before replacing it
    engineRef.current?.stopLoop();
    setEngine(null);
    setReady(false);
    setInitError(null);
    try {
      const e = await getEngine();
      e.startLoop();
      setEngine(e);
      setReady(e.ready);
    } catch (err) {
      setInitError(errMessage(err));
    }
  }, []);

  // subscribe to engine events + a lightweight HUD refresh timer
  useEffect(() => {
    if (!engine) return;
    const offRun = engine.on((e) => {
      if (e.type === 'error') {
        setInitError(e.message);
      }
      if (e.type === 'run') {
        setRunning(e.running);
        setTime(e.time);
      }
      if (e.type === 'timeout') {
        setRunning(false);
      }
      if (e.type === 'landed') {
        setLandedId(e.id);
      }
      if (e.type === 'objects') {
        setObjectsVersion((v) => v + 1);
      }
    });
    const interval = window.setInterval(() => {
      setTime(engine.simTime);
      if (!definition) return;
      const map: Record<string, MeasurementReading> = {};
      for (const cfg of definition.measurements ?? []) {
        map[cfg.id] = engine.sensors.reading(cfg);
      }
      setReadings(map);
    }, 100);
    return () => {
      offRun();
      window.clearInterval(interval);
    };
  }, [engine, definition]);

  const loadExperiment = useCallback(
    async (id: string) => {
      if (!engine) return;
      const token = ++loadToken.current;
      const def = getSeed(id);
      if (!def) return;
      try {
        engine.load(def, def.runtime);
      } catch (err) {
        setInitError(errMessage(err));
        return;
      }
      setMode('experiment');
      setDefinition(engine.getDefinition());
      setInitError(null);
      setParams(def.uiParams ?? null);
      const vals: Record<string, number> = {};
      for (const p of def.uiParams ?? []) vals[p.key] = p.value;
      setParamValues(vals);
      setSelectedId(null);
      setLandedId(null);
      if (token === loadToken.current) setRunning(false);
    },
    [engine],
  );

  const loadDefinition = useCallback(
    (def: ExperimentDefinition) => {
      if (!engine) return;
      try {
        engine.load(def, def.runtime);
      } catch (err) {
        setInitError(errMessage(err));
        return;
      }
      setMode('builder');
      setDefinition(engine.getDefinition());
      setInitError(null);
      setParams(def.uiParams ?? null);
      const vals: Record<string, number> = {};
      for (const p of def.uiParams ?? []) vals[p.key] = p.value;
      setParamValues(vals);
      setSelectedId(null);
      setLandedId(null);
      setRunning(false);
    },
    [engine],
  );

  const toggleRun = useCallback(() => {
    if (!engine) return;
    if (engine.worldRunning) engine.pause();
    else engine.play();
    setLandedId(null);
  }, [engine]);

  const reset = useCallback(() => {
    if (!engine) return;
    engine.reset();
    setTime(0);
    setLandedId(null);
  }, [engine]);

  const setParam = useCallback(
    (key: string, value: number) => {
      if (!engine || !params) return;
      const param = params.find((p) => p.key === key);
      if (!param) return;
      engine.applyUiParam({ ...param, value });
      setParamValues((prev) => ({ ...prev, [key]: value }));
    },
    [engine, params],
  );

  const select = useCallback(
    (id: string | null) => {
      engine?.select(id);
      setSelectedId(id);
    },
    [engine],
  );

  const spawnObject = useCallback(
    (type: LabObjectTypeId, position?: { x: number; y: number; z: number }) => {
      if (!engine) return;
      const state = engine.spawnFromRegistry(type, position ? { position } : undefined);
      engine.spawnObject(state);
      setSelectedId(state.id);
      setDefinition(engine.getDefinition());
    },
    [engine],
  );

  const removeObject = useCallback(
    (id: string) => {
      if (!engine) return;
      engine.removeObject(id);
      setSelectedId((s) => (s === id ? null : s));
      setDefinition(engine.getDefinition());
    },
    [engine],
  );

  const setProp = useCallback(
    (objectId: string, prop: string, value: unknown) => {
      if (!engine) return;
      engine.setObjectProp(objectId, prop, value);
      setDefinition(engine.getDefinition());
    },
    [engine],
  );

  const setBuilderTitle = useCallback(
    (title: string) => {
      setDefinition((d) => (d ? { ...d, title } : d));
    },
    [],
  );

  const refreshDefinition = useCallback(() => {
    if (!engine) return;
    setDefinition(engine.getDefinition());
  }, [engine]);

  const value = useMemo<LabContextValue>(
    () => ({
      engine,
      ready,
      initError,
      retryInit,
      definition,
      mode,
      selectedId,
      running,
      time,
      objectsVersion,
      params,
      paramValues,
      readings,
      landed: landedId,
      loadExperiment,
      loadDefinition,
      toggleRun,
      reset,
      setParam,
      select,
      spawnObject,
      removeObject,
      setProp,
      setBuilderTitle,
      refreshDefinition,
    }),
    [
      engine,
      ready,
      initError,
      retryInit,
      definition,
      mode,
      selectedId,
      running,
      time,
      objectsVersion,
      params,
      paramValues,
      readings,
      landedId,
      loadExperiment,
      loadDefinition,
      toggleRun,
      reset,
      setParam,
      select,
      spawnObject,
      removeObject,
      setProp,
      setBuilderTitle,
      refreshDefinition,
    ],
  );

  return <LabContext.Provider value={value}>{children}</LabContext.Provider>;
}

export function useLab(): LabContextValue {
  const ctx = useContext(LabContext);
  if (!ctx) throw new Error('useLab must be used inside <LabProvider>');
  return ctx;
}

export { OBJECT_REGISTRY };