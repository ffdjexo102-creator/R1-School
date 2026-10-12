'use client';

/**
 * CAD lab state + domain operations. Pure R1 hook: all rendering lives in
 * CadView. Solver, geometry, snapping, persistence and keyboard semantics
 * are preserved from the original workbench; only the chrome is new.
 */
import { useEffect, useRef, useState } from 'react';
import {
  clone,
  emptyDocument,
  references,
  removeEntities,
  targetPosition,
  targets,
  uid,
  type Constraint,
  type Document,
  type Entity,
  type Target,
  type Vec,
} from '@/lib/labs/cad/model';
import { performanceSketch, rectangle } from '@/lib/labs/cad/examples';
import { SketchStore } from '@/lib/labs/cad/store';
import { solve } from '@/lib/labs/cad/solver';
import type { CanvasHandle, Selection, Tool } from './Canvas';

export type CadDialog = 'examples' | 'import' | 'help' | null;
export type ConstraintType = Constraint['type'];

const DOC_KEY = 'r1-cad-document-v1';
const TITLE_KEY = 'r1-cad-title-v1';

export const DRAW_TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'select', label: 'Select', key: 'V' },
  { id: 'line', label: 'Line', key: 'L' },
  { id: 'circle', label: 'Circle', key: 'C' },
  { id: 'point', label: 'Point', key: 'P' },
];

export const CONSTRAIN_TOOLS: { id: ConstraintType; key?: string }[] = [
  { id: 'coincident' },
  { id: 'horizontal', key: 'H' },
  { id: 'vertical' },
  { id: 'parallel' },
  { id: 'perpendicular' },
  { id: 'fixed' },
];

export const DIMENSION_TOOLS: { id: ConstraintType; key: string }[] = [
  { id: 'distance', key: 'D' },
  { id: 'radius', key: 'R' },
];

export const CONSTRAINT_LABELS: Record<ConstraintType, string> = {
  coincident: 'Coincident',
  horizontal: 'Horizontal',
  vertical: 'Vertical',
  parallel: 'Parallel',
  perpendicular: 'Perpendicular',
  distance: 'Distance',
  radius: 'Radius',
  fixed: 'Fixed',
};

function initialStore(): SketchStore {
  try {
    const saved = localStorage.getItem(DOC_KEY);
    if (saved) return new SketchStore(JSON.parse(saved));
  } catch {
    /* A corrupt local recovery copy must not block startup. */
  }
  return new SketchStore(rectangle());
}

function initialName(): string {
  try {
    return (
      localStorage.getItem(TITLE_KEY) ??
      (localStorage.getItem(DOC_KEY) ? 'Recovered sketch' : 'Driven rectangle')
    );
  } catch {
    return 'Driven rectangle';
  }
}

