'use client';

/**
 * R1 Destruction Lab — state + domain operations.
 * Pure R1 hook: all UI lives in DestructionView. Sim behavior is a verbatim
 * port of the workbench logic (project lifecycle, history, playback loop,
 * impacts, cameras, takes, PNG/WebM export, budgets, shortcuts).
 */
import { useEffect, useRef, useState } from 'react';
import {
  createObject,
  createProject,
  LIMITS,
  validateProject,
} from '@/lib/labs/destruction/model.js';
import {
  initPhysics,
  Simulation,
} from '@/lib/labs/destruction/simulation.js';
import { Recorder } from '@/lib/labs/destruction/replay.js';
import { Viewport } from '@/lib/labs/destruction/engine/viewport.js';
import {
  exportStill,
  exportVideo,
} from '@/lib/labs/destruction/engine/video.js';

const clone = (value) => structuredClone(value);
const uid = (prefix) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
const fixed = (n, d = 2) => Number(n || 0).toFixed(d);
const bytes = (n) =>
  n > 1048576
    ? `${(n / 1048576).toFixed(1)} MiB`
    : `${(n / 1024).toFixed(0)} KiB`;

export const PRESET_NAMES = {
  storefront: 'Glasshouse',
  structure: 'Load path',
  range: 'Material range',
  blank: 'Blank laboratory',
};

export const PRESET_DESCRIPTIONS = [
  'A glass facade, a single impact',
  'Supported concrete and timber',
  'Four material test fixtures',
  'Start with an empty stage',
];

export const INITIAL_CAMERAS = [
  {
    id: 'camera-1',
    name: 'Establishing',
    time: 0,
    position: [9, 5.2, 10],
    target: [0, 1.8, 0],
    fov: 36,
  },
  {
    id: 'camera-2',
    name: 'Into the impact',
    time: 3,
    position: [3.8, 3.1, 7],
    target: [0, 1.65, 0],
    fov: 39,
  },
];

export const SPEEDS = [0.1, 0.25, 0.5, 1, 2];

export function importedCameras(recorder) {
  const ids = new Set(),
    times = new Set();
  return recorder.cameras.map((c, i) => {
    const pose = {
      ...c,
      id: c.id ?? `camera-${i}`,
      name: c.name ?? `Camera ${i + 1}`,
      time:
        c.time ??
        (i / Math.max(1, recorder.cameras.length - 1)) *
          Math.min(4, recorder.duration),
      fov: c.fov ?? 36,
    };
    if (
      typeof pose.id !== 'string' ||
      typeof pose.name !== 'string' ||
      pose.name.length > 160 ||
      ids.has(pose.id) ||
      times.has(pose.time)
    )
      throw new Error(
        'Camera names and IDs must be strings; IDs and keyframe times must be unique.',
      );
    if (
      pose.fov >= 179 ||
      [...pose.position, ...pose.target].some((n) => Math.abs(n) > 1e12)
    )
      throw new Error(
        'Saved camera coordinates must be within the recording range and field of view below 179 degrees.',
      );
    if (pose.view) {
      for (const key of ['position', 'target'])
        if (
          !Array.isArray(pose.view[key]) ||
          pose.view[key].length !== 3 ||
          pose.view[key].some((n) => !Number.isFinite(n) || Math.abs(n) > 1e12)
        )
          throw new Error(
            'Saved camera framing needs finite position and target triples within the recording range.',
          );
      if (
        !Number.isFinite(pose.view.fov) ||
        pose.view.fov < 1 ||
        pose.view.fov >= 179
      )
        throw new Error('Saved camera field of view must be 1-178 degrees.');
    }
    if (
      pose.playhead !== undefined &&
      (!Number.isFinite(pose.playhead) ||
        pose.playhead < recorder.frames[0].time ||
        pose.playhead > recorder.duration)
    )
      throw new Error('Saved playhead must be inside the recorded take.');
    ids.add(pose.id);
    times.add(pose.time);
    return pose;
  });
}

