'use client';

/**
 * R1 CAD Lab — native R1 University laboratory page.
 * State and domain operations come from useCad (solver, snapping,
 * persistence semantics preserved); every pixel of chrome is R1.
 */
import { useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BoxSelect,
  Check,
  ChevronRight,
  Circle,
  CircleDot,
  Command,
  Copy,
  Crosshair,
  FilePlus2,
  Grip,
  Hand,
  Layers2,
  Link2,
  LockKeyhole,
  Magnet,
  Maximize,
  MousePointer2,
  Plus,
  Redo2,
  Ruler,
  Slash,
  Trash2,
  TriangleAlert,
  Undo2,
  X,
} from 'lucide-react';
import { useCad, CONSTRAIN_TOOLS, CONSTRAINT_LABELS, DIMENSION_TOOLS, DRAW_TOOLS, type ConstraintType } from './useCad';
import { SketchCanvas, fmt, type Tool } from './Canvas';
import { R1Index } from '@/components/r1/R1';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LabDialog, LabEmpty, LabNotice } from '../shared/feedback';
import { targetPosition, targets, emptyDocument, type Document, type Entity, type Vec } from '@/lib/labs/cad/model';
import { examples } from '@/lib/labs/cad/examples';
import './cad-lab.css';
import '../shared/workspace.css';
import '../shared/mobile-workspace.css';

type MobileTab = 'sketch' | 'constrain' | 'inspector';

function ConstraintIcon({ type, size = 16 }: { type: ConstraintType; size?: number }) {
  if (type === 'fixed') return <LockKeyhole size={size} />;
  if (type === 'coincident') return <Link2 size={size} />;
  if (type === 'distance') return <Ruler size={size} />;
  if (type === 'radius') return <CircleDot size={size} />;
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
      {type === 'horizontal' ? (
        <>
          <path d="M 3 10 H 17" />
          <path d="M 3 7 V 13 M 17 7 V 13" />
        </>
      ) : type === 'vertical' ? (
        <>
          <path d="M 10 3 V 17" />
          <path d="M 7 3 H 13 M 7 17 H 13" />
        </>
      ) : type === 'parallel' ? (
        <path d="M 3 16 L 9 4 M 11 16 L 17 4" />
      ) : (
        <>
          <path d="M 4 4 V 16 H 17" />
          <path d="M 4 11 H 9 V 16" />
        </>
      )}
    </svg>
  );
}

function EntityIcon({ entity, size = 15 }: { entity: Entity; size?: number }) {
  return entity.type === 'line' ? (
    <Slash size={size} />
  ) : entity.type === 'circle' ? (
    <Circle size={size} />
  ) : (
    <Crosshair size={size} />
  );
}

function DrawIcon({ id, size = 15 }: { id: Tool; size?: number }) {
  if (id === 'line') return <Slash size={size} />;
  if (id === 'circle') return <Circle size={size} />;
  if (id === 'point') return <Crosshair size={size} />;
  if (id === 'pan') return <Hand size={size} />;
  return <MousePointer2 size={size} />;
}

function NumberField({
  value,
  label,
  onCommit,
  unit = 'mm',
  autoFocus = false,
}: {
  value: number;
  label: string;
  onCommit: (v: number) => void;
  unit?: string;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState(String(value));
  const [dirty, setDirty] = useState(false);
  function commit() {
    if (!dirty) return;
    setDirty(false);
    const n = text.trim() === '' ? NaN : Number(text);
    onCommit(n);
  }
  return (
    <div className="rlab-field-control">
      <input
        aria-label={label}
        autoFocus={autoFocus}
        inputMode="decimal"
        value={dirty ? text : String(value)}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          setText(e.target.value);
          setDirty(true);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit();
            e.currentTarget.blur();
          }
          if (e.key === 'Escape') {
            setDirty(false);
            setText(String(value));
            e.currentTarget.blur();
          }
        }}
        className="rlab-number"
      />
      <span className="rlab-field-unit">{unit}</span>
    </div>
  );
}

function MiniSketch({ doc }: { doc: Document }) {
  const all = doc.entities.flatMap((e) =>
    e.type === 'circle'
      ? [
          { x: e.center.x - e.radius, y: e.center.y - e.radius },
          { x: e.center.x + e.radius, y: e.center.y + e.radius },
        ]
      : targets(e).map((t) => targetPosition(doc, t)),
  );
  const minX = Math.min(...all.map((p) => p.x));
  const maxX = Math.max(...all.map((p) => p.x));
  const minY = Math.min(...all.map((p) => p.y));
  const maxY = Math.max(...all.map((p) => p.y));
  const scale = Math.min(155 / Math.max(20, maxX - minX), 64 / Math.max(20, maxY - minY));
  const p = (v: Vec) => ({
    x: 110 + (v.x - (minX + maxX) / 2) * scale,
    y: 53 - (v.y - (minY + maxY) / 2) * scale,
  });
  return (
    <svg viewBox="0 0 220 106" className="mini-sketch" aria-hidden>
      {doc.entities.map((e) => (
        <g key={e.id} strokeDasharray={e.construction ? '4 4' : undefined}>
          {e.type === 'line' && <line x1={p(e.a).x} y1={p(e.a).y} x2={p(e.b).x} y2={p(e.b).y} />}
          {e.type === 'circle' && <circle cx={p(e.center).x} cy={p(e.center).y} r={e.radius * scale} />}
          {targets(e).map((t) => {
            const q = p(targetPosition(doc, t));
            return <circle key={t.point} className="mini-point" cx={q.x} cy={q.y} r="2.5" />;
          })}
        </g>
      ))}
    </svg>
  );
}