export function useCad() {
  const [store] = useState(initialStore);
  const [, setRevision] = useState(0);
  const [name, setName] = useState(initialName);
  const [tool, setTool] = useState<Tool>('select');
  const [selection, setSelection] = useState<Selection[]>([]);
  const [constraintId, setConstraintId] = useState<string | null>(null);
  const [construction, setConstruction] = useState(false);
  const [snapping, setSnapping] = useState(true);
  const [coords, setCoords] = useState<Vec>({ x: 0, y: 0 });
  const [grid, setGrid] = useState(10);
  const [dialog, setDialog] = useState<CadDialog>(null);
  const [json, setJson] = useState('');
  const [dimensionDialog, setDimensionDialog] = useState<{
    constraint: Constraint;
    value: string;
  } | null>(null);
  const [toast, setToast] = useState('');
  const canvas = useRef<CanvasHandle>(null);
  const file = useRef<HTMLInputElement>(null);

  const doc = store.document;
  const result = store.result;

  function refresh() {
    setRevision((n) => n + 1);
    try {
      localStorage.setItem(DOC_KEY, JSON.stringify(store.document));
    } catch {
      /* JSON export remains available when browser storage is full. */
    }
  }

  function select(s: Selection[]) {
    setSelection(s);
    setConstraintId(null);
  }

  function notice(message: string) {
    store.lastError = { message, conflicts: [], status: 'selection' };
    refresh();
  }

  function commit(fn: (d: Document) => void) {
    const ok = store.transact(fn);
    refresh();
    return ok;
  }

  function fitSoon() {
    requestAnimationFrame(() => requestAnimationFrame(() => canvas.current?.fit()));
  }

  function replace(d: unknown, title?: string) {
    const ok = store.replace(d);
    refresh();
    if (ok) {
      select([]);
      setTool('select');
      if (title) setName(title);
      fitSoon();
    }
    return ok;
  }

  function removeSelection() {
    if (constraintId) {
      commit((d) => {
        d.constraints = d.constraints.filter((c) => c.id !== constraintId);
      });
      setConstraintId(null);
    } else if (selection.length) {
      const ids = selection.map((s) => s.entity);
      commit((d) => Object.assign(d, removeEntities(d, ids)));
      select([]);
    }
  }

  function history(direction: 'undo' | 'redo') {
    store[direction]();
    select([]);
    refresh();
  }

  function setConstructionFlag() {
    if (selection.length) {
      const ids = selection.map((s) => s.entity);
      const all = doc.entities.filter((e) => ids.includes(e.id)).every((e) => e.construction);
      commit((d) => {
        for (const e of d.entities) if (ids.includes(e.id)) e.construction = !all;
      });
    } else {
      setConstruction((v) => !v);
    }
  }

  const selectedEntities = doc.entities.filter((e) => selection.some((s) => s.entity === e.id));

  function pointSelection(): Target[] {
    return selection.flatMap((s) => {
      const e = doc.entities.find((e) => e.id === s.entity);
      return !e ? [] : s.point ? [s as Target] : e.type !== 'line' ? targets(e) : [];
    });
  }

  function addConstraint(type: ConstraintType) {
    const lines = selectedEntities.filter((e) => e.type === 'line');
    const points = pointSelection();
    const circles = selectedEntities.filter((e) => e.type === 'circle');
    const id = uid('c');
    let c: Constraint;
    if (type === 'horizontal' || type === 'vertical') {
      if (lines.length !== 1)
        return notice(
          `Select one line, then choose ${CONSTRAINT_LABELS[type]}. Click its body or an endpoint.`,
        );
      c = { id, type, line: lines[0].id };
    } else if (type === 'parallel' || type === 'perpendicular') {
      if (lines.length !== 2)
        return notice(
          `Select two lines with Shift-click, then choose ${CONSTRAINT_LABELS[type]}. Their lengths must be nonzero.`,
        );
      c = { id, type, a: lines[0].id, b: lines[1].id };
    } else if (type === 'coincident' || type === 'distance') {
      const pp =
        points.length === 2
          ? points
          : lines.length === 1 && selection.length === 1
            ? targets(lines[0])
            : [];
      if (pp.length !== 2)
        return notice(
          `Select two point targets with Shift-click (endpoints, centers, or standalone points)${type === 'distance' ? ', or select one line' : ''}, then choose ${CONSTRAINT_LABELS[type]}.`,
        );
      const a = targetPosition(doc, pp[0]);
      const b = targetPosition(doc, pp[1]);
      c =
        type === 'coincident'
          ? { id, type, a: pp[0], b: pp[1] }
          : { id, type, a: pp[0], b: pp[1], value: Math.hypot(a.x - b.x, a.y - b.y) };
    } else if (type === 'radius') {
      if (circles.length !== 1) return notice('Select one circle, then choose Radius.');
      c = { id, type, circle: circles[0].id, value: circles[0].radius };
    } else {
      const pp = points.length ? points : selectedEntities.flatMap(targets);
      if (!pp.length)
        return notice(
          'Select a point target to fix its coordinates. Selecting a whole line fixes both endpoints.',
        );
      commit((d) => {
        pp.forEach((target) => {
          const p = targetPosition(d, target);
          d.constraints.push({ id: uid('c'), type: 'fixed', target, x: p.x, y: p.y });
        });
      });
      return;
    }
    if (c.type === 'distance' || c.type === 'radius')
      setDimensionDialog({ constraint: c, value: String(c.value) });
    else commit((d) => d.constraints.push(c));
  }

  function editDimension(id: string, value: number) {
    commit((d) => {
      const c = d.constraints.find((c) => c.id === id);
      if (c && (c.type === 'distance' || c.type === 'radius')) c.value = value;
    });
  }

  function editPoint(target: Target, next: Vec) {
    store.beginDrag();
    store.drag([{ target, ...next }]);
    store.endDrag();
    refresh();
  }

  function onCoords(p: Vec, step: number) {
    setCoords((prev) => (prev.x === p.x && prev.y === p.y ? prev : p));
    setGrid((prev) => (prev === step ? prev : step));
  }

  function exportDocument() {
    const blob = new Blob([JSON.stringify(store.document, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'sketch'}.r1cad.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setToast('Editable sketch exported. Geometry and constraints included.');
  }

  function importText(text: string, title = 'Imported sketch') {
    try {
      if (text.length > 2_000_000) throw new Error('File exceeds the 2 MB document limit.');
      const parsed = JSON.parse(text);
      if (replace(parsed, title)) {
        setDialog(null);
        setJson('');
        setToast('Sketch opened. All constraints are active.');
      }
    } catch (e) {
      notice(`Cannot open sketch: ${(e as Error).message}`);
    }
  }

  async function importFile(f: File) {
    if (f.size > 2_000_000) {
      notice('File exceeds the 2 MB document limit.');
      return;
    }
    importText(
      await f.text(),
      f.name.replace(/\.r1cad\.json$|\.datum\.json$|\.json$/i, ''),
    );
  }

  function newSketch() {
    replace(emptyDocument(), 'Untitled sketch');
  }

  function inspectConstraint(id: string) {
    setConstraintId(id);
    setSelection([]);
  }

  // Persist the sketch title alongside the recovered document.
  useEffect(() => {
    try {
      localStorage.setItem(TITLE_KEY, name);
    } catch {
      /* Naming is still available for JSON export. */
    }
  }, [name]);

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(''), 4500);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches('input,textarea,select') || dialog || dimensionDialog)
        return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        history(e.shiftKey ? 'redo' : 'undo');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        history('redo');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        exportDocument();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        select(doc.entities.map((e) => ({ entity: e.id })));
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'escape') {
        setTool('select');
        select([]);
      }
      if (k === 'v') setTool('select');
      if (k === 'l') setTool('line');
      if (k === 'c') setTool('circle');
      if (k === 'p') setTool('point');
      if (k === 'h') addConstraint('horizontal');
      if (k === 'd') addConstraint('distance');
      if (k === 'r') addConstraint('radius');
      if (k === 'f') canvas.current?.fit();
      if (k === 'x') setConstructionFlag();
      if (k === 's') setSnapping((v) => !v);
      if (k === 'delete' || k === 'backspace') {
        e.preventDefault();
        removeSelection();
      }
      if (k === '?') setDialog('help');
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });

  // Headless inspection API for reproducible browser checks.
  useEffect(() => {
    const api = {
      store,
      getDocument: () => clone(store.document),
      getResult: () => ({ ...store.result, document: clone(store.document) }),
      getView: () => canvas.current?.getView(),
      load: (d: unknown) => replace(d),
      fit: () => canvas.current?.fit(),
      solve,
      performanceSketch,
    };
    (window as unknown as { __r1cad: typeof api }).__r1cad = api;
  });

  // Drop selection entries whose entities no longer exist.
  useEffect(() => {
    setSelection((s) => s.filter((q) => doc.entities.some((e) => e.id === q.entity)));
    if (constraintId && !doc.constraints.some((c) => c.id === constraintId))
      setConstraintId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);

  const selectedConstraint = doc.constraints.find((c) => c.id === constraintId);
  const dimensions = doc.constraints.filter((c) => c.type === 'distance' || c.type === 'radius');
  const solverLabel =
    result.status === 'singular'
      ? 'Rank uncertain'
      : result.dof === 0
        ? 'Fully constrained'
        : 'Underconstrained';
  const solverTone: 'warning' | 'success' | 'secondary' =
    result.status === 'singular' ? 'warning' : result.dof === 0 ? 'success' : 'secondary';
  const single = selectedEntities.length === 1 ? selectedEntities[0] : null;
  const status = store.lastError
    ? { label: 'Edit rejected', tone: 'destructive' as const }
    : result.status === 'singular'
      ? { label: 'Solved · rank uncertain', tone: 'warning' as const }
      : { label: 'Solved', tone: 'success' as const };

  function describeConstraint(c: Constraint) {
    return c.type === 'distance' || c.type === 'radius'
      ? `${c.value} mm`
      : c.type === 'fixed'
        ? `${c.x}, ${c.y}`
        : references(c).join(' + ');
  }

  function titleOf(e: Entity) {
    return `${e.type[0].toUpperCase()}${e.type.slice(1)} ${String(doc.entities.filter((q) => q.type === e.type).findIndex((q) => q.id === e.id) + 1).padStart(2, '0')}`;
  }

  return {
    store,
    doc,
    result,
    name,
    tool,
    selection,
    constraintId,
    selectedConstraint,
    selectedEntities,
    single,
    dimensions,
    solverLabel,
    solverTone,
    status,
    construction,
    snapping,
    coords,
    grid,
    dialog,
    json,
    dimensionDialog,
    toast,
    canvas,
    file,
    setName,
    setTool,
    setSnapping,
    setDialog,
    setJson,
    setDimensionDialog,
    setToast,
    select,
    refresh,
    commit,
    replace,
    newSketch,
    removeSelection,
    history,
    setConstructionFlag,
    pointSelection,
    addConstraint,
    editDimension,
    editPoint,
    onCoords,
    exportDocument,
    importText,
    importFile,
    inspectConstraint,
    setConstraintId,
    describeConstraint,
    titleOf,
  };
}

export type CadLab = ReturnType<typeof useCad>;