export function useDestruction() {
  const stageRef = useRef(null),
    fileRef = useRef(null),
    runtime = useRef({}),
    actions = useRef({}),
    history = useRef({ past: [], future: [] });
  const [project, setProject] = useState(() => createProject('storefront'));
  const [ready, setReady] = useState(false),
    [selection, setSelection] = useState(['pane-1']),
    [fragmentId, setFragmentId] = useState(null);
  const [mode, setMode] = useState('simulate'),
    [inspector, setInspector] = useState('impact'),
    [tool, setToolState] = useState('select');
  const [running, setRunning] = useState(false),
    [snapshot, setSnapshot] = useState(null),
    [playhead, setPlayhead] = useState(0),
    [duration, setDuration] = useState(0),
    [speed, setSpeed] = useState(1);
  const [cameras, setCameras] = useState(INITIAL_CAMERAS),
    [cameraMode, setCameraMode] = useState('orbit'),
    [tracking, setTracking] = useState('projectile');
  const [layers, setLayers] = useState({
    grid: true,
    bonds: false,
    wireframe: false,
    trajectory: true,
    dimensions: true,
    presentation: false,
  });
  const [snap, setSnap] = useState(true),
    [menu, setMenu] = useState(null),
    [modal, setModal] = useState(null),
    [toast, setToast] = useState(null),
    [confirm, setConfirm] = useState(null);
  const [progress, setProgress] = useState(null),
    [video, setVideo] = useState(null),
    [fps, setFps] = useState(0),
    [mobileTab, setMobileTab] = useState('scene');
  const [impactId, setImpactId] = useState('impact-1');
  const [recordingBudget, setRecordingBudget] = useState(127);
  const abortRef = useRef(null);
  const selected = project.objects.find((o) => o.id === selection[0]);
  const impact =
    project.impacts.find((i) => i.id === impactId) || project.impacts[0];
  const stats = snapshot?.stats;
  const selectedFragment = snapshot?.fragments.find((f) => f.id === fragmentId);
  const fragmentGeometry = runtime.current.sim?.fragments.find(
    (f) => f.id === fragmentId,
  );
  const totalFragments = project.objects.reduce((sum, o) => sum + o.density, 0);
  const recording = duration > 0;

  function notify(message, error = false) {
    setToast({ message, error, id: Date.now() });
  }
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), toast.error ? 8500 : 4800);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  function syncUI(state = runtime.current.viewport?.snapshot) {
    const r = runtime.current;
    setRunning(!!r.running);
    setPlayhead(r.playhead || 0);
    setDuration(r.recorder?.duration || 0);
    if (state) setSnapshot(state);
  }

  function handleRuntimeError(error) {
    const r = runtime.current;
    r.running = false;
    if (
      r.recorder &&
      (error.code === 'RECORDING_BYTE_LIMIT' ||
        error.message?.startsWith('Recording:') ||
        r.sim?.tick !== r.recorder.frames.at(-1).tick)
    ) {
      // The failed step may have advanced Rapier, but it was never committed to
      // history. Freeze the last valid recording; do not resume an incompatible tail.
      r.imported = true;
      r.playhead = r.recorder.duration;
      r.accumulator = 0;
      r.viewport.setState(r.recorder.sample(r.playhead));
      r.viewport.setEnabled(false);
      notify(
        `${error.code === 'RECORDING_BYTE_LIMIT' ? 'Recording storage limit reached.' : error.message} Preserved ${r.recorder.frames.length} states through ${fixed(r.playhead, 3)} s. Export this take or reset to begin another.`,
        true,
      );
    } else notify(error.message, true);
    syncUI();
  }

  function applyProject(
    next,
    label = 'Scene updated',
    kind = 'edit',
    imported = null,
  ) {
    const r = runtime.current;
    let sim;
    try {
      const valid = validateProject(next);
      sim = new Simulation(valid);
      const recorder =
        imported || new Recorder(sim, { maxBytes: r.recordingMaxBytes });
      r.viewport.setProject(valid, sim.fragments);
      if (kind === 'undo') {
        history.current.future.push(clone(r.project));
        history.current.past.pop();
      } else if (kind === 'redo') {
        history.current.past.push(clone(r.project));
        history.current.future.pop();
      } else if (r.project) {
        history.current.past.push(clone(r.project));
        history.current.past = history.current.past.slice(-40);
        history.current.future = [];
      }
      r.sim?.dispose();
      r.sim = sim;
      r.project = valid;
      r.recorder = recorder;
      r.imported = !!imported;
      r.running = false;
      r.accumulator = 0;
      r.playhead = imported
        ? (imported.cameras[0]?.playhead ?? recorder.duration)
        : 0;
      const state = recorder.sample(r.playhead);
      r.viewport.setState(state);
      r.viewport.setEnabled(!imported);
      const nextSelection =
        r.selection?.filter((id) => valid.objects.some((o) => o.id === id)) ||
        [];
      r.selection = nextSelection;
      setSelection(nextSelection);
      setFragmentId(null);
      r.viewport.setSelection(nextSelection);
      setProject(valid);
      syncUI(state);
      setConfirm(null);
      setMenu(null);
      if (imported?.cameras?.length) {
        setCameras(imported.cameras);
        const meta = imported.cameras[0];
        if (meta.view) {
          r.viewport.setCameraMode('orbit');
          r.viewport.camera.position.fromArray(meta.view.position);
          r.viewport.controls.target.fromArray(meta.view.target);
          r.viewport.camera.fov = meta.view.fov;
          r.viewport.camera.updateProjectionMatrix();
          r.viewport.camera.lookAt(r.viewport.controls.target);
        }
        if ([0.1, 0.25, 0.5, 1, 2].includes(meta.presentationSpeed))
          setSpeed(meta.presentationSpeed);
        if (['orbit', 'path', 'tracking'].includes(meta.mode)) {
          setCameraMode(meta.mode);
          r.viewport.setCameraMode(meta.mode);
        }
        if (typeof meta.trackingTarget === 'string')
          setTracking(meta.trackingTarget);
      }
      notify(label);
      return true;
    } catch (e) {
      if (sim && sim !== r.sim) sim.dispose();
      notify(e.message, true);
      return false;
    }
  }

  function requestProject(next, label, kind = 'edit', imported = null) {
    if (runtime.current.exporting) return;
    try {
      const valid = validateProject(next);
      if (runtime.current.recorder?.duration > 0) {
        runtime.current.running = false;
        setRunning(false);
        setConfirm({ next: valid, label, kind, imported });
      } else applyProject(valid, label, kind, imported);
    } catch (e) {
      notify(e.message, true);
    }
  }

  function edit(mutator, label) {
    if (!runtime.current.project)
      return notify('Wait for the local physics engine to initialize.');
    const next = clone(runtime.current.project);
    mutator(next);
    requestProject(next, label);
  }
  function updateObject(key, value) {
    edit(
      (p) =>
        p.objects
          .filter((o) => selection.includes(o.id))
          .forEach((o) => {
            o[key] = value;
          }),
      `${key === 'fixed' ? 'Support state' : 'Object'} updated. New authoring state.`,
    );
  }
  function updateImpact(key, value) {
    if (impact)
      edit((p) => {
        p.impacts.find((i) => i.id === impact.id)[key] = value;
      }, 'Impact updated.');
  }
  function setTool(value) {
    setToolState(value);
    runtime.current.viewport?.setTool(value);
  }
  function selectObject(id, shift = false, fid = null) {
    const previous = runtime.current.selection || [];
    const ids = id
      ? shift
        ? previous.includes(id)
          ? previous.filter((i) => i !== id)
          : [...previous, id]
        : [id]
      : [];
    runtime.current.selection = ids;
    setSelection(ids);
    setFragmentId(fid);
    runtime.current.viewport?.setSelection(ids, recording ? fid : null);
    if (id) setInspector('object');
  }
  function addObject(material) {
    const object = createObject(material, {
      id: uid('object'),
      name: `${material[0].toUpperCase()}${material.slice(1)} ${project.objects.filter((o) => o.material === material).length + 1}`,
      seed: 1024 + project.objects.length * 317,
      position: [
        project.objects.length ? 4.8 : 0,
        material === 'glass'
          ? 1.7
          : material === 'concrete'
            ? 1.2
            : material === 'steel'
              ? 2
              : 0.12,
        0,
      ],
    });
    const next = clone(project);
    next.objects.push(object);
    requestProject(
      next,
      `${object.name} created. Set exact dimensions in Object.`,
    );
    runtime.current.selection = [object.id];
    setSelection([object.id]);
    setInspector('object');
    setMode('build');
    setMobileTab('inspector');
  }
  function duplicate() {
    if (!selection.length) return notify('Select an object to duplicate.');
    edit((p) => {
      const added = p.objects
        .filter((o) => selection.includes(o.id))
        .map((o) => ({
          ...clone(o),
          id: uid('object'),
          name: `${o.name} copy`,
          position: [o.position[0] + 0.5, o.position[1], o.position[2] + 0.6],
        }));
      p.objects.push(...added);
    }, 'Selection duplicated.');
  }
  function removeObjects() {
    if (!selection.length) return;
    edit((p) => {
      p.objects = p.objects.filter((o) => !selection.includes(o.id));
      p.connections = p.connections.filter(
        (c) => !selection.includes(c.a) && !selection.includes(c.b),
      );
    }, 'Selection deleted; incident connections removed.');
  }
  function undo(redo = false) {
    const stack = redo ? history.current.future : history.current.past;
    if (stack.length)
      requestProject(
        stack.at(-1),
        redo
          ? 'Authoring transaction redone.'
          : 'Authoring transaction undone.',
        redo ? 'redo' : 'undo',
      );
  }
  function reset() {
    const r = runtime.current;
    try {
      const sim = new Simulation(r.project),
        recorder = new Recorder(sim, { maxBytes: r.recordingMaxBytes });
      r.sim.dispose();
      r.sim = sim;
      r.recorder = recorder;
      r.imported = false;
      r.playhead = 0;
      r.accumulator = 0;
      r.running = false;
      r.viewport.setProject(r.project, sim.fragments);
      r.viewport.setSelection(r.selection);
      r.viewport.setState(recorder.frames[0]);
      r.viewport.setEnabled(true);
      syncUI(recorder.frames[0]);
      notify('Take reset. The editable scene is unchanged.');
    } catch (e) {
      notify(e.message, true);
    }
  }
  function togglePlay() {
    const r = runtime.current;
    if (!r.sim || r.exporting) return;
    if (
      !r.running &&
      r.playhead >= r.recorder.duration &&
      (r.imported || r.sim.tick >= LIMITS.maxTicks)
    )
      r.playhead = 0;
    r.running = !r.running;
    r.accumulator = 0;
    r.viewport.setEnabled(false);
    syncUI();
  }
  function changeRecordingBudget(value) {
    const r = runtime.current;
    if (r.recorder?.duration > 0)
      return notify(
        'Reset the take before changing its recording budget.',
        true,
      );
    if (!Number.isFinite(value) || value < 0.125 || value > 127)
      return notify(
        'Recording budget must be between 0.125 and 127 MiB of complete frame data.',
        true,
      );
    try {
      const maxBytes = Math.floor(value * 1024 * 1024),
        recorder = new Recorder(r.sim, { maxBytes });
      r.recorder = recorder;
      r.recordingMaxBytes = maxBytes;
      setRecordingBudget(value);
      notify(
        'Local recording budget updated. This limit is not a material or physics parameter.',
      );
    } catch (e) {
      notify(e.message, true);
    }
  }
  function launch() {
    if (!impact)
      return notify('Add a projectile or impulse before launching.', true);
    if (recording) reset();
    const r = runtime.current;
    r.running = true;
    r.viewport.setEnabled(false);
    setRunning(true);
    setMode('simulate');
    notify(
      impact.type === 'projectile'
        ? `Take rolling. Projectile scheduled at ${fixed(impact.time)} s.`
        : `Take rolling. Local impulse scheduled at ${fixed(impact.time)} s.`,
    );
  }
  function seek(time) {
    const r = runtime.current;
    if (!r.recorder || r.exporting) return;
    r.running = false;
    r.playhead = Math.max(0, Math.min(r.recorder.duration, time));
    r.accumulator = 0;
    const state = r.recorder.sample(r.playhead);
    r.viewport.setState(state);
    r.viewport.setEnabled(r.recorder.duration === 0);
    syncUI(state);
  }
  function step() {
    const r = runtime.current;
    if (!r.sim || r.exporting) return;
    r.running = false;
    if (r.playhead < r.recorder.duration - 1e-9)
      return seek(
        Math.min(
          r.recorder.duration,
          (Math.floor(r.playhead / LIMITS.dt + 1e-8) + 1) * LIMITS.dt,
        ),
      );
    if (r.imported)
      return notify(
        'This take is read-only. Reset to simulate the editable project.',
      );
    try {
      const state = r.sim.step();
      r.recorder.capture(state);
      r.playhead = state.time;
      r.viewport.setState(state);
      r.viewport.setEnabled(false);
      syncUI(state);
    } catch (e) {
      handleRuntimeError(e);
    }
  }
  function liveControl(fn) {
    const r = runtime.current;
    if (r.imported || Math.abs(r.playhead - r.recorder.duration) > 1e-7)
      return notify(
        'Return to the end of the live take to apply a physical event, or reset for a new take.',
        true,
      );
    try {
      const result = fn(r.sim);
      if (result === false)
        return notify(
          'No active support or nearby collider at this location. Choose a live attachment or a point on a fragment.',
          true,
        );
      const state = r.sim.snapshot();
      r.recorder.capture(state);
      r.viewport.setState(state);
      syncUI(state);
    } catch (e) {
      handleRuntimeError(e);
    }
  }

  useEffect(() => {
    let stopped = false,
      raf;
    const r = runtime.current;
    (async () => {
      try {
        await initPhysics();
        if (stopped) return;
        r.viewport = new Viewport(stageRef.current, {
          onSelect: (...args) => actions.current.selectObject(...args),
          onTransform: (ids, changes) =>
            actions.current.edit((p) => {
              for (const change of changes) {
                const o = p.objects.find((o) => o.id === change.id);
                Object.assign(o, change);
              }
            }, 'Transform applied.'),
          onAim: (point) => actions.current.aimAt(point),
        });
        r.project = validateProject(project);
        r.sim = new Simulation(r.project);
        r.recorder = new Recorder(r.sim);
        r.selection = selection;
        r.speed = 1;
        r.playhead = 0;
        r.accumulator = 0;
        r.running = false;
        r.cameraMode = 'orbit';
        r.imported = false;
        r.viewport.setProject(r.project, r.sim.fragments);
        r.viewport.setSelection(selection);
        r.viewport.setSnap(true);
        r.viewport.setCameras(INITIAL_CAMERAS);
        r.viewport.setState(r.recorder.frames[0]);
        setSnapshot(r.recorder.frames[0]);
        setReady(true);
        let previous = performance.now(),
          lastUI = 0,
          lastFps = previous,
          frameCount = 0;
        const loop = (now) => {
          if (stopped) return;
          raf = requestAnimationFrame(loop);
          const wallDt = Math.min((now - previous) / 1000, 0.1);
          previous = now;
          if (r.exporting) return;
          try {
            if (r.running) {
              let state;
              if (r.playhead < r.recorder.duration - 1e-7) {
                r.playhead = Math.min(
                  r.recorder.duration,
                  r.playhead + wallDt * r.speed,
                );
                state = r.recorder.sample(r.playhead);
              } else if (!r.imported && r.sim.tick < LIMITS.maxTicks) {
                r.accumulator += wallDt * r.speed;
                let count = 0;
                while (
                  r.accumulator >= LIMITS.dt &&
                  count++ < 16 &&
                  r.sim.tick < LIMITS.maxTicks
                ) {
                  state = r.sim.step();
                  r.recorder.capture(state);
                  r.accumulator -= LIMITS.dt;
                }
                r.playhead = r.recorder.duration;
              } else r.running = false;
              if (state) r.viewport.setState(state);
            }
            r.viewport.render(wallDt);
            if (now - lastUI > 75) {
              actions.current.syncUI();
              lastUI = now;
            }
            frameCount++;
            if (now - lastFps > 1000) {
              setFps(Math.round((frameCount * 1000) / (now - lastFps)));
              lastFps = now;
              frameCount = 0;
            }
          } catch (e) {
            actions.current.handleRuntimeError(e);
          }
        };
        raf = requestAnimationFrame(loop);
      } catch (e) {
        notify(
          `The local 3D engine could not start: ${e.message}. WebGL2 is required.`,
          true,
        );
      }
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      r.sim?.dispose();
      r.viewport?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function aimAt(point) {
    if (!impact) return notify('Create an impact first.', true);
    edit((p) => {
      const shot = p.impacts.find((i) => i.id === impact.id);
      if (shot.type === 'impulse') shot.position = point;
      else {
        const delta = point.map((v, i) => v - shot.position[i]);
        const flight = Math.hypot(...delta) / Math.max(shot.speed, 0.001);
        delta[1] += 0.5 * p.settings.gravity * flight * flight;
        const length = Math.hypot(...delta);
        shot.direction = delta.map((v) => v / length);
      }
    }, 'Aim set on the actual geometry. Ballistic preview is approximate.');
    setTool('select');
  }
  actions.current = {
    selectObject,
    edit,
    aimAt,
    syncUI,
    notify,
    togglePlay,
    step,
    reset,
    undo,
    duplicate,
    removeObjects,
    launch,
    handleRuntimeError,
  };
  useEffect(() => {
    runtime.current.viewport?.setSelection(
      selection,
      recording ? fragmentId : null,
    );
  }, [selection, fragmentId, recording, ready]);
  useEffect(() => {
    runtime.current.speed = speed;
  }, [speed]);
  useEffect(() => {
    runtime.current.viewport?.setCameras(cameras);
  }, [cameras, ready]);
  useEffect(() => {
    runtime.current.cameraMode = cameraMode;
    runtime.current.viewport?.setCameraMode(cameraMode);
  }, [cameraMode, ready]);
  useEffect(() => {
    runtime.current.trackingTarget = tracking;
    runtime.current.viewport?.setTrackingTarget(tracking);
  }, [tracking, ready]);
  useEffect(() => {
    runtime.current.viewport?.setLayers(layers);
  }, [layers, ready]);
  useEffect(() => {
    runtime.current.viewport?.setSnap(snap);
  }, [snap, ready]);
  useEffect(() => {
    if (!modal && !confirm) return;
    const previous = document.activeElement;
    document.querySelector('[role="dialog"] button')?.focus();
    return () => previous?.focus?.();
  }, [modal, confirm]);
  useEffect(() => {
    const keydown = (e) => {
      const dialog = document.querySelector('[role="dialog"]');
      if (dialog) {
        if (e.key === 'Escape') {
          e.preventDefault();
          abortRef.current?.abort();
          setModal(null);
          setConfirm(null);
        }
        if (e.key === 'Tab') {
          const focusable = [
            ...dialog.querySelectorAll(
              'button:not(:disabled), input:not(:disabled), select:not(:disabled), video[controls], summary',
            ),
          ].filter((el) => el.getClientRects().length);
          const first = focusable[0],
            last = focusable.at(-1);
          if (
            e.shiftKey &&
            (document.activeElement === first ||
              !dialog.contains(document.activeElement))
          ) {
            e.preventDefault();
            last?.focus();
          } else if (
            !e.shiftKey &&
            (document.activeElement === last ||
              !dialog.contains(document.activeElement))
          ) {
            e.preventDefault();
            first?.focus();
          }
        }
        return;
      }
      if (
        e.target.closest('input, textarea, select') ||
        runtime.current.exporting
      )
        return;
      if (e.code === 'Space') {
        e.preventDefault();
        actions.current.togglePlay();
      }
      if (e.key === 'Enter' && !e.target.closest('button, a, summary')) {
        e.preventDefault();
        actions.current.launch();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        actions.current.undo(e.shiftKey);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        actions.current.duplicate();
      }
      if (e.key === 'Delete' || e.key === 'Backspace')
        actions.current.removeObjects();
      if (e.key === '.') actions.current.step();
      if (e.key.toLowerCase() === 'f') {
        setCameraMode('orbit');
        runtime.current.viewport?.frameSelection();
      }
      if (e.key.toLowerCase() === 'v') setTool('select');
      if (e.key.toLowerCase() === 'g') setTool('translate');
      if (e.key.toLowerCase() === 'r') setTool('rotate');
      if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey)
        setTool('scale');
      if (e.key === 'Escape') {
        setLayers((l) => ({ ...l, presentation: false }));
        setModal(null);
        setMenu(null);
      }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, []);

  function download(blob, name) {
    const url = URL.createObjectURL(blob),
      anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  function saveProject() {
    if (!runtime.current.project)
      return notify('Wait for the local engine to initialize.');
    download(
      new Blob([JSON.stringify(runtime.current.project, null, 2)], {
        type: 'application/json',
      }),
      `${project.name.replace(/[^\w-]/g, '-')}.r1-destruction.json`,
    );
    notify(
      'Editable project exported, including materials, seeds, supports, and impacts.',
    );
    setMenu(null);
  }
  function saveTake() {
    try {
      const r = runtime.current,
        poses = (cameras.length ? cameras : INITIAL_CAMERAS).map((c) => ({
          ...c,
          presentationSpeed: speed,
          mode: cameraMode,
          trackingTarget: tracking,
          playhead: r.playhead,
          view: r.viewport.captureCamera(r.playhead),
        }));
      const data = r.recorder.serialize(r.project, poses),
        blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      download(blob, 'r1-destruction-take.take.json');
      notify(
        `Take exported: ${r.recorder.frames.length} fixed states, ${bytes(blob.size)}. Original project included separately.`,
      );
    } catch (e) {
      notify(e.message, true);
    }
  }
  async function importFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 256 * 1024 * 1024)
      return notify(
        'Import exceeds 256 MiB. Use a shorter take or fewer fragments.',
        true,
      );
    try {
      const data = JSON.parse(await file.text());
      if (data.format === 'fracture-take') {
        const rec = Recorder.fromJSON(data);
        rec.cameras = importedCameras(rec);
        setModal(null);
        requestProject(
          rec.project,
          'Recorded take opened. Scrub freely; reset to author or simulate a new take.',
          'import',
          rec,
        );
      } else {
        const valid = validateProject(data);
        setModal(null);
        requestProject(valid, 'Editable project opened.', 'import');
      }
    } catch (error) {
      notify(
        `Import rejected. ${error.message} Your previous document is unchanged.`,
        true,
      );
    }
  }
  async function still() {
    try {
      const r = runtime.current;
      r.running = false;
      r.exporting = true;
      setRunning(false);
      const blob = await exportStill(r.viewport);
      download(blob, `r1-destruction-${fixed(r.playhead, 3)}s.png`);
      notify('Clean PNG still exported at the current viewport resolution.');
    } catch (e) {
      notify(e.message, true);
    } finally {
      runtime.current.exporting = false;
    }
  }
  async function renderVideo() {
    const r = runtime.current;
    r.running = false;
    r.exporting = true;
    setRunning(false);
    setProgress(0);
    abortRef.current = new AbortController();
    try {
      const blob = await exportVideo({
        viewport: r.viewport,
        recorder: r.recorder,
        speed,
        cameraMode,
        onProgress: (p) => setProgress(p),
        signal: abortRef.current.signal,
      });
      if (video?.url) URL.revokeObjectURL(video.url);
      setVideo({
        url: URL.createObjectURL(blob),
        blob,
        metadata: blob.metadata,
      });
      notify('Timestamped VP9 video rendered from the recorded take.');
    } catch (e) {
      if (e.name !== 'AbortError') notify(e.message, true);
    } finally {
      r.exporting = false;
      setProgress(null);
    }
  }
  function abortExport() {
    abortRef.current?.abort();
  }
  function addCamera() {
    if (cameras.length >= 64)
      return notify('Camera limit: 64 poses. Remove a keyframe first.', true);
    const pose = runtime.current.viewport.captureCamera(playhead);
    pose.id = uid('camera');
    pose.name = `Camera ${cameras.length + 1}`;
    setCameras((cs) =>
      [...cs.filter((c) => Math.abs(c.time - pose.time) > 1e-8), pose].sort(
        (a, b) => a.time - b.time,
      ),
    );
    notify(
      `Camera pose saved at ${fixed(playhead)} physical seconds, replacing a pose at the same time. Physics unchanged.`,
    );
  }
  function changeCamera(id, key, value) {
    if (
      key === 'time' &&
      cameras.some((c) => c.id !== id && Math.abs(c.time - value) < 1e-8)
    )
      return notify(
        'A camera keyframe already exists at that time. Choose a distinct time.',
        true,
      );
    if (
      typeof value === 'number' &&
      (!Number.isFinite(value) ||
        (key === 'time' && (value < 0 || value > 12)) ||
        (key === 'fov' && (value < 10 || value > 100)))
    )
      return notify(
        'Camera time must be 0-12 s; lens field of view 10-100 degrees.',
        true,
      );
    if (
      Array.isArray(value) &&
      value.some((n) => !Number.isFinite(n) || Math.abs(n) > 500)
    )
      return notify(
        'Camera coordinates must be finite and within 500 m.',
        true,
      );
    setCameras((cs) =>
      cs
        .map((c) => (c.id === id ? { ...c, [key]: value } : c))
        .sort((a, b) => a.time - b.time),
    );
  }
  function addImpact() {
    const next = clone(project),
      shot = {
        id: uid('impact'),
        type: 'projectile',
        position: [0, 1.8, 5],
        direction: [0, 0, -1],
        radius: 0.16,
        mass: 8,
        speed: 28,
        time: 0.4,
        magnitude: 200,
      };
    next.impacts.push(shot);
    setImpactId(shot.id);
    requestProject(next, 'Scheduled impact added.');
  }
  function removeImpact(id) {
    edit((p) => {
      p.impacts = p.impacts.filter((i) => i.id !== id);
    }, 'Scheduled impact removed.');
  }
  function connectSelection() {
    if (selection.length !== 2)
      return notify(
        'Shift-select exactly two objects to create an explicit structural connection.',
        true,
      );
    edit(
      (p) =>
        p.connections.push({
          id: uid('joint'),
          a: selection[0],
          b: selection[1],
        }),
      'Explicit connection created between the nearest fragments.',
    );
  }

  const timelineEnd = Math.max(4, Math.ceil(duration));
  const eventTicks =
    runtime.current.recorder?.frames
      .filter((f) => f.events?.some((e) => e.type === 'break'))
      .map((f) => f.time) || [];
  const firstBreak = eventTicks[0];
  const status = running
    ? playhead < duration - 0.01
      ? 'PLAYING TAKE'
      : 'RECORDING'
    : recording
      ? 'TAKE PAUSED'
      : 'READY TO SIMULATE';

  return {
    // refs
    stageRef,
    fileRef,
    runtime,
    history,
    // state
    project,
    ready,
    selection,
    fragmentId,
    mode,
    inspector,
    tool,
    running,
    snapshot,
    playhead,
    duration,
    speed,
    cameras,
    cameraMode,
    tracking,
    layers,
    snap,
    menu,
    modal,
    toast,
    confirm,
    progress,
    video,
    fps,
    mobileTab,
    impactId,
    recordingBudget,
    // derived
    selected,
    impact,
    stats,
    selectedFragment,
    fragmentGeometry,
    totalFragments,
    recording,
    timelineEnd,
    eventTicks,
    firstBreak,
    status,
    // setters
    setSelection,
    setMode,
    setInspector,
    setSpeed,
    setCameras,
    setCameraMode,
    setTracking,
    setLayers,
    setSnap,
    setMenu,
    setModal,
    setToast,
    setConfirm,
    setMobileTab,
    setImpactId,
    // actions
    notify,
    applyProject,
    requestProject,
    edit,
    updateObject,
    updateImpact,
    setTool,
    selectObject,
    addObject,
    duplicate,
    removeObjects,
    undo,
    reset,
    togglePlay,
    changeRecordingBudget,
    launch,
    seek,
    step,
    liveControl,
    download,
    saveProject,
    saveTake,
    importFile,
    still,
    renderVideo,
    abortExport,
    addCamera,
    changeCamera,
    addImpact,
    removeImpact,
    connectSelection,
    // constants
    LIMITS,
    fixed,
    bytes,
  };
}