const SHORTCUTS: [string, string][] = [
  ['Select', 'V'],
  ['Line / circle / point', 'L / C / P'],
  ['Horizontal / distance / radius', 'H / D / R'],
  ['Fit to sketch', 'F'],
  ['Construction / snapping', 'X / S'],
  ['Multiselect', 'Shift + click'],
  ['Pan', 'Space + drag / middle drag'],
  ['Cursor-centered zoom', 'Scroll'],
  ['Undo / redo', 'Ctrl+Z / Ctrl+Shift+Z'],
  ['Export JSON', 'Ctrl+S'],
  ['Select all / delete', 'Ctrl+A / Delete'],
  ['Cancel tool or drag', 'Escape'],
];

export default function CadView() {
  const lab = useCad();
  const {
    store, doc, result, name, tool, selection, constraintId, selectedConstraint,
    selectedEntities, single, dimensions, solverLabel, solverTone,
    construction, snapping, coords, grid, dialog, json, dimensionDialog, toast,
    canvas, file,
    setName, setTool, setSnapping, setDialog, setJson, setDimensionDialog, setToast,
    select, commit, refresh, replace, newSketch, removeSelection, history, setConstructionFlag,
    pointSelection, addConstraint, editDimension, editPoint, onCoords, exportDocument,
    importText, importFile, inspectConstraint, setConstraintId, describeConstraint, titleOf,
  } = lab;
  const [mobileTab, setMobileTab] = useState<MobileTab>('sketch');
  const [browserTab, setBrowserTab] = useState<'entities' | 'constraints'>('entities');

  const selectedPoints = pointSelection();

  /* Phone/tablet project row. The desktop `.rlab-ws-bar` is `display:none`
     below 1024px, which used to take New / Open / Examples / Export, the
     keyboard-shortcut reference, the live coordinates and the project title
     with it — on a tablet those were simply unreachable. Same handlers, same
     disabled logic, same dialogs: this row is the workspace bar re-flowed, not
     a reduced feature set.

     The title lives INSIDE the action strip rather than on its own row: on a
     667px screen a dedicated 40px row is 6% of the viewport taken straight out
     of the canvas, and the strip scrolls anyway. */
  const projectRow = (
    <div className="rlab-mobile-actions" role="toolbar" aria-label="Sketch file and view">
      <Input
        aria-label="Sketch title"
        key={`mobile-${name}`}
        defaultValue={name}
        className="rlab-mobile-title"
        onBlur={(e) => {
          if (e.target.value !== name) setName(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
        <Button variant="ghost" size="sm" aria-label="Undo" disabled={!store.past.length && !store.lastError} onClick={() => history('undo')}>
          <Undo2 size={15} />
        </Button>
        <Button variant="ghost" size="sm" aria-label="Redo" disabled={!store.future.length} onClick={() => history('redo')}>
          <Redo2 size={15} />
        </Button>
        <Button variant="ghost" size="sm" aria-label="Fit sketch" title="Fit sketch to geometry" onClick={() => canvas.current?.fit()}>
          <Maximize size={15} />
        </Button>
        <span className="rlab-ws-sep" aria-hidden />
        <Button variant="ghost" size="sm" aria-label="New sketch" onClick={newSketch}>
          <FilePlus2 size={15} /> New
        </Button>
        <Button variant="ghost" size="sm" aria-label="Open sketch" onClick={() => setDialog('import')}>
          <ArrowUpFromLine size={15} /> Open
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setDialog('examples')}>
          <Layers2 size={15} /> Examples
        </Button>
        <Button size="sm" onClick={exportDocument} title="Export editable sketch" className="bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200">
          <ArrowDownToLine size={15} /> Export
        </Button>
        <span className="rlab-ws-sep" aria-hidden />
        <Button variant="ghost" size="sm" aria-label="Keyboard shortcuts" onClick={() => setDialog('help')}>
          <Command size={13} />
        </Button>
    </div>
  );

  const toolbar = (
    <div className="rlab-toolbar" role="toolbar" aria-label="Sketch tools">
      <div className="rlab-toolgroup">
        <div className="rlab-toolrow">
          <Button variant="ghost" size="sm" className="rlab-toolbtn" disabled={!store.past.length && !store.lastError} aria-label="Undo" title="Undo (Ctrl+Z). First undo after rejection dismisses the rejected operation." onClick={() => history('undo')}>
            <Undo2 size={15} />
          </Button>
          <Button variant="ghost" size="sm" className="rlab-toolbtn" disabled={!store.future.length} aria-label="Redo" title="Redo (Ctrl+Shift+Z)" onClick={() => history('redo')}>
            <Redo2 size={15} />
          </Button>
        </div>
        <span className="rlab-toollabel">History</span>
      </div>
      <div className="rlab-toolgroup">
        <div className="rlab-toolrow">
          {DRAW_TOOLS.map((t) => (
            <Button key={t.id} variant="ghost" size="sm" className={tool === t.id ? 'rlab-toolbtn rlab-toolbtn-active' : 'rlab-toolbtn'} aria-label={`${t.label} tool`} aria-pressed={tool === t.id} title={`${t.label} (${t.key})`} onClick={() => setTool(t.id)}>
              <DrawIcon id={t.id} /> {t.label}
            </Button>
          ))}
        </div>
        <span className="rlab-toollabel">Geometry</span>
      </div>
      <div className="rlab-toolgroup">
        <div className="rlab-toolrow">
          {CONSTRAIN_TOOLS.filter((t) => t.id !== 'fixed').map((t) => (
            <Button key={t.id} variant="ghost" size="sm" className="rlab-toolbtn" aria-label={`Add ${CONSTRAINT_LABELS[t.id]}`} title={t.key ? `${CONSTRAINT_LABELS[t.id]} (${t.key})` : CONSTRAINT_LABELS[t.id]} onClick={() => addConstraint(t.id)}>
              <ConstraintIcon type={t.id} size={15} /> {t.id === 'perpendicular' ? 'Perpend.' : CONSTRAINT_LABELS[t.id]}
            </Button>
          ))}
        </div>
        <span className="rlab-toollabel">Constraints</span>
      </div>
      <div className="rlab-toolgroup">
        <div className="rlab-toolrow">
          <Button variant="ghost" size="sm" className="rlab-toolbtn" aria-label="Add Fixed" title="Fixed" onClick={() => addConstraint('fixed')}>
            <ConstraintIcon type="fixed" size={15} /> Fixed
          </Button>
          {DIMENSION_TOOLS.map((t) => (
            <Button key={t.id} variant="ghost" size="sm" className="rlab-toolbtn" aria-label={`Add ${CONSTRAINT_LABELS[t.id]}`} title={`${CONSTRAINT_LABELS[t.id]} (${t.key})`} onClick={() => addConstraint(t.id)}>
              <ConstraintIcon type={t.id} size={15} /> {CONSTRAINT_LABELS[t.id]}
            </Button>
          ))}
          <Button variant="ghost" size="sm" className={selection.length ? (selectedEntities.every((e) => e.construction) ? 'rlab-toolbtn rlab-toolbtn-active' : 'rlab-toolbtn') : construction ? 'rlab-toolbtn rlab-toolbtn-active' : 'rlab-toolbtn'} aria-label="Toggle construction" title="Toggle construction for selected geometry, or new geometry (X)" onClick={setConstructionFlag}>
            <BoxSelect size={15} /> Construct
          </Button>
        </div>
        <span className="rlab-toollabel">Dimensions</span>
      </div>
      <div className="rlab-toolgroup">
        <div className="rlab-toolrow">
          <Button variant="ghost" size="sm" className={snapping ? 'rlab-toolbtn rlab-toolbtn-active' : 'rlab-toolbtn'} aria-label="Toggle snapping" aria-pressed={snapping} title="Point/origin snapping (S). Every snap constraint is visible and removable." onClick={() => setSnapping((v) => !v)}>
            <Magnet size={15} /> Snap
          </Button>
          <Button variant="ghost" size="sm" className={tool === 'pan' ? 'rlab-toolbtn rlab-toolbtn-active' : 'rlab-toolbtn'} aria-label="Pan tool" title="Pan (hold Space or middle mouse)" onClick={() => setTool('pan')}>
            <Hand size={15} /> Pan
          </Button>
        </div>
        <span className="rlab-toollabel">Navigate</span>
      </div>
    </div>
  );

  /* Compact desktop workspace bar: the same controls as `toolbar`, regrouped
     into the single-row 46px .rlab-ws-bar as Geometry / Constraints /
     Dimensions+Construction / Navigation. Icon-only buttons keep their
     handler, aria-label, title (with shortcut hint), and disabled logic;
     the visible group caption carries the hierarchy. */
  const constructActive = selection.length
    ? selectedEntities.every((e) => e.construction)
    : construction;
  const wsTools = (
    <>
      <div className="rlab-ws-tools" role="toolbar" aria-label="History">
        <Button variant="ghost" size="sm" className="rlab-toolbtn" disabled={!store.past.length && !store.lastError} aria-label="Undo" title="Undo (Ctrl+Z). First undo after rejection dismisses the rejected operation." onClick={() => history('undo')}>
          <Undo2 size={15} />
        </Button>
        <Button variant="ghost" size="sm" className="rlab-toolbtn" disabled={!store.future.length} aria-label="Redo" title="Redo (Ctrl+Shift+Z)" onClick={() => history('redo')}>
          <Redo2 size={15} />
        </Button>
      </div>
      <span className="rlab-ws-sep" aria-hidden />
      <div className="rlab-ws-tools" role="toolbar" aria-label="Geometry">
        <span className="rlab-ws-glabel" aria-hidden>Geometry</span>
        {DRAW_TOOLS.map((t) => (
          <Button key={t.id} variant="ghost" size="sm" className={tool === t.id ? 'rlab-toolbtn rlab-toolbtn-active' : 'rlab-toolbtn'} aria-label={`${t.label} tool`} aria-pressed={tool === t.id} title={`${t.label} (${t.key})`} onClick={() => setTool(t.id)}>
            <DrawIcon id={t.id} size={15} />
          </Button>
        ))}
      </div>
      <span className="rlab-ws-sep" aria-hidden />
      <div className="rlab-ws-tools" role="toolbar" aria-label="Constraints">
        <span className="rlab-ws-glabel" aria-hidden>Constraints</span>
        {CONSTRAIN_TOOLS.filter((t) => t.id !== 'fixed').map((t) => (
          <Button key={t.id} variant="ghost" size="sm" className="rlab-toolbtn" aria-label={`Add ${CONSTRAINT_LABELS[t.id]}`} title={t.key ? `${CONSTRAINT_LABELS[t.id]} (${t.key})` : CONSTRAINT_LABELS[t.id]} onClick={() => addConstraint(t.id)}>
            <ConstraintIcon type={t.id} size={15} />
          </Button>
        ))}
      </div>
      <span className="rlab-ws-sep" aria-hidden />
      <div className="rlab-ws-tools" role="toolbar" aria-label="Dimensions and construction">
        <span className="rlab-ws-glabel" aria-hidden>Dimensions</span>
        <Button variant="ghost" size="sm" className="rlab-toolbtn" aria-label="Add Fixed" title="Fixed" onClick={() => addConstraint('fixed')}>
          <ConstraintIcon type="fixed" size={15} />
        </Button>
        {DIMENSION_TOOLS.map((t) => (
          <Button key={t.id} variant="ghost" size="sm" className="rlab-toolbtn" aria-label={`Add ${CONSTRAINT_LABELS[t.id]}`} title={`${CONSTRAINT_LABELS[t.id]} (${t.key})`} onClick={() => addConstraint(t.id)}>
            <ConstraintIcon type={t.id} size={15} />
          </Button>
        ))}
        <Button variant="ghost" size="sm" className={constructActive ? 'rlab-toolbtn rlab-toolbtn-active' : 'rlab-toolbtn'} aria-label="Toggle construction" aria-pressed={constructActive} title="Toggle construction for selected geometry, or new geometry (X)" onClick={setConstructionFlag}>
          <BoxSelect size={15} />
        </Button>
      </div>
      <span className="rlab-ws-sep" aria-hidden />
      <div className="rlab-ws-tools" role="toolbar" aria-label="Navigation">
        <span className="rlab-ws-glabel" aria-hidden>Navigate</span>
        <Button variant="ghost" size="sm" className={snapping ? 'rlab-toolbtn rlab-toolbtn-active' : 'rlab-toolbtn'} aria-label="Toggle snapping" aria-pressed={snapping} title="Point/origin snapping (S). Every snap constraint is visible and removable." onClick={() => setSnapping((v) => !v)}>
          <Magnet size={15} />
        </Button>
        <Button variant="ghost" size="sm" className={tool === 'pan' ? 'rlab-toolbtn rlab-toolbtn-active' : 'rlab-toolbtn'} aria-label="Pan tool" aria-pressed={tool === 'pan'} title="Pan (hold Space or middle mouse)" onClick={() => setTool('pan')}>
          <Hand size={15} />
        </Button>
        <Button variant="ghost" size="sm" className="rlab-toolbtn" aria-label="Fit sketch" title="Fit sketch to geometry (F)" onClick={() => canvas.current?.fit()}>
          <Maximize size={15} />
        </Button>
      </div>
    </>
  );

  const wsBarEnd = (
    <div className="rlab-ws-bar-end">
      <span className="rlab-ws-coords" title="Cursor position and grid step" role="status">
        X <b>{fmt(coords.x)}</b> Y <b>{fmt(coords.y)}</b> mm · Grid {fmt(grid)} mm
      </span>
      <Button variant="ghost" size="sm" onClick={() => setDialog('help')} title="Keyboard shortcuts (?)">
        <Command size={13} /> Shortcuts
      </Button>
    </div>
  );

  const sketch = (
    <div className="rlab-sketch">
      {store.lastError && (
        <LabNotice tone="error">
          <div className="rlab-notice-row">
            <div className="rlab-notice-body">
              <strong>
                {store.lastError.status === 'conflicting'
                  ? 'Conflicting constraints'
                  : store.lastError.status === 'nonconvergent'
                    ? 'Solver did not converge'
                    : 'Operation not applied'}
              </strong>
              <p>{store.lastError.message}</p>
              {store.lastError.conflicts.length > 0 && (
                <p className="rlab-mono">Relevant constraints: {store.lastError.conflicts.join(', ')}</p>
              )}
              <p className="rlab-quiet">Last valid geometry is preserved. Undo dismisses this rejected operation first.</p>
            </div>
            <Button variant="ghost" size="sm" aria-label="Dismiss error" onClick={() => { store.clearError(); refresh(); }}>
              <X size={14} />
            </Button>
          </div>
        </LabNotice>
      )}
      <div className="rlab-canvas-frame">
        <SketchCanvas
          ref={canvas}
          store={store}
          document={doc}
          tool={tool}
          construction={construction}
          snapping={snapping}
          selection={selection}
          onSelect={select}
          onChange={refresh}
          onConstraint={inspectConstraint}
          constraintId={constraintId}
          onCoords={onCoords}
        />
      </div>
      {toast && (
        <LabNotice tone="success">
          <div className="rlab-notice-row">
            <span className="rlab-notice-body">{toast}</span>
            <Button variant="ghost" size="sm" aria-label="Dismiss notification" onClick={() => setToast('')}>
              <X size={13} />
            </Button>
          </div>
        </LabNotice>
      )}
    </div>
  );

  const browser = (
    <div className="rlab-browser">
      <div className="rlab-browsertabs" role="tablist" aria-label="Browser view">
        <button role="tab" aria-selected={browserTab === 'entities'} onClick={() => setBrowserTab('entities')} className={browserTab === 'entities' ? 'rlab-browsertab rlab-browsertab-active' : 'rlab-browsertab'}>
          Geometry · {doc.entities.length}
        </button>
        <button role="tab" aria-selected={browserTab === 'constraints'} onClick={() => setBrowserTab('constraints')} className={browserTab === 'constraints' ? 'rlab-browsertab rlab-browsertab-active' : 'rlab-browsertab'}>
          Relations · {doc.constraints.length}
        </button>
      </div>
      <div className="rlab-browserlist">
        {browserTab === 'entities'
          ? doc.entities.map((e) => (
              <button
                key={e.id}
                title={`${e.id}${e.construction ? ' (construction)' : ''}. Shift-click to multiselect.`}
                onClick={(event) =>
                  select(
                    event.shiftKey
                      ? selection.some((s) => s.entity === e.id)
                        ? selection.filter((s) => s.entity !== e.id)
                        : [...selection, { entity: e.id }]
                      : [{ entity: e.id }],
                  )
                }
                className={selection.some((s) => s.entity === e.id) ? 'rlab-row rlab-row-active' : 'rlab-row'}
              >
                <EntityIcon entity={e} />
                <span className="rlab-row-text">
                  {titleOf(e)}
                  <span className="rlab-row-meta">
                    {e.type === 'line'
                      ? `${fmt(Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y))} mm`
                      : e.type === 'circle'
                        ? `R ${fmt(e.radius)} mm`
                        : `${fmt(e.x)}, ${fmt(e.y)}`}
                  </span>
                </span>
                {e.construction ? (
                  <BoxSelect size={12} aria-hidden />
                ) : result.dof === 0 ? (
                  <LockKeyhole size={12} aria-hidden />
                ) : (
                  <span className="rlab-dot" aria-hidden />
                )}
              </button>
            ))
          : doc.constraints.map((c) => (
              <button
                key={c.id}
                onClick={() => inspectConstraint(c.id)}
                className={constraintId === c.id ? 'rlab-row rlab-row-active' : 'rlab-row'}
              >
                <ConstraintIcon type={c.type} />
                <span className="rlab-row-text">
                  {CONSTRAINT_LABELS[c.type]}
                  <span className="rlab-row-meta">{describeConstraint(c)}</span>
                </span>
                <Check size={12} aria-hidden />
              </button>
            ))}
        {!doc.entities.length && browserTab === 'entities' && (
          <p className="rlab-quiet">Your geometry will appear here.</p>
        )}
        {!doc.constraints.length && browserTab === 'constraints' && (
          <p className="rlab-quiet">No permanent constraints. Snapped relations also appear here and can be removed.</p>
        )}
      </div>
      <Button variant="outline" size="sm" className="rlab-wide" onClick={() => setDialog('examples')}>
        Explore example sketches <ChevronRight size={15} />
      </Button>
    </div>
  );

  const inspector = (
    <div className="rlab-inspector">
      <div data-testid="solver-status" className="rlab-solver">
        <div className="rlab-solver-head">
          <span className="rlab-solver-icon" aria-hidden>
            {result.dof === 0 ? <Check size={15} /> : result.status === 'singular' ? <TriangleAlert size={15} /> : <Grip size={15} />}
          </span>
          <strong>{solverLabel}</strong>
          <Badge variant={solverTone} className="rlab-solver-badge">
            {result.status === 'singular' ? 'UNCERTAIN' : 'SOLVED'}
          </Badge>
        </div>
        <p className="rlab-quiet">
          <b className="rlab-mono-strong">{result.dof ?? '?'}</b> degrees of freedom ·{' '}
          {result.status === 'singular'
            ? 'Singular or time-limited rank. Geometry is valid; mobility is not reliably classified.'
            : result.dof === 0
              ? 'Every position is defined by your constraints.'
              : 'Geometry can move within its constraints.'}
        </p>
        {result.redundant > 0 && (
          <p className="rlab-quiet">
            <Copy size={12} aria-hidden /> {result.redundant} redundant equation{result.redundant === 1 ? '' : 's'}, consistent
          </p>
        )}
        <p className="rlab-solver-foot">
          <span>
            Residual <b>{result.residual < 1e-12 ? '< 1e-12' : result.residual.toExponential(1)} mm</b>
          </span>
          <span title="Actual duration of the most recent solve, including rank analysis">
            {result.elapsedMs.toFixed(1)} ms
          </span>
        </p>
      </div>

      {selectedConstraint && (
        <div className="rlab-card">
          <div className="rlab-card-head">
            <ConstraintIcon type={selectedConstraint.type} />
            <strong>{CONSTRAINT_LABELS[selectedConstraint.type]}</strong>
            <Button variant="ghost" size="sm" className="rlab-mini" aria-label="Deselect constraint" onClick={() => setConstraintId(null)}>
              <X size={13} />
            </Button>
            <Button variant="ghost" size="sm" className="rlab-mini rlab-danger" aria-label="Delete selected constraint" title="Remove this permanent constraint" onClick={removeSelection}>
              <Trash2 size={15} />
            </Button>
          </div>
          <code className="rlab-code">{selectedConstraint.id}</code>
          <p className="rlab-mono">{selectedConstraint.type === 'fixed' ? '' : describeConstraint(selectedConstraint)}</p>
          {(selectedConstraint.type === 'distance' || selectedConstraint.type === 'radius') && (
            <NumberField
              key={selectedConstraint.id}
              label="Selected dimension value"
              value={selectedConstraint.value}
              onCommit={(v) => editDimension(selectedConstraint.id, v)}
            />
          )}
          {selectedConstraint.type === 'fixed' && (
            <p className="rlab-quiet">
              Stored position: {fmt(selectedConstraint.x)}, {fmt(selectedConstraint.y)} mm. Remove this relation to release the point.
            </p>
          )}
          <p className="rlab-ok">
            <Check size={12} aria-hidden /> Satisfied in the current document
          </p>
        </div>
      )}

      {selection.length > 0 && (
        <div className="rlab-card">
          <div className="rlab-card-head">
            {single ? <EntityIcon entity={single} size={18} /> : <Layers2 size={18} aria-hidden />}
            <strong className="rlab-truncate">
              {single
                ? `${titleOf(single)}${selection[0]?.point ? ` / ${selection[0].point}` : ''}`
                : `${selectedEntities.length} entities`}
            </strong>
            <Button variant="ghost" size="sm" className="rlab-mini rlab-danger" aria-label="Delete selected geometry" title="Delete geometry and all its references (Delete)" onClick={removeSelection}>
              <Trash2 size={15} />
            </Button>
          </div>
          {single && <code className="rlab-code">{single.id}</code>}
          {selectedPoints.length === 1 &&
            (['x', 'y'] as const).map((axis) => {
              const pt = targetPosition(doc, selectedPoints[0]);
              return (
                <div className="rlab-axisrow" key={axis}>
                  <label className="rlab-axislabel">{axis.toUpperCase()}</label>
                  <div className="rlab-axisfield">
                    <NumberField
                      label={`Point ${axis.toUpperCase()}`}
                      value={pt[axis]}
                      onCommit={(v) => editPoint(selectedPoints[0], { ...pt, [axis]: v })}
                    />
                  </div>
                </div>
              );
            })}
          {single?.type === 'circle' && (
            <div className="rlab-axisrow">
              <label className="rlab-axislabel">R</label>
              <div className="rlab-axisfield">
                <NumberField
                  label="Circle geometry radius"
                  value={single.radius}
                  onCommit={(v) => {
                    const c = doc.constraints.find((c) => c.type === 'radius' && c.circle === single.id);
                    if (c) editDimension(c.id, v);
                    else
                      commit((d) => {
                        const e = d.entities.find((e) => e.id === single.id)!;
                        if (e.type === 'circle') e.radius = v;
                      });
                  }}
                />
              </div>
            </div>
          )}
          <label className="rlab-check">
            <input
              type="checkbox"
              checked={selectedEntities.every((e) => e.construction)}
              onChange={setConstructionFlag}
            />
            <span className="rlab-check-text">Construction geometry</span>
            <kbd>X</kbd>
          </label>
          <p className="rlab-quiet">Shift-click to add to selection. Select endpoint markers for point-to-point constraints.</p>
        </div>
      )}

      <details className="rlab-details" open>
        <summary>Driving dimensions · {dimensions.length}</summary>
        {dimensions.length ? (
          <div className="rlab-dimlist">
            {dimensions.map((c, i) => (
              <div key={c.id} className={constraintId === c.id ? 'rlab-dim rlab-dim-active' : 'rlab-dim'}>
                <div className="rlab-dim-head">
                  <ConstraintIcon type={c.type} size={14} />
                  <button title={`Inspect ${c.id}`} onClick={() => inspectConstraint(c.id)} className="rlab-dim-name">
                    {c.id === 'width' ? 'Width' : c.id === 'height' ? 'Height' : c.type === 'radius' ? 'Radius' : `Distance ${i + 1}`}
                  </button>
                  <span className="rlab-driving" title="Driving dimension" aria-hidden />
                </div>
                {c.type === 'distance' || c.type === 'radius' ? (
                  <NumberField label={`Dimension ${c.id}`} value={c.value} onCommit={(v) => editDimension(c.id, v)} />
                ) : null}
                <div className="rlab-dim-foot">
                  <span>{c.type === 'radius' ? 'Circle radius' : 'Point-to-point distance'}</span>
                  <span>Driving</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <LabEmpty
            title="No driving dimensions"
            hint="Select a line or two points, then add a driving distance."
            action={
              <Button variant="outline" size="sm" onClick={() => addConstraint('distance')}>
                Add dimension <kbd>D</kbd>
              </Button>
            }
          />
        )}
      </details>

      <details className="rlab-details" open>
        <summary>Constraints · {doc.constraints.length}</summary>
        {doc.constraints.length ? (
          <div className="rlab-constraintlist">
            {doc.constraints.map((c) => (
              <div
                key={c.id}
                className={
                  constraintId === c.id
                    ? 'rlab-constraint-row rlab-constraint-active'
                    : store.lastError?.conflicts.includes(c.id)
                      ? 'rlab-constraint-row rlab-constraint-conflict'
                      : 'rlab-constraint-row'
                }
              >
                <button
                  onClick={() => inspectConstraint(c.id)}
                  title={`${c.id}: ${describeConstraint(c)}`}
                  className="rlab-constraint-btn"
                >
                  <ConstraintIcon type={c.type} size={14} />
                  <span className="rlab-truncate">{CONSTRAINT_LABELS[c.type]}</span>
                  {store.lastError?.conflicts.includes(c.id) ? (
                    <TriangleAlert size={12} aria-hidden className="rlab-conflict-icon" />
                  ) : (
                    <Check size={12} aria-hidden className="rlab-check-icon" />
                  )}
                </button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="rlab-mini"
                  aria-label={`Remove constraint ${c.id}`}
                  title="Remove constraint"
                  onClick={() =>
                    commit((d) => {
                      d.constraints = d.constraints.filter((q) => q.id !== c.id);
                    })
                  }
                >
                  <X size={12} />
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <p className="rlab-quiet">No permanent constraints. Snapped relations also appear here and can be removed.</p>
        )}
      </details>

      <LabNotice tone="info">
        <strong>Dimensions drive the design.</strong> Change a value and the solver adjusts all connected geometry together.
      </LabNotice>
    </div>
  );

  return (
    <div className="rlab-ws rlab-cad">
      <input
        ref={file}
        data-testid="sketch-import"
        type="file"
        accept=".r1cad.json,.datum.json,.json,application/json"
        hidden
        aria-label="Sketch JSON file"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) await importFile(f);
          e.target.value = '';
        }}
      />

      <div className="rlab-ws-bar" role="toolbar" aria-label="Sketch tools">
        {wsTools}
        <Input
          aria-label="Sketch title"
          key={name}
          defaultValue={name}
          className="rlab-ws-title"
          onBlur={(e) => {
            if (e.target.value !== name) setName(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
        {wsBarEnd}
        <span className="rlab-ws-sep" aria-hidden />
        <div className="rlab-ws-tools" role="toolbar" aria-label="Sketch file">
          <Button size="sm" variant="ghost" aria-label="New sketch" title="New empty sketch (undoable)" onClick={newSketch}>
            <FilePlus2 size={15} /> New
          </Button>
          <Button size="sm" variant="ghost" aria-label="Open" onClick={() => setDialog('import')}>
            <ArrowUpFromLine size={15} /> Open
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setDialog('examples')}>
            <Layers2 size={15} /> Examples
          </Button>
          <Button size="sm" onClick={exportDocument} title="Export editable sketch (Ctrl+S)" className="bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200">
            <ArrowDownToLine size={15} /> Export
          </Button>
        </div>
      </div>

      {/* Mobile / tablet: intentional tabbed layout. `rlab-mws` is the marker
          the shared phone layer keys off (labs/shared/mobile-workspace.css). */}
      <div className="rlab-mobile rlab-mws">
        <Tabs value={mobileTab} onValueChange={(v) => setMobileTab(v as MobileTab)}>
          <TabsList aria-label="Lab panels">
            <TabsTrigger value="sketch">Sketch</TabsTrigger>
            <TabsTrigger value="constrain">Constrain</TabsTrigger>
            <TabsTrigger value="inspector">Inspector</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="rlab-mobile-panel">
          {mobileTab === 'sketch' && (
            <div className="rlab-mobile-stack">
              {projectRow}
              <div className="rlab-toolscroll">{toolbar}</div>
              {sketch}
            </div>
          )}
          {mobileTab === 'constrain' && (
            <div className="rlab-mobile-stack">
              {projectRow}
              {browser}
            </div>
          )}
          {mobileTab === 'inspector' && (
            <div className="rlab-mobile-stack">
              {projectRow}
              {inspector}
            </div>
          )}
        </div>
      </div>

      {/* Desktop: fixed-viewport workspace */}
      <div className="rlab-ws-main">
        <aside className="rlab-ws-side rlab-ws-left" aria-label="Geometry and relations">
          <p className="rlab-ws-label">Geometry</p>
          {browser}
        </aside>
        <div className="rlab-ws-stage" aria-label="Sketch plane">
          <div className="rlab-ws-canvas">{sketch}</div>
        </div>
        <aside className="rlab-ws-side rlab-ws-right" aria-label="Inspector">
          <p className="rlab-ws-label">Inspector</p>
          {inspector}
        </aside>
      </div>

{dialog === 'examples' && (
        <LabDialog title="Example sketches" description="Real geometry. Live constraints. Every example is yours to take apart." onClose={() => setDialog(null)} wide>
          <ul className="rlab-examples">
            {examples.map((ex, i) => (
              <li key={ex.id}>
                <button className="rlab-example" data-testid={`example-${ex.id}`} onClick={() => { if (replace(ex.create(), ex.name)) setDialog(null); }}>
                  <R1Index n={i + 1} />
                  <span className="rlab-example-thumb" aria-hidden>
                    <MiniSketch doc={ex.create()} />
                  </span>
                  <span className="rlab-example-text">
                    <span className="rlab-example-title">{ex.name}</span>
                    <span className="rlab-example-desc">{ex.description}</span>
                  </span>
                  <span className="rlab-example-open">Open <Plus size={14} /></span>
                </button>
              </li>
            ))}
          </ul>
          <div className="rlab-dialog-foot">
            <span className="rlab-quiet">Opening a sketch is undoable. Your current work stays in history.</span>
            <Button variant="secondary" size="sm" onClick={() => { replace(emptyDocument(), 'Untitled sketch'); setDialog(null); }}>
              <Plus size={15} /> Start blank
            </Button>
          </div>
        </LabDialog>
      )}

      {dialog === 'import' && (
        <LabDialog title="Open sketch" description="Load a version 1 sketch JSON document. References and constraints are validated before your current sketch is replaced." onClose={() => setDialog(null)}>
          <div className="rlab-import">
            <button onClick={() => file.current?.click()} className="rlab-dropzone">
              <ArrowUpFromLine size={24} aria-hidden />
              <strong>Choose a sketch file</strong>
              <span>.r1cad.json or legacy .datum.json, up to 2 MB</span>
            </button>
            <div className="rlab-or">
              <span aria-hidden /> or paste document JSON <span aria-hidden />
            </div>
            <textarea
              aria-label="Document JSON"
              placeholder={'{ "version": 1, "units": "mm", "entities": [...], "constraints": [...] }'}
              value={json}
              onChange={(e) => setJson(e.target.value)}
              spellCheck={false}
              rows={5}
              className="rlab-textarea"
            />
            <div className="rlab-dialog-foot">
              <span className="rlab-quiet">Everything runs locally in your browser.</span>
              <Button size="sm" disabled={!json.trim()} onClick={() => importText(json)} className="bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200">
                Validate &amp; open <ChevronRight size={15} />
              </Button>
            </div>
          </div>
        </LabDialog>
      )}

      {dialog === 'help' && (
        <LabDialog title="Help and shortcuts" description="Build geometry, select its targets, then add relations. The solver preserves all permanent constraints during every edit." onClose={() => setDialog(null)} wide>
          <div className="rlab-help">
            <div className="rlab-shortcut-grid">
              {SHORTCUTS.map(([label, key]) => (
                <div key={label} className="rlab-shortcut-row">
                  <span>{label}</span>
                  <kbd>{key}</kbd>
                </div>
              ))}
            </div>
            <LabNotice tone="info">
              <strong>Snapping is explicit.</strong> A point snap adds Coincident. An origin snap adds Fixed.
              Both are labeled in the preview and removable in the inspector. Drags do not add constraints.
            </LabNotice>
            <LabNotice tone="info">
              <strong>One document, no hidden locks.</strong> Squares mark defined points, circles mark free
              targets, dashed lines mark construction. Display values are rounded to 3 decimals; inputs and
              exports retain full precision.
            </LabNotice>
            <div className="rlab-dialog-foot">
              <span className="rlab-quiet">Local-first. No account. No remote computation. Adapted from the DATUM constraint sketcher.</span>
              <Button size="sm" onClick={() => setDialog(null)} className="bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200">Back to sketch</Button>
            </div>
          </div>
        </LabDialog>
      )}

      {dimensionDialog && (
        <LabDialog
          title={dimensionDialog.constraint.type === 'radius' ? 'Set the radius.' : 'Set the distance.'}
          description="This value becomes a permanent constraint. Change it any time in the inspector."
          onClose={() => setDimensionDialog(null)}
        >
          <form
            className="rlab-dimform"
            onSubmit={(e) => {
              e.preventDefault();
              const c = dimensionDialog.constraint;
              if (c.type === 'radius' || c.type === 'distance') {
                c.value = dimensionDialog.value.trim() === '' ? NaN : Number(dimensionDialog.value);
                if (commit((d) => d.constraints.push(c))) setDimensionDialog(null);
              }
            }}
          >
            <label className="rlab-field">
              {dimensionDialog.constraint.type === 'radius' ? 'Radius' : 'Distance'}
              <div className="rlab-field-control">
                <input
                  autoFocus
                  aria-label="New dimension value"
                  value={dimensionDialog.value}
                  inputMode="decimal"
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => setDimensionDialog({ ...dimensionDialog, value: e.target.value })}
                  className="rlab-number rlab-number-lg"
                />
                <span className="rlab-field-unit">mm</span>
              </div>
            </label>
            <div className="rlab-dialog-foot">
              <span className="rlab-quiet">
                {dimensionDialog.constraint.type === 'radius'
                  ? 'Must be strictly positive.'
                  : 'Zero is valid and acts as coincidence.'}
              </span>
              <Button type="submit" size="sm" className="bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200">
                <Plus size={15} /> Add constraint
              </Button>
            </div>
          </form>
        </LabDialog>
      )}
    </div>
  );
}
