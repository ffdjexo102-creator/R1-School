'use client';

/**
 * R1 Destruction Lab — native R1 University laboratory page.
 * State and domain operations come from useDestruction (Rapier + three.js
 * wiring, takes, cameras, export semantics preserved); every pixel of
 * chrome is R1.
 */
import { useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Box,
  Camera,
  ChevronDown,
  Circle,
  Clapperboard,
  Copy,
  Crosshair,
  Download,
  Expand,
  Eye,
  Film,
  Focus,
  FolderOpen,
  Grid2X2,
  Hexagon,
  Image,
  Layers,
  Link2,
  LockKeyhole,
  Magnet,
  Maximize,
  MousePointer2,
  Move3D,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Settings2,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sparkles,
  StepForward,
  Target,
  Trash2,
  Undo2,
  UnlockKeyhole,
  Upload,
  Video,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import {
  PRESET_DESCRIPTIONS,
  PRESET_NAMES,
  SPEEDS,
  useDestruction,
} from './useDestruction';
import {
  R1Index,
  R1Meter,
  R1Note,
  R1Section,
} from '@/components/r1/R1';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select } from '@/components/ui/select';
import { LabDialog, LabEmpty, LabNotice } from '../shared/feedback';
import { MATERIALS, createProject } from '@/lib/labs/destruction/model.js';
import '../shared/workspace.css';
import '../shared/mobile-workspace.css';
import './destruction-lab.css';

function NumberField({
  value,
  onChange,
  label,
  unit,
  step = 'any',
}) {
  const [draft, setDraft] = useState(String(value ?? 0));
  const cancelled = useRef(false);
  useEffect(() => setDraft(String(value ?? 0)), [value]);
  function commit() {
    if (cancelled.current) {
      cancelled.current = false;
      return;
    }
    if (draft === String(value)) return;
    const n = draft.trim() === '' ? NaN : Number(draft);
    onChange(n);
    setDraft(String(value ?? 0));
  }
  return (
    <label className="rlab-field">
      <span>
        {label}
        <span className="rlab-unit">{unit}</span>
      </span>
      <span className="rlab-number-shell">
        <input
          aria-label={label}
          type="number"
          step={step}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.blur();
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              cancelled.current = true;
              setDraft(String(value));
              e.currentTarget.blur();
            }
          }}
        />
      </span>
    </label>
  );
}

function VectorFields({
  value,
  onChange,
  label,
  unit = 'm',
  labels = ['X', 'Y', 'Z'],
}) {
  return (
    <div className="rlab-field">
      <span>
        {label}
        <span className="rlab-unit">{unit}</span>
      </span>
      <div className="rlab-vector-row">
        {value.map((v, i) => (
          <NumberField
            key={i}
            label={`${label} ${labels[i]}`}
            unit={labels[i]}
            value={Math.round(v * 100000) / 100000}
            onChange={(n) => {
              const next = [...value];
              next[i] = n;
              onChange(next);
            }}
          />
        ))}
      </div>
    </div>
  );
}

function MaterialCube({ material, size = 36 }) {
  const colors = {
    glass: ['#90bfb2', '#4c7b73', '#6b9a91'],
    concrete: ['#999c91', '#545b53', '#767e73'],
    timber: ['#c49762', '#715231', '#987447'],
    steel: ['#929d9a', '#414c48', '#68736e'],
  }[material];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      aria-hidden="true"
    >
      <path d="M20 3 36 12 20 21 4 12Z" fill={colors[0]} />
      <path d="M4 12 20 21 20 38 4 29Z" fill={colors[1]} />
      <path d="M20 21 36 12 36 29 20 38Z" fill={colors[2]} />
      <path
        d="M4 12 20 21 36 12M20 21v17"
        fill="none"
        stroke="#d8e3d3"
        strokeOpacity=".26"
      />
      {material === 'timber' && (
        <path
          d="m8 17 9 5m-9 0 9 5m7-5 9-5m-9 10 9-5m-9 10 9-5"
          stroke="#d5b286"
          opacity=".3"
        />
      )}
      {material === 'glass' && (
        <path d="m24 24 8-10m-8 15 8-10" stroke="#d7eee2" strokeOpacity=".35" />
      )}
    </svg>
  );
}

