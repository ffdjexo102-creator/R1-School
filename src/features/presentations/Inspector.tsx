// ─── R1 Presentation Studio: professional inspector (M2) ─────────────────────
// Every control dispatches through commands. Controls are gated by the
// capability registry — a component never shows properties it lacks.

'use client';

import React, { useRef, useState } from 'react';
import { usePresentationStore } from './store';
import { useStudio } from './Studio';
import { getComponentDef } from '@/lib/presentations/registry';
import { R1_THEMES } from '@/lib/presentations/themes';
import type { Capability } from '@/lib/presentations/registry';
import type { PresentationElement } from '@/lib/presentations/schema';

const FONT_OPTIONS = [
  { label: 'Inter (Sans)', value: 'Inter, system-ui, sans-serif' },
  { label: 'Charter (Serif)', value: 'Charter, Georgia, serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
];

const ANCHOR_OPTIONS = [
  'top-left', 'top-center', 'top-right',
  'middle-left', 'center', 'middle-right',
  'bottom-left', 'bottom-center', 'bottom-right',
];

function Num({ label, value, onChange, min, max, step }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number }) {
  return (
    <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
      <span className="w-16 shrink-0 font-medium">{label}</span>
      <input
        type="number" value={Math.round(value * 100) / 100} min={min} max={max} step={step ?? 1}
        onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(v); }}
        className="r1-number h-8 w-full rounded border border-slate-300 px-2 dark:border-slate-700 dark:bg-slate-900"
      />
    </label>
  );
}

function Str({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
      <span className="w-16 shrink-0 font-medium">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} className="h-8 w-full rounded border border-slate-300 px-2 dark:border-slate-700 dark:bg-slate-900" />
    </label>
  );
}

function Color({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
      <span className="w-16 shrink-0 font-medium">{label}</span>
      <input type="color" value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#111111'} onChange={(e) => onChange(e.target.value)} className="r1-color h-8 w-10" aria-label={label} />
      <input value={value} onChange={(e) => onChange(e.target.value)} className="h-8 w-full rounded border border-slate-300 px-2 dark:border-slate-700 dark:bg-slate-900" />
    </label>
  );
}