export default function DestructionView() {
  const lab = useDestruction();
  const {
    stageRef,
    fileRef,
    runtime,
    history,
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
    LIMITS,
    fixed,
    bytes,
  } = lab;

  // The engine measures its container (ResizeObserver) and needs a definite
  // box. After the fixed workspace settles, one explicit resize aligns the
  // renderer with the stage — a no-op once the observer has caught up.
  const resizedRef = useRef(false);
  useEffect(() => {
    if (ready && !resizedRef.current) {
      resizedRef.current = true;
      const raf = requestAnimationFrame(() => runtime.current.viewport?.resize());
      return () => cancelAnimationFrame(raf);
    }
  }, [ready, runtime]);

  const view = runtime.current.viewport;
  const pixelsPerMeter = view
    ? view.container.clientHeight /
      (2 *
        view.camera.position.distanceTo(view.controls.target) *
        Math.tan((view.camera.fov * Math.PI) / 360))
    : 40;
  const rulerMeters =
    10 ** Math.floor(Math.log10(70 / Math.max(0.00001, pixelsPerMeter)));

  function switchMode(value) {
    setMode(value);
    setInspector(
      value === 'build' ? 'object' : value === 'cinematic' ? 'camera' : 'impact',
    );
    if (value === 'cinematic') {
      setCameraMode('path');
      if (recording) seek(0);
    }
  }

  const build = (
    <div className="rlab-build">
      <R1Section label="Materials" hint="4 types">
        <div className="rlab-materials" role="group" aria-label="Create object by material">
          {['glass', 'concrete', 'timber', 'steel'].map((m) => (
            <button
              key={m}
              className="rlab-material"
              onClick={() => addObject(m)}
              disabled={!ready}
              title={`Create ${m} object`}
              aria-label={`Create ${m} object`}
            >
              <MaterialCube material={m} size={40} />
              <span>{m[0].toUpperCase() + m.slice(1)}</span>
            </button>
          ))}
        </div>
        <R1Note>Click to add. Make it your own — set exact dimensions under Object.</R1Note>
      </R1Section>
      <R1Section
        label="Hierarchy"
        hint={`${project.objects.length} solids`}
        action={
          <div className="rlab-history">
            <Button size="icon" variant="ghost" title="Duplicate selection (Ctrl+D)" aria-label="Duplicate selection" onClick={duplicate} disabled={!selection.length}>
              <Copy size={15} />
            </Button>
            <Button size="icon" variant="ghost" title="Delete selection" aria-label="Delete selection" onClick={removeObjects} disabled={!selection.length}>
              <Trash2 size={15} />
            </Button>
          </div>
        }
      >
        <div className="rlab-hierarchy">
          {project.objects.map((o, i) => (
            <button
              key={o.id}
              className={selection.includes(o.id) ? 'rlab-object-row rlab-object-row-selected' : 'rlab-object-row'}
              aria-pressed={selection.includes(o.id)}
              onClick={(e) => {
                selectObject(o.id, e.shiftKey);
                setInspector('object');
              }}
            >
              <Box size={13} aria-hidden />
              <span className="rlab-object-name">{o.name}</span>
              {o.fixed ? (
                <LockKeyhole size={11} aria-label="Fixed support" />
              ) : (
                <span className="rlab-object-index">{String(i + 1).padStart(2, '0')}</span>
              )}
            </button>
          ))}
          {!project.objects.length && (
            <LabEmpty title="A blank canvas for a beautiful collapse." hint="Add a material above to begin." />
          )}
          <p className="rlab-caption">
            Scheduled impacts
            <Button size="icon" variant="ghost" title="Add scheduled impact" aria-label="Add scheduled impact" onClick={addImpact}>
              <Plus size={14} />
            </Button>
          </p>
          {project.impacts.map((s, i) => (
            <button
              key={s.id}
              className={impact?.id === s.id && inspector === 'impact' ? 'rlab-object-row rlab-object-row-selected' : 'rlab-object-row'}
              onClick={() => {
                setImpactId(s.id);
                setInspector('impact');
              }}
            >
              <Circle size={11} aria-hidden />
              <span className="rlab-object-name">
                {s.type === 'projectile' ? 'Projectile' : 'Local impulse'} {String(i + 1).padStart(2, '0')}
              </span>
              <span className="rlab-object-index">{fixed(s.time, 1)}s</span>
            </button>
          ))}
        </div>
      </R1Section>
      <R1Section label="Assembly" hint={`${selection.length}/2`}>
        <Button size="sm" variant="secondary" className="rlab-connect" onClick={connectSelection}>
          <Link2 size={14} /> Connect selection
        </Button>
        <div className="rlab-budget">
          <div className="rlab-budget-row">
            <span>Fragment budget</span>
            <b>{totalFragments} / {LIMITS.maxFragments}</b>
          </div>
          <div className="rlab-budget-bar" role="progressbar" aria-valuenow={totalFragments} aria-valuemin={0} aria-valuemax={LIMITS.maxFragments} aria-label="Fragment budget">
            <span style={{ width: `${(totalFragments / LIMITS.maxFragments) * 100}%` }} />
          </div>
          <R1Note>Real geometry. Real rigid bodies.</R1Note>
        </div>
        <Button size="sm" variant="ghost" className="rlab-full" onClick={() => setModal('about')}>
          <Sparkles size={15} /> Make a little history — first impact in four steps
        </Button>
      </R1Section>
    </div>
  );

  // Compact 46px domain toolbar: project + mode + gizmos + snap + layers +
  // launch. Everything the stage needs, nothing that steals its height.
  const workspaceBar = (
    <>
      <div className="rlab-ws-tools" role="toolbar" aria-label="Project and history">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setMenu(menu === 'projects' ? null : 'projects')}
          aria-haspopup="dialog"
          title="Open an experiment"
        >
          <Box size={15} />
          <span className="rlab-project-name">{project.name}</span>
          <ChevronDown size={13} />
        </Button>
        <Button size="icon" variant="ghost" title="Undo authoring (Ctrl+Z)" aria-label="Undo" onClick={() => undo()} disabled={!history.current.past.length}>
          <Undo2 size={15} />
        </Button>
        <Button size="icon" variant="ghost" title="Redo authoring (Ctrl+Shift+Z)" aria-label="Redo" onClick={() => undo(true)} disabled={!history.current.future.length}>
          <Redo2 size={15} />
        </Button>
      </div>
      <span className="rlab-ws-sep" aria-hidden />
      <div className="rlab-ws-tools" role="toolbar" aria-label="Workspace mode">
        <Tabs value={mode} onValueChange={switchMode}>
          <TabsList aria-label="Workspace mode">
            <TabsTrigger value="build">Build</TabsTrigger>
            <TabsTrigger value="simulate">Simulate</TabsTrigger>
            <TabsTrigger value="cinematic">Cinematic</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <span className="rlab-ws-sep" aria-hidden />
      <div className="rlab-ws-tools" role="toolbar" aria-label="Gizmo tools">
          {[
            ['select', MousePointer2, 'Select (V)'],
            ['translate', Move3D, 'Translate (G)'],
            ['rotate', RotateCw, 'Rotate (R)'],
            ['scale', Expand, 'Scale (S)'],
          ].map(([value, Icon, title]) => (
            <Button
              key={value}
              size="icon"
              variant={tool === value ? 'secondary' : 'ghost'}
              title={title}
              aria-label={title}
              aria-pressed={tool === value}
              onClick={() => setTool(value)}
            >
              <Icon size={15} />
            </Button>
          ))}
          <span className="rlab-vrule" aria-hidden />
          <Button size="icon" variant={snap ? 'secondary' : 'ghost'} title="Snap: 0.1 m / 15 degrees / 0.1 scale" aria-label="Toggle snap" aria-pressed={snap} onClick={() => setSnap((v) => !v)}>
            <Magnet size={15} />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            title="Frame selection (F)"
            aria-label="Frame selection"
            onClick={() => {
              setCameraMode('orbit');
              runtime.current.viewport?.frameSelection();
            }}
          >
            <Focus size={15} />
          </Button>
          <Button size="icon" variant={tool === 'aim' ? 'secondary' : 'ghost'} title="Pick impact point on geometry" aria-label="Pick impact point" aria-pressed={tool === 'aim'} onClick={() => setTool(tool === 'aim' ? 'select' : 'aim')} disabled={recording}>
            <Crosshair size={15} />
          </Button>
        </div>
      <span className="rlab-ws-sep" aria-hidden />
      <div className="rlab-ws-tools" role="toolbar" aria-label="Viewport layers">
        {[
          ['grid', Grid2X2, 'Metric grid'],
          ['bonds', Link2, 'Bonds and damage'],
          ['wireframe', Hexagon, 'Fracture topology'],
          ['trajectory', Activity, 'Trajectory preview'],
          ['dimensions', Eye, 'Dimensions'],
        ].map(([key, Icon, title]) => (
          <Button
            key={key}
            size="icon"
            variant={layers[key] ? 'secondary' : 'ghost'}
            title={title}
            aria-label={title}
            aria-pressed={layers[key]}
            onClick={() => setLayers((l) => ({ ...l, [key]: !l[key] }))}
          >
            <Icon size={15} />
          </Button>
        ))}
        <Button size="icon" variant="ghost" title="Clean presentation (Escape to exit)" aria-label="Present" onClick={() => setLayers((l) => ({ ...l, presentation: true }))}>
          <Maximize size={15} />
        </Button>
      </div>
      <div className="rlab-ws-bar-end">
        <Select aria-label="Presentation speed" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} size="sm">
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}×{s === 0.25 ? ' slow' : s === 1 ? ' real' : ''}
            </option>
          ))}
        </Select>
        <Button size="sm" onClick={launch} disabled={!ready || !impact || progress !== null} data-testid="launch" className="bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200">
          <Play size={13} fill="currentColor" />
          <span>{recording ? 'New take & launch' : 'Launch simulation'}</span>
        </Button>
        <Button size="icon" variant="ghost" title="Reset take to editable scene" aria-label="Reset take" onClick={reset} disabled={!ready}>
          <RotateCcw size={15} />
        </Button>
      </div>
    </>
  );
  // Pure viewport stage: the canvas container fills the stage box absolutely
  // and the engine ResizeObserver measures it directly. Overlays float —
  // layout never competes with the renderer.
  const stageViewport = (
    <div className="rlab-stage-frame rlab-stage-fill">
      <div ref={stageRef} className="rlab-stage-canvas" aria-label="3D laboratory viewport" />
      {!ready && (
        <div className="rlab-stage-loading" role="status">
          <b>Preparing the laboratory</b>
          <span>Loading the local physics engine</span>
        </div>
      )}
      <div className="rlab-stage-hud" aria-hidden>
        <span className={running ? 'rlab-dot' : 'rlab-dot rlab-dot-paused'} />
        <span className="rlab-stage-take">{recording ? (running ? 'TAKE 01 / LIVE' : 'TAKE 01 / FROZEN') : 'NO TAKE'}</span>
        <span className="rlab-stage-time">{fixed(playhead, 3)} s</span>
      </div>
      {layers.presentation && (
        <Button size="sm" variant="secondary" className="rlab-stage-exit" onClick={() => setLayers((l) => ({ ...l, presentation: false }))}>
          <ArrowLeft size={14} /> Back to laboratory <kbd className="rlab-kbd">ESC</kbd>
        </Button>
      )}
      {tool === 'aim' && (
        <div className="rlab-stage-aim" role="status">
          <Crosshair size={14} /> Click a point on the actual geometry to aim
          <Button size="icon" variant="ghost" aria-label="Cancel aiming" onClick={() => setTool('select')}>
            <X size={13} />
          </Button>
        </div>
      )}
      <div className="rlab-stage-scale" aria-hidden>
        <span className="rlab-bracket" style={{ width: rulerMeters * pixelsPerMeter }} />
        <span title="Projected metric scale at the orbit target depth">{Number(rulerMeters.toPrecision(2))} m</span>
      </div>
      <div className="rlab-stage-legend" aria-hidden>
        <span><i className="rlab-legend-intact" />{stats?.total ? stats.total - stats.released : totalFragments} bonded</span>
        <span><i className="rlab-legend-released" />{stats?.released || 0} released</span>
      </div>
    </div>
  );

  const inspectorPanel = (
    <div className="rlab-inspector">
      <Tabs value={inspector} onValueChange={setInspector}>
        <TabsList aria-label="Inspector panels">
          <TabsTrigger value="impact">Impact</TabsTrigger>
          <TabsTrigger value="object">Object</TabsTrigger>
          <TabsTrigger value="camera">Camera</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>
      </Tabs>

      {inspector === 'impact' && (
        <R1Section label="Impact" hint={`${project.impacts.length} scheduled`}>
          {!impact ? (
            <LabEmpty title="No scheduled impacts yet." hint="Add a projectile or a local impulse to break something beautifully." action={<Button size="sm" onClick={addImpact} className="bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"><Plus size={14} /> Add projectile</Button>} />
          ) : (
            <>
              <Select aria-label="Edited impact" value={impact.id} onChange={(e) => setImpactId(e.target.value)} size="sm">
                {project.impacts.map((s, i) => (
                  <option key={s.id} value={s.id}>
                    {(s.type === 'projectile' ? 'Projectile' : 'Impulse') + ` ${String(i + 1).padStart(2, '0')} · ${fixed(s.time, 1)}s`}
                  </option>
                ))}
              </Select>
              <div className="rlab-segmented" role="group" aria-label="Impact type">
                <button className={impact.type === 'projectile' ? 'rlab-segmented-active' : ''} aria-pressed={impact.type === 'projectile'} onClick={() => updateImpact('type', 'projectile')}>
                  <Circle size={12} /> Projectile
                </button>
                <button className={impact.type === 'impulse' ? 'rlab-segmented-active' : ''} aria-pressed={impact.type === 'impulse'} onClick={() => updateImpact('type', 'impulse')}>
                  <Zap size={12} /> Impulse
                </button>
              </div>
              {impact.type === 'projectile' ? (
                <>
                  <div className="rlab-vector-row" style={{ gridTemplateColumns: '1fr 1fr' }}>
                    <NumberField label="Radius" unit="m" value={impact.radius} onChange={(v) => updateImpact('radius', v)} />
                    <NumberField label="Mass" unit="kg" value={impact.mass} onChange={(v) => updateImpact('mass', v)} />
                  </div>
                  <NumberField label="Launch velocity" unit="m/s" value={impact.speed} onChange={(v) => updateImpact('speed', v)} />
                  <div className="rlab-energy">
                    <span><Zap size={12} /> Kinetic energy</span>
                    <strong>{fixed((0.5 * impact.mass * impact.speed ** 2) / 1000)} kJ</strong>
                  </div>
                </>
              ) : (
                <>
                  <NumberField label="Impulse magnitude" unit="N·s" value={impact.magnitude} onChange={(v) => updateImpact('magnitude', v)} />
                  <p className="rlab-helper">Acts at the specified point within 5 cm of an actual collider. No radial explosion force.</p>
                </>
              )}
              <div className="rlab-rule" />
              <VectorFields label={impact.type === 'projectile' ? 'Launch position' : 'Application point'} value={impact.position} onChange={(v) => updateImpact('position', v)} />
              <VectorFields label="Direction" unit="normalized" value={impact.direction} onChange={(v) => updateImpact('direction', v)} />
              <Button size="sm" variant={tool === 'aim' ? 'secondary' : 'ghost'} className="rlab-full" onClick={() => setTool(tool === 'aim' ? 'select' : 'aim')} disabled={recording}>
                <Crosshair size={14} /> Pick impact point in 3D
              </Button>
              <NumberField label="Launch time" unit="s" value={impact.time} onChange={(v) => updateImpact('time', v)} />
              <p className="rlab-helper">Dashed path is a pre-impact estimate, not a prediction of fracture.</p>
              {recording && impact.type === 'impulse' && (
                <Button size="sm" className="rlab-full bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200" onClick={() => liveControl((s) => s.applyImpulse(impact.position, impact.direction, impact.magnitude))}>
                  <Zap size={13} /> Apply at live edge
                </Button>
              )}
              <details className="rlab-details">
                <summary>Scheduled events <span>{project.impacts.length}</span></summary>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.5rem' }}>
                  <Button size="sm" className="rlab-full bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200" onClick={addImpact}>
                    <Plus size={13} /> Add another impact
                  </Button>
                  <Button size="sm" variant="destructive" className="rlab-full" onClick={() => removeImpact(impact.id)}>
                    <Trash2 size={13} /> Remove this impact
                  </Button>
                </div>
              </details>
            </>
          )}
        </R1Section>
      )}

      {inspector === 'object' && (
        <R1Section label="Object" hint={selection.length ? `${selection.length} selected` : 'nothing selected'}>
          {selected ? (
            <>
              <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
                <MaterialCube material={selected.material} size={39} />
                <div>
                  <p style={{ margin: 0, fontSize: '13.5px', fontWeight: 700 }}>
                    {selection.length > 1 ? `${selection.length} objects selected` : selected.name}
                  </p>
                  <R1Note>{selected.material.toUpperCase()} / {selected.shape.toUpperCase()}</R1Note>
                </div>
              </div>
              <label className="rlab-field">
                <span>Object name</span>
                <input
                  aria-label="Object name"
                  key={selected.id + selected.name}
                  defaultValue={selected.name}
                  onBlur={(e) => {
                    if (e.target.value !== selected.name) updateObject('name', e.target.value);
                  }}
                />
              </label>
              <div className="rlab-vector-row" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <label className="rlab-field">
                  <span>Material</span>
                  <Select aria-label="Object material" value={selected.material} onChange={(e) => updateObject('material', e.target.value)} size="sm">
                    {Object.keys(MATERIALS).map((m) => (
                      <option key={m} value={m}>{m[0].toUpperCase() + m.slice(1)}</option>
                    ))}
                  </Select>
                </label>
                <label className="rlab-field">
                  <span>Geometry</span>
                  <Select aria-label="Geometry type" value={selected.shape} onChange={(e) => updateObject('shape', e.target.value)} size="sm">
                    {['panel', 'box', 'beam'].map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </Select>
                </label>
              </div>
              <VectorFields label="Dimensions" labels={['W', 'H', 'D']} value={selected.size} onChange={(v) => updateObject('size', v)} />
              <VectorFields label="Position" value={selected.position} onChange={(v) => updateObject('position', v)} />
              <VectorFields
                label="Rotation"
                unit="degrees"
                value={selected.rotation.map((v) => (v * 180) / Math.PI)}
                onChange={(v) => updateObject('rotation', v.map((n) => (n * Math.PI) / 180))}
              />
              <div className="rlab-rule" />
              <div className="rlab-vector-row" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <NumberField label="Fragments" unit="pcs" step="1" value={selected.density} onChange={(v) => updateObject('density', v)} />
                <NumberField label="Fracture seed" unit="#" step="1" value={selected.seed} onChange={(v) => updateObject('seed', v)} />
              </div>
              <p className="rlab-helper">Seeded topology, impact-driven release. The cells fill your exact solid dimensions.</p>
              <Button size="sm" variant={selected.fixed ? 'secondary' : 'ghost'} className="rlab-full" onClick={() => updateObject('fixed', !selected.fixed)}>
                {selected.fixed ? <LockKeyhole size={14} /> : <UnlockKeyhole size={14} />}
                {selected.fixed ? 'Fixed support — click to release' : 'Free body — click to fix the lowest fragment'}
              </Button>
              {recording && selected.fixed && (
                <Button size="sm" variant="destructive" className="rlab-full" onClick={() => liveControl((s) => s.removeSupport(selected.id))}>
                  <UnlockKeyhole size={13} /> Remove support in this take
                </Button>
              )}
              <details className="rlab-details">
                <summary>Material simulation parameters</summary>
                <p className="rlab-helper">Shared by all {selected.material} objects. Not certified material properties.</p>
                {[
                  ['density', 'Mass density', 'kg/m³'],
                  ['threshold', 'Bond strength', 'Pa'],
                  ['toughness', 'Fracture work', 'J/m²'],
                  ['restitution', 'Restitution', '0-1'],
                  ['friction', 'Friction', '0-2'],
                  ...(selected.material === 'timber' ? [['grainStrength', 'Grain factor', '0-1']] : []),
                  ...(selected.material === 'steel' ? [['yieldFraction', 'Yield fraction', '0-1']] : []),
                ].map(([key, label, unit]) => (
                  <NumberField
                    key={key}
                    label={label}
                    unit={unit}
                    value={project.materials[selected.material][key]}
                    onChange={(v) =>
                      edit((p) => {
                        p.materials[selected.material][key] = v;
                      }, 'Material law updated.')
                    }
                  />
                ))}
                <p className="rlab-helper">{project.materials[selected.material].description}</p>
              </details>
              <details className="rlab-details">
                <summary>
                  Structural connections <span>{project.connections.filter((c) => c.a === selected.id || c.b === selected.id).length}</span>
                </summary>
                {project.connections
                  .filter((c) => c.a === selected.id || c.b === selected.id)
                  .map((c) => (
                    <div key={c.id} style={{ marginTop: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '12.5px' }}>
                        <Link2 size={12} />
                        <span style={{ flex: 1 }}>{project.objects.find((o) => o.id === (c.a === selected.id ? c.b : c.a))?.name}</span>
                        <Button
                          size="icon"
                          variant="ghost"
                          title="Remove structural connection"
                          aria-label="Remove structural connection"
                          onClick={() =>
                            edit((p) => {
                              p.connections = p.connections.filter((i) => i.id !== c.id);
                            }, 'Connection removed.')
                          }
                        >
                          <X size={13} />
                        </Button>
                      </div>
                      <NumberField
                        label={`Connection ${c.id} strength`}
                        unit="Pa"
                        value={c.threshold ?? runtime.current.sim?.bonds.find((b) => b.connectionId === c.id)?.threshold ?? 1000000}
                        onChange={(value) =>
                          edit((p) => {
                            p.connections.find((connection) => connection.id === c.id).threshold = value;
                          }, 'Connection strength updated.')
                        }
                      />
                      <p className="rlab-helper">
                        {snapshot?.bonds.find((b) => b.id === `connection:${c.id}`)?.broken ? 'Broken' : 'Connected'} / damage{' '}
                        {fixed((snapshot?.bonds.find((b) => b.id === `connection:${c.id}`)?.damage || 0) * 100, 1)}%
                      </p>
                    </div>
                  ))}
                <Button size="sm" className="rlab-full bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200" style={{ marginTop: '0.5rem' }} onClick={connectSelection}>
                  <Link2 size={13} /> Connect two selected objects
                </Button>
              </details>
              {selectedFragment && (
                <div className="rlab-fragment-box">
                  <p className="rlab-caption">Actual fragment <span>live state</span></p>
                  <code>{selectedFragment.id}</code>
                  <dl>
                    <dt>Mass</dt>
                    <dd>{fixed(fragmentGeometry?.mass, 4)} kg</dd>
                    <dt>Velocity</dt>
                    <dd>{selectedFragment.velocity.map((n) => fixed(n, 2)).join(', ')} m/s</dd>
                    <dt>Angular speed</dt>
                    <dd>{fixed(Math.hypot(...selectedFragment.angularVelocity))} rad/s</dd>
                    <dt>State</dt>
                    <dd>
                      {selectedFragment.sleeping ? 'Sleeping / fixed' : 'Active'} {selectedFragment.released ? '· released' : '· supported'}
                    </dd>
                    <dt>Incident broken bonds</dt>
                    <dd>
                      {runtime.current.sim?.bonds.filter(
                        (b) =>
                          (b.a === fragmentId || b.b === fragmentId) &&
                          snapshot.bonds.find((s) => s.id === b.id)?.broken,
                      ).length ?? 0}
                    </dd>
                  </dl>
                  <Button size="sm" className="rlab-full bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200" onClick={() => liveControl((s) => s.applyImpulse(selectedFragment.position, [0, 1, -0.3], 30))}>
                    <Zap size={12} /> Wake with 30 N·s impulse
                  </Button>
                </div>
              )}
            </>
          ) : (
            <LabEmpty title="Select something solid." hint="Click an object in the scene or hierarchy. Shift-click to select several." />
          )}
        </R1Section>
      )}

      {inspector === 'camera' && (
        <R1Section label="Camera" hint={`${cameras.length} poses`}>
          <label className="rlab-field">
            <span>Camera movement</span>
            <Select aria-label="Camera movement" value={cameraMode} onChange={(e) => setCameraMode(e.target.value)} size="sm">
              <option value="orbit">Free orbit</option>
              <option value="tracking">Cinematic tracking</option>
              <option value="path">Keyframed camera path</option>
            </Select>
          </label>
          <label className="rlab-field">
            <span>Tracking target</span>
            <Select aria-label="Tracking target" value={tracking} onChange={(e) => setTracking(e.target.value)} size="sm">
              <option value="projectile">Primary projectile</option>
              <option value="scene">Scene center</option>
              {project.objects.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
              {fragmentId && <option value={fragmentId}>{fragmentId}</option>}
            </Select>
          </label>
          <p className="rlab-helper">Freeze the take, find an angle, save a keyframe. Camera edits never change your physics.</p>
          <Button size="sm" variant="secondary" className="rlab-full" onClick={addCamera}>
            <Plus size={14} /> Add current camera keyframe
          </Button>
          <p className="rlab-caption">Keyframes <span>{cameras.length} poses</span></p>
          {cameras.map((c, i) => (
            <details className="rlab-details" key={c.id}>
              <summary>
                {String(i + 1).padStart(2, '0')} · {c.name || 'Camera pose'} <span>{fixed(c.time)} s / {fixed(c.fov, 0)}°</span>
              </summary>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginTop: '0.5rem' }}>
                <div className="rlab-vector-row" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  <NumberField label={`Camera ${i + 1} time`} unit="s" value={c.time} onChange={(v) => changeCamera(c.id, 'time', v)} />
                  <NumberField label={`Camera ${i + 1} FOV`} unit="deg" value={c.fov} onChange={(v) => changeCamera(c.id, 'fov', v)} />
                </div>
                <VectorFields label={`Camera ${i + 1} position`} value={c.position} onChange={(v) => changeCamera(c.id, 'position', v)} />
                <VectorFields label={`Camera ${i + 1} target`} value={c.target} onChange={(v) => changeCamera(c.id, 'target', v)} />
                <Button size="sm" variant="ghost" className="rlab-full" onClick={() => setCameras((cs) => cs.filter((p) => p.id !== c.id))}>
                  <Trash2 size={12} /> Remove keyframe
                </Button>
              </div>
            </details>
          ))}
          <p className="rlab-helper">Keyframes use physical seconds. Catmull-Rom position and smooth target interpolation; presentation speed is set below.</p>
            <Button
              size="sm"
              className="rlab-full bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
              onClick={() => {
                setCameraMode('path');
              seek(0);
              runtime.current.running = true;
            }}
            disabled={!recording}
          >
            <Play size={13} /> Preview this take
          </Button>
        </R1Section>
      )}

      {inspector === 'settings' && (
        <R1Section label="Settings" hint="120 Hz fixed">
          <NumberField
            label="Gravity"
            value={project.settings.gravity}
            unit="m/s²"
            onChange={(v) =>
              edit((p) => {
                p.settings.gravity = v;
              }, 'Gravity updated.')
            }
          />
          <NumberField
            label="Solver iterations"
            value={project.settings.solverIterations}
            step="1"
            unit="1-32"
            onChange={(v) =>
              edit((p) => {
                p.settings.solverIterations = v;
              }, 'Solver quality updated.')
            }
          />
          <div className="rlab-facts">
            <div><span>Fixed physics step</span><b>1 / 120 s</b></div>
            <div><span>CCD</span><b>All dynamic bodies</b></div>
            <div><span>Fragment limit</span><b>600 per scene</b></div>
            <div><span>Take duration</span><b>12 physical seconds</b></div>
            <div><span>Render cadence</span><b>Independent</b></div>
            <div><span>Separation energy</span><b>None injected</b></div>
          </div>
          <LabNotice tone="info">This is a bonded rigid-body approximation, not an engineering-grade structural solver.</LabNotice>
          <Button size="sm" variant="ghost" className="rlab-full" onClick={() => setModal('physics')}>
            Material laws & limitations <ArrowUpRight size={13} />
          </Button>
          <p className="rlab-caption">This state</p>
          <div className="rlab-facts">
            <div><span>Active fragments</span><b>{stats?.active || 0}</b></div>
            <div><span>Sleeping / fixed</span><b>{stats?.sleeping || 0}</b></div>
            <div><span>Broken bonds</span><b>{stats?.broken || 0}</b></div>
            <div><span>Yielded joints</span><b>{stats?.yielded || 0}</b></div>
            <div><span>Contact events</span><b>{stats?.contacts || 0}</b></div>
            <div><span>Total fragment mass</span><b>{fixed(stats?.mass)} kg</b></div>
            <div><span>Recorded states</span><b>{runtime.current.recorder?.frames.length || 1} / 1441</b></div>
          </div>
          <p className="rlab-caption">Recording resources</p>
          <NumberField label="Take storage budget" value={recordingBudget} unit="MiB" onChange={changeRecordingBudget} />
          <p className="rlab-helper">
            {bytes(runtime.current.recorder?.byteSize || 0)} of complete frame data. A local 0.125-127 MiB cap; change before
            recording. The take freezes at its last valid state if full.
          </p>
          <div className="rlab-facts">
            <div>
              <span>Peak bond damage</span>
              <b>{fixed(Math.max(0, ...(snapshot?.bonds || []).map((b) => b.damage)) * 100, 1)}%</b>
            </div>
            <div><span>Contact impulse sum</span><b>{fixed(stats?.contactImpulse)} N·s</b></div>
          </div>
        </R1Section>
      )}

      <div className="rlab-launch">
        <Button className="rlab-full bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200" onClick={launch} disabled={!ready || !impact || progress !== null} data-testid="launch-take">
          <Play size={15} fill="currentColor" />
          <span>{recording ? 'New take & launch' : 'Launch simulation'}</span>
          <kbd className="rlab-kbd">↵</kbd>
        </Button>
        <R1Note><ShieldCheck size={11} /> Fixed-step physics. No canned destruction.</R1Note>
      </div>
    </div>
  );

  const timeline = (
    <div className="rlab-timeline">
      <div className="rlab-transport" role="toolbar" aria-label="Take transport">
        <Button size="icon" variant="ghost" title="Reset take to editable scene" aria-label="Reset take" onClick={reset} disabled={!ready}>
          <RotateCcw size={15} />
        </Button>
        <span className="rlab-vrule" aria-hidden />
        <Button size="icon" variant="ghost" title="Go to first recorded state" aria-label="Go to start" onClick={() => seek(0)}>
          <SkipBack size={15} />
        </Button>
        <Button
          size="icon"
          variant="secondary"
          title={running ? 'Pause simulation (Space)' : 'Play or resume (Space)'}
          aria-label={running ? 'Pause' : 'Play'}
          onClick={togglePlay}
          disabled={!ready}
        >
          {running ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
        </Button>
        <Button size="icon" variant="ghost" title="Advance one fixed physics tick (.)" aria-label="Step one tick" onClick={step}>
          <StepForward size={15} />
        </Button>
        <Button size="icon" variant="ghost" title="Go to latest recorded state" aria-label="Go to end" onClick={() => seek(duration)}>
          <SkipForward size={15} />
        </Button>
        <span className="rlab-timecode" aria-live="off">
          <b>{fixed(playhead, 3)}</b> <span>/ {fixed(duration, 3)} s</span>
        </span>
        <div className="rlab-stage-runbar">
          <Button size="sm" variant="ghost" onClick={() => { setInspector('camera'); setMode('cinematic'); }}>
            <Camera size={13} />
            {cameraMode === 'orbit' ? 'Free camera' : cameraMode === 'path' ? 'Camera path' : 'Tracking shot'}
            <ChevronDown size={11} />
          </Button>
          <Button size="icon" variant="ghost" title="Export current still image" aria-label="Export still" onClick={still} disabled={!ready}>
            <Image size={15} />
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setModal('export')}>
            <Clapperboard size={14} /> Export take
          </Button>
        </div>
      </div>
      <div className="rlab-timeline-tracks">
        <div className="rlab-timeline-ruler" aria-hidden>
          {Array.from({ length: timelineEnd + 1 }, (_, i) => (
            <span key={i} style={{ left: `${(i / timelineEnd) * 100}%` }}>
              {fixed(i, 1)}s
            </span>
          ))}
        </div>
        <div className="rlab-physics-track" aria-hidden>
          <div className="rlab-recorded-range" style={{ width: `${(duration / timelineEnd) * 100}%` }} />
          {project.impacts.map((m) => (
            <span key={m.id} className="rlab-impact-marker" title={`Scheduled ${m.type} at ${m.time}s`} style={{ left: `${(m.time / timelineEnd) * 100}%` }}>
              <Zap size={10} />
            </span>
          ))}
          {eventTicks
            .filter((t, i) => i === 0 || t - eventTicks[i - 1] > 0.03)
            .map((t) => (
              <i key={t} className="rlab-break-tick" style={{ left: `${(t / timelineEnd) * 100}%` }} />
            ))}
        </div>
        <div className="rlab-camera-track" aria-hidden>
          <div
            className="rlab-camera-track-line"
            style={{ width: `${Math.min(100, (Math.max(...cameras.map((c) => c.time), 0) / timelineEnd) * 100)}%` }}
          />
          {cameras.map((c) => (
            <button
              key={c.id}
              className="rlab-camera-diamond"
              title={`${c.name}: ${fixed(c.time)} s`}
              style={{ left: `${Math.min(100, (c.time / timelineEnd) * 100)}%` }}
              onClick={() => {
                seek(c.time);
                setInspector('camera');
              }}
            />
          ))}
        </div>
        <div className="rlab-playhead-line" style={{ left: `${(playhead / timelineEnd) * 100}%` }} aria-hidden />
        <input
          className="rlab-scrubber"
          aria-label="Scrub recorded time"
          type="range"
          min="0"
          max={timelineEnd}
          step={LIMITS.dt}
          value={playhead}
          onChange={(e) => seek(Number(e.target.value))}
          data-testid="take-scrubber"
        />
      </div>
      <p className="rlab-timeline-hint">
        {recording ? (
          <>
            {firstBreak != null ? `First bond release at ${fixed(firstBreak, 3)} s` : 'All bonds intact'} · {fixed(duration / speed, 2)} s presentation
          </>
        ) : (
          <>Build. Break. Find the beautiful frame.</>
        )}
        <span className="rlab-timeline-keys">
          {' '}· Space play · Enter launch · . step · F frame · V/G/R/S tools · Ctrl+Z undo · Ctrl+D duplicate · Delete remove · Esc exit · 120 Hz local · {recordingBudget} MiB budget
        </span>
      </p>
    </div>
  );

  return (
    <div className={layers.presentation ? 'rlab-ws rlab-destruction rlab-presentation' : 'rlab-ws rlab-destruction'}>
      <div className="rlab-ws-bar" role="toolbar" aria-label="Scene, viewport and take controls">
        {workspaceBar}
        <span className="rlab-ws-sep" aria-hidden />
        <div className="rlab-ws-tools" role="toolbar" aria-label="Project file">
          <Button size="sm" variant="ghost" onClick={() => setModal('about')}>
            Guide & shortcuts
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setModal('physics')}>
            Physics v1.0
          </Button>
          <Button size="sm" variant="secondary" onClick={saveProject}>
            <Save size={15} /> Save project
          </Button>
          <Button
            size="sm"
            className="bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
            onClick={() => {
              setModal('export');
              setMenu(null);
            }}
          >
            <ArrowUpRight size={15} /> Export
          </Button>
        </div>
      </div>

      {/* Mobile tabs switch which panel sits under the (always-mounted)
          WebGL stage. The stage is a child of `.rlab-ws-main` alongside the
          panels, never a child of a tab, so swapping panels cannot unmount
          the engine or drop its recording — the same single stage element
          serves the desktop grid and the phone column. `rlab-mws` is the
          marker the shared phone layer keys off
          (labs/shared/mobile-workspace.css). The Take tab carries what the
          desktop dock holds. */}
      <div className="rlab-mobile rlab-mws">
        <Tabs value={mobileTab} onValueChange={setMobileTab}>
          <TabsList aria-label="Lab panels">
            <TabsTrigger value="scene">Scene</TabsTrigger>
            <TabsTrigger value="build">Build</TabsTrigger>
            <TabsTrigger value="inspector">Inspector</TabsTrigger>
            <TabsTrigger value="take">Take</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="rlab-ws-main" data-active={mobileTab}>
        <aside className="rlab-ws-side rlab-ws-left" aria-label="Build">
          <p className="rlab-ws-label rlab-chrome-hide">Build</p>
          {build}
        </aside>
        <div className="rlab-ws-stage" aria-label="3D stage">
          <div className="rlab-ws-canvas">{stageViewport}</div>
        </div>
        <aside className="rlab-ws-side rlab-ws-right" aria-label="Inspector">
          <p className="rlab-ws-label rlab-chrome-hide">Inspector</p>
          {inspectorPanel}
        </aside>
        {/* Mobile-only panel: the take timeline the desktop dock holds.
            State is shared with the dock's timeline (same hooks, same
            recorder) — only one of the two is ever rendered. */}
        <aside className="rlab-ws-side rlab-mobile-take" aria-label="Take timeline">
          {timeline}
        </aside>
      </div>

      <div className="rlab-ws-dock" style={{ '--rlab-dock-h': '172px' }}>
        <div className="rlab-ws-dock-head">
          <span className="rlab-ws-dock-title">Take timeline</span>
          <Badge variant={recording ? 'success' : 'secondary'}>{recording ? `${fixed(duration, 3)} s recorded` : 'no take yet'}</Badge>
          <span className="rlab-ws-dock-meta" role="status">
            {status} · {fps} fps · Y-up · m · kg · s
          </span>
        </div>
        <div className="rlab-ws-dock-body">{timeline}</div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept=".json,.fracture,.take"
        hidden
        onChange={importFile}
        aria-label="Import project or take"
        data-testid="project-import"
      />

      {toast && (
        <div className="rlab-toast-wrap">
          <LabNotice tone={toast.error ? 'error' : 'success'}>
            <span className="rlab-notice-row">
              <span>{toast.message}</span>
              <Button variant="ghost" size="icon" onClick={() => setToast(null)} aria-label="Dismiss notification">
                <X size={14} />
              </Button>
            </span>
          </LabNotice>
        </div>
      )}

      {confirm && (
        <LabDialog
          title="A new state. A new take."
          description="Changing geometry, materials, supports, or impacts invalidates the existing physics recording. Your camera keyframes will stay."
          onClose={() => setConfirm(null)}
        >
          <LabNotice tone="info">
            {runtime.current.recorder?.frames.length} recorded states will be replaced. Export the take first if you want to keep it.
          </LabNotice>
          <div className="rlab-dialog-actions">
            <Button variant="ghost" size="sm" onClick={() => setConfirm(null)}>
              Keep current take
            </Button>
            <Button variant="secondary" size="sm" onClick={saveTake}>
              <Download size={13} /> Save take
            </Button>
            <Button
              size="sm"
              className="bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
              onClick={() => lab.applyProject(confirm.next, confirm.label, confirm.kind, confirm.imported)}
            >
              Apply & reset take <ArrowRight size={13} />
            </Button>
          </div>
        </LabDialog>
      )}

      {menu === 'projects' && (
        <LabDialog
          title="Open an experiment"
          description="Editable local scenes. Your current take is kept until you apply a new scene."
          onClose={() => setMenu(null)}
        >
          <div className="rlab-projects">
            {Object.entries(PRESET_NAMES).map(([key, name], i) => (
              <Button
                key={`open-${key}`}
                variant="secondary"
                size="sm"
                className="rlab-project-option"
                data-testid={`preset-${key}`}
                onClick={() => {
                  lab.requestProject(
                    createProject(key),
                    `${name} loaded. All members are editable.`,
                  );
                  setMenu(null);
                  runtime.current.viewport?.resetCamera();
                }}
              >
                <R1Index n={i + 1} />
                <span className="rlab-project-option-text">
                  {name}
                  <small>{PRESET_DESCRIPTIONS[i]}</small>
                </span>
                <ArrowUpRight size={14} />
              </Button>
            ))}
            <Button variant="ghost" size="sm" className="rlab-full" onClick={() => fileRef.current.click()}>
              <FolderOpen size={16} /> Open project or take <Upload size={14} />
            </Button>
          </div>
        </LabDialog>
      )}

      {modal === 'export' && (
        <LabDialog
          title="Give the moment a frame."
          description="Export the exact recorded take. No new random event. No live screen capture."
          onClose={() => {
            if (progress !== null) abortExport();
            setModal(null);
          }}
          wide
        >
          <div className="rlab-export-preview">
            {video ? (
              <video src={video.url} controls aria-label="Exported take video" />
            ) : (
              <>
                <Clapperboard size={32} />
                <span>{recording ? `${fixed(duration / speed, 2)} seconds of controlled chaos` : 'Record a take to render your film'}</span>
                <small>1280 × 720 / 30 FPS / VP9 WEBM</small>
              </>
            )}
          </div>
          <div className="rlab-export-grid">
            <label className="rlab-field">
              <span>Output camera</span>
              <Select aria-label="Export camera" disabled={progress !== null} value={cameraMode} onChange={(e) => setCameraMode(e.target.value)} size="sm">
                <option value="orbit">Current framing</option>
                <option value="tracking">Tracking shot</option>
                <option value="path">Keyframed path</option>
              </Select>
            </label>
            <label className="rlab-field">
              <span>Presentation speed</span>
              <Select aria-label="Export presentation speed" disabled={progress !== null} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} size="sm">
                {SPEEDS.map((s) => (
                  <option key={s} value={s}>
                    {s}× / {fixed(duration / s, 2)} s
                  </option>
                ))}
              </Select>
            </label>
          </div>
          {progress !== null ? (
            <div className="rlab-export-progress">
              <R1Meter value={progress * 100} label="Rendering deterministic frames" detail={`${Math.round(progress * 100)}%`} />
              <Button variant="ghost" size="sm" onClick={() => abortExport()}>
                Cancel export
              </Button>
            </div>
          ) : (
            <Button className="rlab-full bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200" style={{ marginTop: '0.75rem' }} disabled={!recording} onClick={renderVideo}>
              <Video size={16} /> {video ? 'Render again' : 'Render cinematic video'} <ArrowUpRight size={14} />
            </Button>
          )}
          {video && (
            <Button variant="secondary" size="sm" className="rlab-full" style={{ marginTop: '0.5rem' }} onClick={() => lab.download(video.blob, 'r1-destruction-cinematic.webm')}>
              <Download size={14} /> Download WebM <span>{bytes(video.blob.size)} / {fixed(video.metadata.duration, 2)} s</span>
            </Button>
          )}
          <div className="rlab-export-grid">
            <Button variant="secondary" size="sm" onClick={still} disabled={progress !== null}>
              <Image size={15} /> Still frame · PNG
            </Button>
            <Button variant="secondary" size="sm" onClick={saveTake} disabled={!recording || progress !== null}>
              <Film size={15} /> Recorded take · JSON
            </Button>
            <Button variant="ghost" size="sm" onClick={saveProject} disabled={progress !== null}>
              <Box size={15} /> Editable project · JSON
            </Button>
          </div>
          <p className="rlab-helper" style={{ marginTop: '0.75rem' }}>
            Video requires current Chrome or Edge on localhost. Every output frame has an explicit presentation timestamp;
            physical time = presentation time × speed.
          </p>
        </LabDialog>
      )}

      {modal === 'physics' && (
        <LabDialog
          title="The physics of this place."
          description="Real colliding solids. A deliberately simplified fracture model."
          onClose={() => setModal(null)}
          wide
        >
          <div className="rlab-export-grid">
            {Object.entries(MATERIALS).map(([key, m]) => (
              <div key={key} style={{ display: 'flex', gap: '0.6rem', alignItems: 'flex-start' }}>
                <MaterialCube material={key} />
                <div>
                  <p style={{ margin: 0, fontSize: '13px', fontWeight: 700 }}>{key[0].toUpperCase() + key.slice(1)}</p>
                  <p className="rlab-helper">{m.description}</p>
                </div>
              </div>
            ))}
          </div>
          <h3 style={{ fontSize: '13.5px', margin: '1rem 0 0.25rem' }}>Topology is prepared. Damage is not.</h3>
          <p className="rlab-helper">
            Seeded Voronoi prisms partition glass and concrete; directional cells partition timber and steel. Their union fills the
            input solid without duplicated mass. Unbroken bonds form compound rigid bodies. Contact impulse and local work release
            bonds; no artificial explosion velocity is added.
          </p>
          <h3 style={{ fontSize: '13.5px', margin: '1rem 0 0.25rem' }}>Supports and steel are approximations.</h3>
          <p className="rlab-helper">
            Gravity uses a capacity-weighted load-path estimate. Fixed attachments absorb remaining support reactions. Supported
            glass/concrete use a one-tick convex sweep to fund local release before contact; Rapier then transfers momentum. Steel
            joints accumulate a yield state then fail, but the geometry does not bend. This is not FEM, continuous crack growth, or
            a certified material prediction.
          </p>
          <h3 style={{ fontSize: '13.5px', margin: '1rem 0 0.25rem' }}>Fixed physics. Independent cinematography.</h3>
          <p className="rlab-helper">
            120 Hz physics; CCD on dynamic bodies; 600 fragments; 12 seconds per take; 1,441 stored states. Interpolation uses
            linear positions and quaternion rotations, with preceding-tick bond states. Camera edits and presentation speed never
            change recorded physics.
          </p>
          <h3 style={{ fontSize: '13.5px', margin: '1rem 0 0.25rem' }}>Supported inputs</h3>
          <p className="rlab-helper">
            Object dimensions 0.005-30 m; projectile radius 0.05-0.5 m; mass 0.01-1,000 kg; launch velocity 0-100 m/s; gravity 0-30
            m/s². Extreme aspect ratios may be rejected by the convex hull builder.
          </p>
        </LabDialog>
      )}

      {modal === 'about' && (
        <LabDialog
          title="Make something. Then make a moment."
          description="A local workbench for cinematic, physically interacting destruction."
          onClose={() => setModal(null)}
          wide
        >
          <div className="rlab-guide-steps">
            {[
              ['01', Box, 'Build a possibility.', 'Choose a material, set its exact dimensions, and connect members. Shift-click for multiple selection.'],
              ['02', Crosshair, 'Find the breaking point.', 'Place a projectile and pick a point on the actual scene. Change the velocity and compare a new take.'],
              ['03', Pause, 'Stop time. Stay curious.', 'Pause with Space. Orbit real fragments. Scrub backward to recover the intact state, not a reversed simulation.'],
              ['04', Camera, 'Tell it from another angle.', 'Save camera keyframes, choose a tracking target, and replay at 0.25×. Export a timestamped WebM.'],
            ].map(([n, Icon, title, copy]) => (
              <div key={n} className="rlab-guide-step">
                <R1Index n={Number(n)} />
                <Icon size={20} aria-hidden />
                <div>
                  <h3>{title}</h3>
                  <p>{copy}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="rlab-shortcuts">
            <span><kbd>SPACE</kbd> Play / pause</span>
            <span><kbd>G R S</kbd> Transform</span>
            <span><kbd>F</kbd> Frame</span>
            <span><kbd>.</kbd> Step</span>
            <span><kbd>CTRL Z</kbd> Undo</span>
          </div>
          <div className="rlab-dialog-actions">
            <Button variant="secondary" size="sm" onClick={() => fileRef.current.click()}>
              <FolderOpen size={14} /> Open a project
            </Button>
            <Button size="sm" onClick={() => setModal(null)} className="bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200">
              Enter the laboratory <ArrowRight size={14} />
            </Button>
          </div>
          <p className="rlab-helper rlab-attribution">
            Adapted from the cinematic-destruction-lab study; shipped as a native R1 product.
          </p>
        </LabDialog>
      )}
    </div>
  );
}