function Sel({ label, value, options, onChange }: { label: string; value: string; options: { label: string; value: string }[] | string[]; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
      <span className="w-16 shrink-0 font-medium">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="h-8 w-full rounded border border-slate-300 px-1 dark:border-slate-700 dark:bg-slate-900">
        {options.map((o) => typeof o === 'string'
          ? <option key={o} value={o}>{o}</option>
          : <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const layout = React.useContext(InspectorLayout);
  if (layout === 'bar') {
    // Top contextual bar: each group is a fixed-width column, scrolled
    // horizontally so the canvas keeps its own vertical space.
    return (
      <div className="w-72 shrink-0 border-r border-slate-200 px-3 py-2.5 dark:border-slate-800">
        <h3 className="mb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">{title}</h3>
        <div className="space-y-2">{children}</div>
      </div>
    );
  }
  return (
    <div className="border-b border-slate-200 px-3 py-3 dark:border-slate-800">
      <h3 className="mb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">{title}</h3>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

// ─── Property surface ─────────────────────────────────────────────────────────
// One property component set, two presentations. `InspectorLayout` only changes
// how the existing groups are arranged (right panel vs top contextual bar), so
// no property logic is duplicated when the workspace moves the properties to
// the top of the editor.

export type InspectorLayout = 'panel' | 'bar';
const InspectorLayout = React.createContext<InspectorLayout>('panel');

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

// ─── Run-level text editor ───────────────────────────────────────────────────

function RunEditor({ el, slideId }: { el: PresentationElement; slideId: string }) {
  const { dispatch } = usePresentationStore();
  const [sel, setSel] = useState<{ p: number; r: number } | null>(null);
  const text = el.text;
  if (!text) return null;
  const run = sel ? text.paragraphs[sel.p]?.runs[sel.r] : undefined;

  const commitText = (updater: (t: NonNullable<PresentationElement['text']>) => void) => {
    const next = clone(text);
    updater(next);
    dispatch({ type: 'update_text', label: 'Edit text', payload: { slideId, elementId: el.id, text: next } });
  };

  return (
    <div className="space-y-2">
      {text.paragraphs.map((p, pi) => (
        <div key={pi} className="rounded border border-slate-200 p-1.5 dark:border-slate-700">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500">¶ {pi + 1}</span>
            <span className="flex gap-1">
              <button
                className="rounded border border-slate-300 px-1.5 py-0.5 text-[11px] dark:border-slate-700"
                title="Add run after last"
                onClick={() => commitText((t) => { t.paragraphs[pi].runs.push({ text: 'new', weight: 'normal', italic: false, underline: false }); })}
              >+ run</button>
              <button
                className="rounded border border-slate-300 px-1.5 py-0.5 text-[11px] dark:border-slate-700"
                title="Paragraph spacing (px after)"
                onClick={() => {
                  const v = prompt('Space after this paragraph (px, 0–200):', String(p.spaceAfter ?? 0));
                  if (v === null) return;
                  const n = Math.max(0, Math.min(200, Number(v) || 0));
                  commitText((t) => { t.paragraphs[pi].spaceAfter = n; });
                }}
              >¶-gap: {p.spaceAfter ?? 0}</button>
            </span>
          </div>
          <div className="flex flex-wrap gap-1">
            {p.runs.map((r, ri) => (
              <button
                key={ri}
                onClick={() => setSel({ p: pi, r: ri })}
                className={`max-w-full truncate rounded border px-1.5 py-0.5 text-[11px] ${sel?.p === pi && sel?.r === ri ? 'border-slate-900 bg-slate-100 dark:border-slate-100 dark:bg-slate-800' : 'border-slate-300 dark:border-slate-700'}`}
                style={{ fontWeight: r.weight === 'bold' ? 700 : 400, fontStyle: r.italic ? 'italic' : 'normal', color: r.color }}
                title="Select run to format"
              >
                {r.text.slice(0, 24) || '(empty)'}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="flex gap-1.5">
        <button
          className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700"
          onClick={() => commitText((t) => { t.paragraphs.push({ id: '', runs: [{ text: 'New paragraph', weight: 'normal', italic: false, underline: false }] }); })}
        >+ Paragraph</button>
        {text.paragraphs.length > 1 && (
          <button
            className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700"
            onClick={() => commitText((t) => { t.paragraphs.pop(); })}
          >− Paragraph</button>
        )}
      </div>
      {run && sel && (
        <div className="space-y-2 rounded bg-slate-50 p-2 dark:bg-slate-800/50">
          <label className="block text-xs text-slate-600 dark:text-slate-300">
            <span className="mb-1 block font-medium">Run text</span>
            <textarea
              value={run.text}
              rows={2}
              onChange={(e) => {
                const v = e.target.value;
                const next = clone(text);
                next.paragraphs[sel.p].runs[sel.r].text = v;
                dispatch({ type: 'update_text', label: 'Edit run text', payload: { slideId, elementId: el.id, text: next } });
              }}
              className="w-full rounded border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-900"
            />
          </label>
          <div className="flex gap-1.5">
            <button
              className={`rounded border px-2 py-1 text-xs font-bold ${run.weight === 'bold' ? 'border-slate-900 bg-slate-200 dark:border-slate-100' : 'border-slate-300 dark:border-slate-700'}`}
              onClick={() => dispatch({ type: 'update_run', label: 'Run weight', payload: { slideId, elementId: el.id, paragraph: sel.p, run: sel.r, patch: { weight: run.weight === 'bold' ? 'normal' : 'bold' } } })}
            >B</button>
            <button
              className={`rounded border px-2 py-1 text-xs italic ${run.italic ? 'border-slate-900 bg-slate-200 dark:border-slate-100' : 'border-slate-300 dark:border-slate-700'}`}
              onClick={() => dispatch({ type: 'update_run', label: 'Run italic', payload: { slideId, elementId: el.id, paragraph: sel.p, run: sel.r, patch: { italic: !run.italic } } })}
            >I</button>
            <button
              className={`rounded border px-2 py-1 text-xs underline ${run.underline ? 'border-slate-900 bg-slate-200 dark:border-slate-100' : 'border-slate-300 dark:border-slate-700'}`}
              onClick={() => dispatch({ type: 'update_run', label: 'Run underline', payload: { slideId, elementId: el.id, paragraph: sel.p, run: sel.r, patch: { underline: !run.underline } } })}
            >U</button>
            <input
              type="color" value={/^#[0-9a-fA-F]{6}$/.test(run.color ?? '') ? run.color! : '#111111'}
              onChange={(e) => dispatch({ type: 'update_run', label: 'Run color', payload: { slideId, elementId: el.id, paragraph: sel.p, run: sel.r, patch: { color: e.target.value } } })}
              className="r1-color h-8 w-10" title="Run color" aria-label="Run color"
            />
            <input
              type="number" value={run.fontSize ?? ''} min={1} max={800} placeholder="size"
              onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v > 0) dispatch({ type: 'update_run', label: 'Run size', payload: { slideId, elementId: el.id, paragraph: sel.p, run: sel.r, patch: { fontSize: v } } }); }}
              className="r1-number h-8 w-16 rounded border border-slate-300 px-1 dark:border-slate-700 dark:bg-slate-900" title="Run font size" aria-label="Run font size"
            />
            {text.paragraphs[sel.p].runs.length > 1 && (
              <button
                className="rounded border border-red-300 px-2 py-1 text-xs text-red-600"
                onClick={() => commitText((t) => { t.paragraphs[sel.p].runs.splice(sel.r, 1); setSel(null); })}
              >Delete run</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Structured data editors ─────────────────────────────────────────────────

function ChartEditor({ el, slideId }: { el: PresentationElement; slideId: string }) {
  const { dispatch } = usePresentationStore();
  const data = el.chartData ?? { labels: [], series: [] };
  const [labels, setLabels] = useState(data.labels.join(', '));
  const [values, setValues] = useState((data.series[0]?.values ?? []).join(', '));
  const [name, setName] = useState(data.series[0]?.name ?? 'Series');
  return (
    <div className="space-y-2">
      <Str label="Labels" value={labels} onChange={setLabels} />
      <Str label="Series" value={name} onChange={setName} />
      <Str label="Values" value={values} onChange={setValues} />
      <button
        className="rounded bg-slate-900 px-2 py-1 text-xs text-white dark:bg-slate-100 dark:text-slate-900"
        onClick={() => {
          const ls = labels.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 24);
          const vs = values.split(',').map((s) => Number(s.trim())).filter((n) => Number.isFinite(n)).slice(0, 24);
          if (ls.length === 0 || vs.length === 0 || ls.length !== vs.length) {
            alert('Labels and values must be non-empty and the same length.');
            return;
          }
          dispatch({ type: 'update_data', label: 'Edit chart data', payload: { slideId, elementId: el.id, field: 'chartData', value: { labels: ls, series: [{ name: name || 'Series', values: vs }] } } });
        }}
      >Apply chart data</button>
      <p className="text-[11px] text-slate-400">Comma-separated. Lengths must match; validated before commit.</p>
    </div>
  );
}

function TableEditor({ el, slideId }: { el: PresentationElement; slideId: string }) {
  const { dispatch } = usePresentationStore();
  const data = el.tableData ?? { headers: [], rows: [] };
  const [headers, setHeaders] = useState(data.headers.join(' | '));
  const [rows, setRows] = useState(data.rows.map((r) => r.join(' | ')).join('\n'));
  return (
    <div className="space-y-2">
      <Str label="Headers" value={headers} onChange={setHeaders} />
      <label className="block text-xs text-slate-600 dark:text-slate-300">
        <span className="mb-1 block font-medium">Rows (one per line, cells split by |)</span>
        <textarea value={rows} rows={4} onChange={(e) => setRows(e.target.value)} className="w-full rounded border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-900" />
      </label>
      <button
        className="rounded bg-slate-900 px-2 py-1 text-xs text-white dark:bg-slate-100 dark:text-slate-900"
        onClick={() => {
          const hs = headers.split('|').map((s) => s.trim()).slice(0, 12);
          const rs = rows.split('\n').map((l) => l.split('|').map((s) => s.trim())).filter((r) => r.some((c) => c)).slice(0, 30);
          dispatch({ type: 'update_data', label: 'Edit table', payload: { slideId, elementId: el.id, field: 'tableData', value: { headers: hs, rows: rs } } });
        }}
      >Apply table</button>
    </div>
  );
}

function TimelineEditor({ el, slideId }: { el: PresentationElement; slideId: string }) {
  const { dispatch } = usePresentationStore();
  const data = el.timelineData ?? { title: '', events: [] };
  const set = (value: typeof data) => dispatch({ type: 'update_data', label: 'Edit timeline', payload: { slideId, elementId: el.id, field: 'timelineData', value } });
  return (
    <div className="space-y-2">
      <Str label="Title" value={data.title} onChange={(v) => set({ ...data, title: v })} />
      {data.events.map((e, i) => (
        <div key={e.id} className="space-y-1 rounded border border-slate-200 p-1.5 dark:border-slate-700">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500">Event {i + 1}</span>
            <span className="flex gap-1">
              <button className="px-1 text-[11px]" disabled={i === 0} title="Move earlier" onClick={() => { const ev = [...data.events]; const [m] = ev.splice(i, 1); ev.splice(i - 1, 0, m); set({ ...data, events: ev }); }}>↑</button>
              <button className="px-1 text-[11px]" disabled={i === data.events.length - 1} title="Move later" onClick={() => { const ev = [...data.events]; const [m] = ev.splice(i, 1); ev.splice(i + 1, 0, m); set({ ...data, events: ev }); }}>↓</button>
              <button className="px-1 text-[11px] text-red-600" title="Remove event" onClick={() => set({ ...data, events: data.events.filter((x) => x.id !== e.id) })}>✕</button>
            </span>
          </div>
          <Str label="Label" value={e.label} onChange={(v) => set({ ...data, events: data.events.map((x) => x.id === e.id ? { ...x, label: v } : x) })} />
          <Str label="Date" value={e.date} onChange={(v) => set({ ...data, events: data.events.map((x) => x.id === e.id ? { ...x, date: v } : x) })} />
        </div>
      ))}
      <button
        className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700"
        onClick={() => set({ ...data, events: [...data.events, { id: `e-${Date.now().toString(36)}`, label: 'New event', date: '', description: '' }] })}
      >+ Event</button>
    </div>
  );
}

function DiagramEditor({ el, slideId }: { el: PresentationElement; slideId: string }) {
  const { dispatch } = usePresentationStore();
  const data = el.diagramData ?? { title: '', nodes: [], edges: [] };
  const set = (value: typeof data) => dispatch({ type: 'update_data', label: 'Edit diagram', payload: { slideId, elementId: el.id, field: 'diagramData', value } });
  return (
    <div className="space-y-2">
      <Str label="Title" value={data.title} onChange={(v) => set({ ...data, title: v })} />
      {data.nodes.map((n) => (
        <div key={n.id} className="flex items-center gap-1.5">
          <input
            value={n.label} onChange={(e) => set({ ...data, nodes: data.nodes.map((x) => x.id === n.id ? { ...x, label: e.target.value } : x) })}
            className="h-8 w-full rounded border border-slate-300 px-2 text-xs dark:border-slate-700 dark:bg-slate-900" aria-label="Node label"
          />
          <button className="px-1 text-[11px] text-red-600" title="Remove node" onClick={() => set({ ...data, nodes: data.nodes.filter((x) => x.id !== n.id), edges: data.edges.filter((e) => e.from !== n.id && e.to !== n.id) })}>✕</button>
        </div>
      ))}
      <button
        className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700"
        onClick={() => set({ ...data, nodes: [...data.nodes, { id: `n-${Date.now().toString(36)}`, label: 'Node' }] })}
      >+ Node</button>
      <div className="flex gap-1.5">
        <select id="diag-from" className="h-8 w-full rounded border border-slate-300 text-xs dark:border-slate-700 dark:bg-slate-900" aria-label="Edge from">
          {data.nodes.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
        </select>
        <select id="diag-to" className="h-8 w-full rounded border border-slate-300 text-xs dark:border-slate-700 dark:bg-slate-900" aria-label="Edge to">
          {data.nodes.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
        </select>
        <button
          className="shrink-0 rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700"
          onClick={() => {
            const from = (document.getElementById('diag-from') as HTMLSelectElement | null)?.value;
            const to = (document.getElementById('diag-to') as HTMLSelectElement | null)?.value;
            if (!from || !to || from === to) { alert('Pick two different nodes.'); return; }
            set({ ...data, edges: [...data.edges, { id: `e-${Date.now().toString(36)}`, from, to, label: '' }] });
          }}
        >Link</button>
      </div>
      {data.edges.length > 0 && (
        <ul className="space-y-1">
          {data.edges.map((e) => (
            <li key={e.id} className="flex items-center justify-between text-[11px] text-slate-500">
              <span>{data.nodes.find((n) => n.id === e.from)?.label ?? '?'} → {data.nodes.find((n) => n.id === e.to)?.label ?? '?'}</span>
              <button className="text-red-600" onClick={() => set({ ...data, edges: data.edges.filter((x) => x.id !== e.id) })}>✕</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ─── Main inspector ──────────────────────────────────────────────────────────

/**
 * The property groups themselves, with no wrapper element, so the same groups
 * can be laid out either as a vertical panel or as a horizontal ribbon.
 */
function InspectorPanels() {
  const { doc, selection, dispatch } = usePresentationStore();
  const studio = useStudio();
  const replaceInput = useRef<HTMLInputElement>(null);
  const layout = React.useContext(InspectorLayout);
  const slide = doc.slides.find((s) => s.id === selection.slideId) ?? null;
  const els = (slide?.elements ?? []).filter((e) => selection.elementIds.includes(e.id));

  if (!slide) {
    return layout === 'bar'
      ? <div className="w-72 shrink-0 border-r border-slate-200 px-3 py-2.5 text-sm text-slate-500 dark:border-slate-800">No slide selected.</div>
      : <div className="p-4 text-sm text-slate-500">No slide selected.</div>;
  }

  if (els.length > 1) {
    const groupable = els.filter((e) => !e.groupId);
    return (
      <>
        <Section title={`${els.length} elements`}>
          <div className="flex flex-wrap gap-1.5">
            {(['left', 'center-h', 'right', 'top', 'center-v', 'bottom'] as const).map((op) => (
              <button key={op} title={`Align ${op} (selection-relative)`} onClick={() => dispatch({ type: 'align', label: `Align ${op}`, payload: { slideId: slide.id, elementIds: els.map((e) => e.id), op } })} className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">{op}</button>
            ))}
            <button title="Align to slide left" onClick={() => dispatch({ type: 'move_element', label: 'Align to slide', payload: { slideId: slide.id, moves: Object.fromEntries(els.filter((e) => !e.locked).map((e) => [e.id, { x: 0, y: e.y }])) } })} className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">slide◀</button>
            <button title="Center on slide" onClick={() => dispatch({ type: 'move_element', label: 'Center on slide', payload: { slideId: slide.id, moves: Object.fromEntries(els.filter((e) => !e.locked).map((e) => [e.id, { x: Math.round(640 - e.w / 2), y: Math.round(360 - e.h / 2) }])) } })} className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">slide◎</button>
            <button title="Distribute horizontally" onClick={() => dispatch({ type: 'distribute', label: 'Distribute horizontally', payload: { slideId: slide.id, elementIds: els.map((e) => e.id), orientation: 'horizontal' } })} className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">distribute H</button>
            <button title="Distribute vertically" onClick={() => dispatch({ type: 'distribute', label: 'Distribute vertically', payload: { slideId: slide.id, elementIds: els.map((e) => e.id), orientation: 'vertical' } })} className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">distribute V</button>
            <button title="Stack horizontally" onClick={() => dispatch({ type: 'stack', label: 'Stack horizontally', payload: { slideId: slide.id, elementIds: els.map((e) => e.id), direction: 'row', gap: 16, align: 'start' } })} className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">stack →</button>
            <button title="Stack vertically" onClick={() => dispatch({ type: 'stack', label: 'Stack vertically', payload: { slideId: slide.id, elementIds: els.map((e) => e.id), direction: 'column', gap: 16, align: 'start' } })} className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">stack ↓</button>
            {groupable.length >= 2 && (
              <button title="Group (Ctrl+G)" onClick={() => dispatch({ type: 'group', label: `Group ${groupable.length} elements`, payload: { slideId: slide.id, elementIds: groupable.map((e) => e.id) } })} className="rounded bg-slate-900 px-2 py-1 text-xs text-white dark:bg-slate-100 dark:text-slate-900">Group</button>
            )}
          </div>
        </Section>
        <Section title="State">
          <div className="flex flex-wrap gap-1.5">
            <button title="Lock" onClick={() => dispatch({ type: 'set_lock', label: 'Lock', payload: { slideId: slide.id, elementIds: els.map((e) => e.id), locked: true } })} className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">Lock</button>
            <button title="Hide" onClick={() => dispatch({ type: 'set_hidden', label: 'Hide', payload: { slideId: slide.id, elementIds: els.map((e) => e.id), hidden: true } })} className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">Hide</button>
            <button title="Delete" onClick={() => dispatch({ type: 'remove_element', label: `Delete ${els.length} elements`, payload: { slideId: slide.id, elementIds: els.map((e) => e.id) } })} className="rounded border border-red-300 px-2 py-1 text-xs text-red-600">Delete</button>
          </div>
        </Section>
      </>
    );
  }

  if (els.length === 0) {
    return (
      <>
        <Section title="Slide">
          <Str label="Name" value={slide.name} onChange={(v) => dispatch({ type: 'rename_slide', label: 'Rename slide', payload: { slideId: slide.id, name: v } })} />
          <Color label="Fill" value={slide.background?.fill ?? '#ffffff'} onChange={(v) => dispatch({ type: 'set_slide_background', label: 'Slide background', payload: { slideId: slide.id, fill: v } })} />
          <Sel
            label="Transition"
            value={slide.transition ?? 'fade'}
            options={['none', 'fade', 'slide']}
            onChange={(v) => dispatch({ type: 'set_slide_transition', label: 'Slide transition', payload: { slideId: slide.id, transition: v } })}
          />
          <Num label="Duration" value={slide.transitionDuration ?? 0.4} min={0} max={10} step={0.1} onChange={(v) => dispatch({ type: 'set_slide_transition', label: 'Transition duration', payload: { slideId: slide.id, transition: slide.transition ?? 'fade', duration: v } })} />
          <Sel
            label="Build"
            value={slide.buildMode ?? 'auto'}
            options={['auto', 'manual']}
            onChange={(v) => dispatch({ type: 'set_slide_build_mode', label: 'Slide build', payload: { slideId: slide.id, mode: v } })}
          />
          <p className="text-[11px] leading-snug text-slate-500">
            {slide.buildMode === 'manual'
              ? 'Entrance animations are revealed one per click while presenting.'
              : 'Entrance animations play together when the slide appears.'}
          </p>
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span className="w-16 shrink-0 font-medium">Notes</span>
            <textarea value={slide.notes} onChange={(e) => dispatch({ type: 'set_slide_notes', label: 'Slide notes', payload: { slideId: slide.id, notes: e.target.value } })} rows={3} className="w-full rounded border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-900" />
          </label>
          <button onClick={() => dispatch({ type: 'toggle_slide_hidden', label: slide.hidden ? 'Show slide' : 'Hide slide', payload: { slideId: slide.id, hidden: !slide.hidden } })} className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">
            {slide.hidden ? 'Show slide' : 'Hide slide'}
          </button>
        </Section>
        <Section title="Theme">
          <div className="grid grid-cols-2 gap-1.5">
            {R1_THEMES.map((t) => (
              <button
                key={t.name}
                title={`Apply ${t.name} (explicit overrides preserved)`}
                onClick={() => { if (confirm(`Apply "${t.name}"? Elements you styled explicitly are preserved.`)) dispatch({ type: 'apply_theme', label: `Apply theme ${t.name}`, payload: { theme: t.name } }); }}
                className={`rounded border p-2 text-left text-xs ${doc.theme?.name === t.name ? 'border-slate-900 ring-1 ring-slate-900 dark:border-slate-100' : 'border-slate-300 dark:border-slate-700'}`}
              >
                <span className="mb-1 flex gap-1" aria-hidden="true">
                  {[t.slideBackground, t.surfaceColor, t.accentColor, t.textColor].map((c) => (
                    <span key={c} className="h-4 w-4 rounded-sm border border-black/10" style={{ background: c }} />
                  ))}
                </span>
                <span className="font-semibold">{t.name}</span>
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-400">Theme recolors untouched elements only — your explicit styles survive.</p>
        </Section>
        <Section title="Document">
          <Str label="Title" value={doc.title} onChange={(v) => dispatch({ type: 'update_title', label: 'Rename presentation', payload: { title: v } })} />
          <p className="text-xs text-slate-500">{doc.slides.length} slide(s) · {doc.slides.reduce((n, s) => n + s.elements.length, 0)} elements</p>
        </Section>
      </>
    );
  }

  const el = els[0];
  const def = getComponentDef(el.kind);
  const caps = new Set<Capability>(def.capabilities);
  const can = (c: Capability) => caps.has(c);
  const firstRun = el.text?.paragraphs[0]?.runs[0];
  const shadow = el.appearance?.shadow;
  const aspectLocked = (el.constraints?.aspectRatio ?? 0) > 0;

  return (
    <>
      <Section title={`${def.label} · ${el.id.slice(0, 12)}`}>
        <Num label="X" value={el.x} onChange={(v) => dispatch({ type: 'move_element', label: 'Move (inspector)', payload: { slideId: slide.id, moves: { [el.id]: { x: v, y: el.y } } } })} />
        <Num label="Y" value={el.y} onChange={(v) => dispatch({ type: 'move_element', label: 'Move (inspector)', payload: { slideId: slide.id, moves: { [el.id]: { x: el.x, y: v } } } })} />
        <Num label="Width" value={el.w} min={1} onChange={(v) => dispatch({ type: 'resize_element', label: 'Resize (inspector)', payload: { slideId: slide.id, elementId: el.id, w: Math.max(1, v), h: el.h } })} />
        <Num label="Height" value={el.h} min={1} onChange={(v) => dispatch({ type: 'resize_element', label: 'Resize (inspector)', payload: { slideId: slide.id, elementId: el.id, w: el.w, h: Math.max(1, v) } })} />
        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <input
            type="checkbox" checked={aspectLocked}
            onChange={(e) => dispatch({
              type: 'update_constraints', label: e.target.checked ? 'Lock aspect' : 'Unlock aspect',
              payload: { slideId: slide.id, elementId: el.id, constraints: e.target.checked ? { aspectRatio: Math.round((el.w / Math.max(1, el.h)) * 1000) / 1000 } : { aspectRatio: null } },
            })}
            className="r1-check"
          />
          <span>Lock aspect ratio{aspectLocked && el.constraints?.aspectRatio ? ` (${el.constraints.aspectRatio}:1)` : ''}</span>
        </label>
      </Section>

      <Section title="Transform">
        {can('rotate') && <Num label="Rotation" value={el.rotation ?? 0} min={-180} max={180} onChange={(v) => dispatch({ type: 'rotate_element', label: 'Rotate (inspector)', payload: { slideId: slide.id, elementId: el.id, rotation: v } })} />}
        <Num label="Opacity %" value={Math.round((el.appearance?.opacity ?? 1) * 100)} min={0} max={100} onChange={(v) => dispatch({ type: 'update_appearance', label: 'Opacity', payload: { slideId: slide.id, elementIds: [el.id], appearance: { opacity: v / 100 } } })} />
      </Section>

      {(can('fill') || can('stroke') || can('color')) && (
        <Section title="Appearance">
          {(can('fill') || can('color')) && <Color label="Fill" value={String(el.appearance?.fill ?? '#e5e7eb')} onChange={(v) => dispatch({ type: 'update_appearance', label: 'Fill', payload: { slideId: slide.id, elementIds: [el.id], appearance: { fill: v } } })} />}
          {can('stroke') && (
            <>
              <Color label="Stroke" value={String(el.appearance?.stroke ?? '#374151')} onChange={(v) => dispatch({ type: 'update_appearance', label: 'Stroke', payload: { slideId: slide.id, elementIds: [el.id], appearance: { stroke: v } } })} />
              <Num label="Width" value={el.appearance?.strokeWidth ?? 0} min={0} max={40} onChange={(v) => dispatch({ type: 'update_appearance', label: 'Stroke width', payload: { slideId: slide.id, elementIds: [el.id], appearance: { strokeWidth: v } } })} />
            </>
          )}
          <Num label="Radius" value={el.appearance?.radius ?? 0} min={0} max={400} onChange={(v) => dispatch({ type: 'update_appearance', label: 'Radius', payload: { slideId: slide.id, elementIds: [el.id], appearance: { radius: v } } })} />
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox" checked={shadow?.enabled ?? false}
              onChange={(e) => dispatch({ type: 'update_appearance', label: 'Shadow', payload: { slideId: slide.id, elementIds: [el.id], appearance: { shadow: { ...(shadow ?? {}), enabled: e.target.checked } } } })}
              className="r1-check"
            />
            <span>Shadow</span>
          </label>
          {shadow?.enabled && (
            <>
              <Num label="Blur" value={shadow.blur ?? 8} min={0} max={100} onChange={(v) => dispatch({ type: 'update_appearance', label: 'Shadow blur', payload: { slideId: slide.id, elementIds: [el.id], appearance: { shadow: { ...shadow, blur: v } } } })} />
              <Num label="Offset X" value={shadow.offsetX ?? 0} min={-100} max={100} onChange={(v) => dispatch({ type: 'update_appearance', label: 'Shadow offset', payload: { slideId: slide.id, elementIds: [el.id], appearance: { shadow: { ...shadow, offsetX: v } } } })} />
              <Num label="Offset Y" value={shadow.offsetY ?? 2} min={-100} max={100} onChange={(v) => dispatch({ type: 'update_appearance', label: 'Shadow offset', payload: { slideId: slide.id, elementIds: [el.id], appearance: { shadow: { ...shadow, offsetY: v } } } })} />
              <Color label="Color" value={String(shadow.color ?? '#000000')} onChange={(v) => dispatch({ type: 'update_appearance', label: 'Shadow color', payload: { slideId: slide.id, elementIds: [el.id], appearance: { shadow: { ...shadow, color: v } } } })} />
            </>
          )}
        </Section>
      )}

      {can('typography') && firstRun && (
        <Section title="Typography">
          <Sel label="Font" value={firstRun.fontFamily ?? ''} options={[{ label: 'Theme default', value: '' }, ...FONT_OPTIONS]} onChange={(v) => {
            const text = clone(el.text);
            text?.paragraphs.forEach((p) => p.runs.forEach((r) => { r.fontFamily = v || undefined; }));
            dispatch({ type: 'update_text', label: 'Font family', payload: { slideId: slide.id, elementId: el.id, text } });
          }} />
          <Num label="Size" value={firstRun.fontSize ?? 20} min={1} max={800} onChange={(v) => {
            const text = clone(el.text);
            text?.paragraphs.forEach((p) => p.runs.forEach((r) => { r.fontSize = v; }));
            dispatch({ type: 'update_text', label: 'Font size', payload: { slideId: slide.id, elementId: el.id, text } });
          }} />
          <Color label="Color" value={firstRun.color ?? '#111111'} onChange={(v) => {
            const text = clone(el.text);
            text?.paragraphs.forEach((p) => p.runs.forEach((r) => { r.color = v; }));
            dispatch({ type: 'update_text', label: 'Text color', payload: { slideId: slide.id, elementId: el.id, text } });
          }} />
          <div className="flex gap-1.5">
            <button title="Bold" onClick={() => {
              const text = clone(el.text);
              const all = text?.paragraphs.every((p) => p.runs.every((r) => r.weight === 'bold'));
              text?.paragraphs.forEach((p) => p.runs.forEach((r) => { r.weight = all ? 'normal' : 'bold'; }));
              dispatch({ type: 'update_text', label: 'Font weight', payload: { slideId: slide.id, elementId: el.id, text } });
            }} className="rounded border border-slate-300 px-2 py-1 text-xs font-bold dark:border-slate-700">B</button>
            <button title="Italic" onClick={() => {
              const text = clone(el.text);
              text?.paragraphs.forEach((p) => p.runs.forEach((r) => { r.italic = !r.italic; }));
              dispatch({ type: 'update_text', label: 'Italic', payload: { slideId: slide.id, elementId: el.id, text } });
            }} className="rounded border border-slate-300 px-2 py-1 text-xs italic dark:border-slate-700">I</button>
            <button title="Underline" onClick={() => {
              const text = clone(el.text);
              text?.paragraphs.forEach((p) => p.runs.forEach((r) => { r.underline = !r.underline; }));
              dispatch({ type: 'update_text', label: 'Underline', payload: { slideId: slide.id, elementId: el.id, text } });
            }} className="rounded border border-slate-300 px-2 py-1 text-xs underline dark:border-slate-700">U</button>
            {(['start', 'center', 'end', 'justify'] as const).map((a) => (
              <button key={a} title={`Align ${a}`} onClick={() => {
                const text = clone(el.text);
                if (text) text.alignment = a;
                dispatch({ type: 'update_text', label: 'Alignment', payload: { slideId: slide.id, elementId: el.id, text } });
              }} className={`rounded border px-2 py-1 text-xs ${el.text?.alignment === a ? 'border-slate-900 bg-slate-100 dark:border-slate-100 dark:bg-slate-800' : 'border-slate-300 dark:border-slate-700'}`}>
                {a === 'start' ? 'Left' : a === 'end' ? 'Right' : a === 'center' ? 'Center' : 'Justify'}
              </button>
            ))}
          </div>
          <Num label="Line ht" value={el.text?.lineHeight ?? 1.2} min={0.5} max={2.5} step={0.1} onChange={(v) => {
            const text = clone(el.text);
            if (text) text.lineHeight = v;
            dispatch({ type: 'update_text', label: 'Line height', payload: { slideId: slide.id, elementId: el.id, text } });
          }} />
          <Num label="Spacing" value={el.text?.letterSpacing ?? 0} min={-5} max={20} step={0.5} onChange={(v) => {
            const text = clone(el.text);
            if (text) text.letterSpacing = v;
            dispatch({ type: 'update_text', label: 'Letter spacing', payload: { slideId: slide.id, elementId: el.id, text } });
          }} />
        </Section>
      )}

      {can('typography') && el.text && (
        <Section title="Rich text (runs)">
          <RunEditor el={el} slideId={slide.id} />
        </Section>
      )}

      {(el.kind === 'image' || el.kind === 'image-slot') && (
        <Section title="Image">
          <Sel label="Fit" value={el.fit ?? el.imageSlot?.fit ?? 'fill'} options={['fill', 'fit']} onChange={(v) => dispatch({ type: 'set_crop', label: 'Image fit', payload: { slideId: slide.id, elementId: el.id, fit: v } })} />
          <Num label="Focal X" value={Math.round((el.focalX ?? 0.5) * 100)} min={0} max={100} onChange={(v) => dispatch({ type: 'set_crop', label: 'Focal point', payload: { slideId: slide.id, elementId: el.id, focalX: v / 100 } })} />
          <Num label="Focal Y" value={Math.round((el.focalY ?? 0.5) * 100)} min={0} max={100} onChange={(v) => dispatch({ type: 'set_crop', label: 'Focal point', payload: { slideId: slide.id, elementId: el.id, focalY: v / 100 } })} />
          <p className="text-[11px] text-slate-400">{el.crop ? 'Cropped — adjust on canvas or reset.' : 'Double-click the image to crop on canvas.'}</p>
          <div className="flex flex-wrap gap-1.5">
            <button onClick={() => studio.setCropId(el.id)} className="rounded bg-slate-900 px-2 py-1 text-xs text-white dark:bg-slate-100 dark:text-slate-900">Crop on canvas</button>
            {el.crop && <button onClick={() => dispatch({ type: 'set_crop', label: 'Reset crop', payload: { slideId: slide.id, elementId: el.id, crop: null } })} className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">Reset crop</button>}
            <button onClick={() => replaceInput.current?.click()} className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">Replace…</button>
            <input ref={replaceInput} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void studio.uploadFor({ kind: 'replace', elementId: el.id }, f); e.target.value = ''; }} />
          </div>
          {el.kind === 'image-slot' && (
            <Str label="Subject" value={el.imageSlot?.subject ?? ''} onChange={(v) => dispatch({ type: 'update_slot', label: 'Slot subject', payload: { slideId: slide.id, elementId: el.id, subject: v } })} />
          )}
        </Section>
      )}

      {can('chart-data') && (
        <Section title="Chart data">
          <ChartEditor el={el} slideId={slide.id} />
        </Section>
      )}
      {can('table-data') && (
        <Section title="Table">
          <TableEditor el={el} slideId={slide.id} />
        </Section>
      )}
      {can('timeline-data') && (
        <Section title="Timeline">
          <TimelineEditor el={el} slideId={slide.id} />
        </Section>
      )}
      {can('diagram-data') && (
        <Section title="Diagram">
          <DiagramEditor el={el} slideId={slide.id} />
        </Section>
      )}

      <Section title="Layout & constraints">
        <Sel label="Anchor" value={el.constraints?.anchor ?? 'top-left'} options={ANCHOR_OPTIONS} onChange={(v) => dispatch({ type: 'update_constraints', label: 'Anchor', payload: { slideId: slide.id, elementId: el.id, constraints: { anchor: v } } })} />
        <Num label="Min W" value={el.constraints?.minWidth ?? 0} min={0} onChange={(v) => dispatch({ type: 'update_constraints', label: 'Min width', payload: { slideId: slide.id, elementId: el.id, constraints: { minWidth: v > 0 ? v : null } } })} />
        <Num label="Max W" value={el.constraints?.maxWidth ?? 0} min={0} onChange={(v) => dispatch({ type: 'update_constraints', label: 'Max width', payload: { slideId: slide.id, elementId: el.id, constraints: { maxWidth: v > 0 ? v : null } } })} />
        <Num label="Min H" value={el.constraints?.minHeight ?? 0} min={0} onChange={(v) => dispatch({ type: 'update_constraints', label: 'Min height', payload: { slideId: slide.id, elementId: el.id, constraints: { minHeight: v > 0 ? v : null } } })} />
        <Num label="Max H" value={el.constraints?.maxHeight ?? 0} min={0} onChange={(v) => dispatch({ type: 'update_constraints', label: 'Max height', payload: { slideId: slide.id, elementId: el.id, constraints: { maxHeight: v > 0 ? v : null } } })} />
      </Section>

      <Section title="Motion">
        <Sel
          label="Entrance" value={el.animation?.entrance?.type ?? 'none'}
          options={['none', 'fade', 'slide-up', 'slide-left', 'zoom', 'wipe']}
          onChange={(v) => {
            const animation = { ...(el.animation ?? {}) } as Record<string, unknown>;
            if (v === 'none') delete animation.entrance;
            else animation.entrance = { type: v, duration: (el.animation?.entrance?.duration ?? 0.4), delay: (el.animation?.entrance?.delay ?? 0), easing: 'ease-out' };
            dispatch({ type: 'set_animation', label: 'Entrance animation', payload: { slideId: slide.id, elementId: el.id, animation } });
          }}
        />
        <Sel
          label="Emphasis" value={el.animation?.emphasis?.type ?? 'none'}
          options={['none', 'pulse', 'highlight']}
          onChange={(v) => {
            const animation = { ...(el.animation ?? {}) } as Record<string, unknown>;
            if (v === 'none') delete animation.emphasis;
            else animation.emphasis = { type: v, duration: 0.6, easing: 'ease-in-out' };
            dispatch({ type: 'set_animation', label: 'Emphasis animation', payload: { slideId: slide.id, elementId: el.id, animation } });
          }}
        />
        <Sel
          label="Exit" value={el.animation?.exit?.type ?? 'none'}
          options={['none', 'fade']}
          onChange={(v) => {
            const animation = { ...(el.animation ?? {}) } as Record<string, unknown>;
            if (v === 'none') delete animation.exit;
            else animation.exit = { type: v, duration: 0.3, easing: 'ease-in' };
            dispatch({ type: 'set_animation', label: 'Exit animation', payload: { slideId: slide.id, elementId: el.id, animation } });
          }}
        />
        {(el.animation?.entrance || el.animation?.emphasis || el.animation?.exit) && (
          <>
            <Num label="Duration" value={el.animation?.entrance?.duration ?? el.animation?.emphasis?.duration ?? 0.4} min={0} max={10} step={0.1} onChange={(v) => {
              const animation = { ...(el.animation ?? {}) } as Record<string, { duration?: number }>;
              if (animation.entrance) animation.entrance.duration = v;
              if (animation.emphasis) animation.emphasis.duration = v;
              dispatch({ type: 'set_animation', label: 'Animation duration', payload: { slideId: slide.id, elementId: el.id, animation } });
            }} />
            <Num label="Delay" value={el.animation?.entrance?.delay ?? 0} min={0} max={30} step={0.1} onChange={(v) => {
              const animation = { ...(el.animation ?? {}) } as Record<string, { delay?: number }>;
              if (animation.entrance) animation.entrance.delay = v;
              dispatch({ type: 'set_animation', label: 'Animation delay', payload: { slideId: slide.id, elementId: el.id, animation } });
            }} />
          </>
        )}
      </Section>

      <Section title="Layer">
        <div className="flex flex-wrap gap-1.5">
          {(['forward', 'front', 'backward', 'back'] as const).map((op) => (
            <button key={op} title={`Bring ${op}`} onClick={() => dispatch({ type: 'set_layer', label: `Layer ${op}`, payload: { slideId: slide.id, elementId: el.id, op } })} className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">{op}</button>
          ))}
        </div>
      </Section>

      <Section title="State">
        <div className="flex flex-wrap gap-1.5">
          <button title="Lock" onClick={() => dispatch({ type: 'set_lock', label: el.locked ? 'Unlock' : 'Lock', payload: { slideId: slide.id, elementIds: [el.id], locked: !el.locked } })} className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">{el.locked ? 'Unlock' : 'Lock'}</button>
          <button title="Hide" onClick={() => dispatch({ type: 'set_hidden', label: 'Hide', payload: { slideId: slide.id, elementIds: [el.id], hidden: true } })} className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">Hide</button>
          <button title="Duplicate" onClick={() => dispatch({ type: 'duplicate_element', label: 'Duplicate', payload: { slideId: slide.id, elementIds: [el.id] } })} className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">Duplicate</button>
          <button title="Delete" onClick={() => dispatch({ type: 'remove_element', label: 'Delete element', payload: { slideId: slide.id, elementIds: [el.id] } })} className="rounded border border-red-300 px-2 py-1 text-xs text-red-600">Delete</button>
        </div>
        {el.groupId && (
          <button onClick={() => dispatch({ type: 'ungroup', label: 'Ungroup', payload: { slideId: slide.id, groupId: el.groupId } })} className="mt-2 rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">Ungroup</button>
        )}
      </Section>
    </>
  );
}

/**
 * Top contextual properties surface (PowerPoint-style): the same property groups
 * laid out as one horizontally scrollable ribbon beneath the toolbar, so each
 * group reads as a column of controls instead of a tall side panel.
 */
export function PropertiesBar() {
  return (
    <InspectorLayout.Provider value="bar">
      <div
        data-testid="properties-bar"
        className="flex h-full w-full items-stretch"
        style={{ overflowX: 'auto', overflowY: 'auto' }}
      >
        <InspectorPanels />
      </div>
    </InspectorLayout.Provider>
  );
}

/** Properties as a vertical column (kept for any non-ribbon surface). */
export function Inspector() {
  return (
    <InspectorLayout.Provider value="panel">
      <div className="flex h-full w-full flex-col" data-testid="inspector-panel">
        <InspectorPanels />
      </div>
    </InspectorLayout.Provider>
  );
}
