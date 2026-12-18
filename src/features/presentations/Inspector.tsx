// ─── R1 Presentation Studio: properties panel ────────────────────────────────
// A fixed, structured editor surface — not a scrolling web form.
//
// Design rules enforced here:
//   · compact HORIZONTAL controls: X|Y, W|H, colour+opacity, size+weight
//   · one scroll region only (the panel body); no nested scrollers
//   · sections are flat and predictable; only genuinely long editors (rich
//     text runs, table/chart/timeline/diagram data, constraints) collapse
//   · every control dispatches a Command, and the capability registry decides
//     what a component is even allowed to show

'use client';

import React, { useRef, useState } from 'react';
import { usePresentationStore } from './store';
import { useStudio } from './Studio';
import { getComponentDef, DEFAULT_TEXT_COLOR } from '@/lib/presentations/registry';
import { R1_THEMES } from '@/lib/presentations/themes';
import { DECKCRAFT_TRANSITIONS, TRANSITION_SOUND_DEFS, transitionDef } from '@/lib/presentations/deckcraft';
import type { Capability } from '@/lib/presentations/registry';
import type { PresentationElement, TableData } from '@/lib/presentations/schema';
import { tableCellKey } from '@/lib/presentations/schema';
import {
  Bold, Italic, Underline,
} from 'lucide-react';
import {
  CheckField, ColorField, EmptyHint, Field, NumberField, PanelSection, Row, Segmented, SelectField, TextField, ToolButton,
} from './editor-ui';
import { CodeSourceEditor } from './SourceEditor';
import { AlignmentGrid, AlignIcon } from './align-grid';
import { ToolPanelContent, useToolPanel, kindLabel } from './tool-panels';
import { useI18n } from '@/lib/i18n/provider';
import { ConfirmDialog, useConfirm } from '@/components/ui/useConfirm';
import { cn } from '@/lib/utils';

const FONT_OPTIONS = [
  { label: 'Theme default', value: '' },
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

const ALIGN_OPTIONS = [
  { value: 'start', label: 'L' },
  { value: 'center', label: 'C' },
  { value: 'end', label: 'R' },
  { value: 'justify', label: 'J' },
] as const;

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** Every property group renders the same way; sections are the only grouping. */
function Section({
  title,
  children,
  collapsible,
  defaultOpen,
}: {
  title: string;
  children: React.ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
}) {
  return (
    <PanelSection title={title} collapsible={collapsible} defaultOpen={defaultOpen}>
      {children}
    </PanelSection>
  );
}

// ─── Long-form editors (the only things that may collapse) ───────────────────

/**
 * Slide narrative field: local draft committed on blur/Enter, so typing never
 * spams history — one commit, one undo entry, no source-revision bump.
 */
function NarrativeField({ slideId, field, label, placeholder, value }: {
  slideId: string;
  field: 'purpose' | 'keyMessage' | 'role' | 'visualFocus' | 'transitionIntent';
  label: string;
  placeholder?: string;
  value: string;
}) {
  const { dispatch } = usePresentationStore();
  const [draft, setDraft] = useState(value);
  const fieldId = React.useId();
  const commit = () => {
    if (draft.trim() === value) return;
    dispatch({
      type: 'set_slide_source',
      label: `Slide ${label.toLowerCase()}`,
      payload: { slideId, narrative: { [field]: draft } },
    });
  };
  return (
    <Field label={label} htmlFor={`r1-narr-${fieldId}`}>
      <input
        id={`r1-narr-${fieldId}`}
        name={`r1-narr-${fieldId}`}
        value={draft}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        className="w-full rounded-[5px] border border-[var(--color-border-control)] bg-[var(--color-background-card)] px-2 py-1 text-xs text-[var(--color-text-primary)]"
      />
    </Field>
  );
}

function RunEditor({ el, slideId }: { el: PresentationElement; slideId: string }) {  const { dispatch } = usePresentationStore();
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
        <div key={pi} className="rounded-[6px] border border-[var(--color-border)] p-1.5">
          <div className="mb-1 flex items-center justify-between gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-disabled)]">¶ {pi + 1}</span>
            <span className="flex items-center gap-0.5">
              <ToolButton
                label="Add run"
                size="xs"
                onClick={() => commitText((t) => {
                  const src = t.paragraphs[pi].runs[0];
                  t.paragraphs[pi].runs.push({
                    text: 'new', weight: 'normal', italic: false, underline: false,
                    // Inherit the paragraph's ink — a colourless run renders black
                    // on a white slide but invisible in .dark preview surfaces.
                    color: src?.color ?? DEFAULT_TEXT_COLOR,
                    fontSize: src?.fontSize,
                    fontFamily: src?.fontFamily,
                  });
                })}
              />
              <ToolButton
                label={`Paragraph spacing (${p.spaceAfter ?? 0}px)`}
                size="xs"
                onClick={() => {
                  const v = prompt('Space after this paragraph (px, 0–200):', String(p.spaceAfter ?? 0));
                  if (v === null) return;
                  const n = Math.max(0, Math.min(200, Number(v) || 0));
                  commitText((t) => { t.paragraphs[pi].spaceAfter = n; });
                }}
              />
            </span>
          </div>
          <div className="flex flex-wrap gap-1">
            {p.runs.map((r, ri) => (
              <button
                key={ri}
                type="button"
                onClick={() => setSel({ p: pi, r: ri })}
                className={cn(
                  'max-w-full truncate rounded-[4px] border px-1.5 py-0.5 text-[11px] transition-colors',
                  sel?.p === pi && sel?.r === ri
                    ? 'border-[var(--color-accent)] bg-[var(--color-background-surface)]'
                    : 'border-[var(--color-border)] hover:border-[var(--color-border-emphasized)]',
                )}
                style={{ fontWeight: r.weight === 'bold' ? 700 : 400, fontStyle: r.italic ? 'italic' : 'normal', color: r.color }}
              >
                {r.text.slice(0, 24) || '(empty)'}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="flex items-center gap-1">
        <ToolButton
          label="Add paragraph"
          size="xs"
          onClick={() => commitText((t) => {
            t.paragraphs.push({ id: '', runs: [{ text: 'New paragraph', weight: 'normal', italic: false, underline: false }] });
          })}
        />
        {text.paragraphs.length > 1 && (
          <ToolButton label="Remove last paragraph" size="xs" onClick={() => commitText((t) => { t.paragraphs.pop(); })} />
        )}
      </div>
      {run && sel && (
        <div className="space-y-2 rounded-[6px] bg-[var(--color-background-surface)] p-2">
          <textarea
            value={run.text}
            rows={2}
            aria-label="Run text"
            onChange={(e) => {
              const v = e.target.value;
              const next = clone(text);
              next.paragraphs[sel.p].runs[sel.r].text = v;
              dispatch({ type: 'update_text', label: 'Edit run text', payload: { slideId, elementId: el.id, text: next } });
            }}
            className="w-full rounded-[5px] border border-[var(--color-border-control)] bg-[var(--color-background-card)] px-2 py-1 text-xs text-[var(--color-text-primary)]"
          />
          <div className="flex items-center gap-1">
            <ToolButton
              label="Bold"
              size="xs"
              iconOnly
              active={run.weight === 'bold'}
              onClick={() => dispatch({ type: 'update_run', label: 'Run weight', payload: { slideId, elementId: el.id, paragraph: sel.p, run: sel.r, patch: { weight: run.weight === 'bold' ? 'normal' : 'bold' } } })}
            />
            <ToolButton
              label="Italic"
              size="xs"
              iconOnly
              icon={<Italic size={12} aria-hidden="true" />}
              active={run.italic}
              onClick={() => dispatch({ type: 'update_run', label: 'Run italic', payload: { slideId, elementId: el.id, paragraph: sel.p, run: sel.r, patch: { italic: !run.italic } } })}
            />
            <ToolButton
              label="Underline"
              size="xs"
              iconOnly
              icon={<Underline size={12} aria-hidden="true" />}
              active={run.underline}
              onClick={() => dispatch({ type: 'update_run', label: 'Run underline', payload: { slideId, elementId: el.id, paragraph: sel.p, run: sel.r, patch: { underline: !run.underline } } })}
            />
            <ColorField
              value={run.color ?? '#111111'}
              onChange={(v) => dispatch({ type: 'update_run', label: 'Run colour', payload: { slideId, elementId: el.id, paragraph: sel.p, run: sel.r, patch: { color: v } } })}
              className="flex-1"
            />
            <NumberField
              value={run.fontSize ?? 20}
              min={1}
              max={800}
              onChange={(v) => dispatch({ type: 'update_run', label: 'Run size', payload: { slideId, elementId: el.id, paragraph: sel.p, run: sel.r, patch: { fontSize: v } } })}
              className="w-16"
            />
            {text.paragraphs[sel.p].runs.length > 1 && (
              <ToolButton
                label="Delete run"
                size="xs"
                variant="danger"
                onClick={() => {
                  commitText((t) => { t.paragraphs[sel.p].runs.splice(sel.r, 1); });
                  setSel(null);
                }}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ChartEditor({ el, slideId }: { el: PresentationElement; slideId: string }) {
  const { dispatch } = usePresentationStore();
  const data = el.chartData ?? { labels: [], series: [] };
  const [labels, setLabels] = useState(data.labels.join(', '));
  const [values, setValues] = useState((data.series[0]?.values ?? []).join(', '));
  const [name, setName] = useState(data.series[0]?.name ?? 'Series');
  return (
    <div className="space-y-1.5">
      <TextField label="Labels" value={labels} onChange={setLabels} placeholder="Q1, Q2, Q3" />
      <Row>
        <TextField label="Series" value={name} onChange={setName} />
        <TextField label="Values" value={values} onChange={setValues} placeholder="12, 18, 9" />
      </Row>
      <ToolButton
        label="Apply chart data"
        size="xs"
        variant="primary"
        onClick={() => {
          const ls = labels.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 24);
          const vs = values.split(',').map((s) => Number(s.trim())).filter((n) => Number.isFinite(n)).slice(0, 24);
          if (ls.length === 0 || vs.length === 0 || ls.length !== vs.length) {
            alert('Labels and values must be non-empty and the same length.');
            return;
          }
          dispatch({ type: 'update_data', label: 'Edit chart data', payload: { slideId, elementId: el.id, field: 'chartData', value: { labels: ls, series: [{ name: name || 'Series', values: vs }] } } });
        }}
      />
      <EmptyHint>Comma-separated. Lengths must match; validated before commit.</EmptyHint>
    </div>
  );
}

function TableEditor({ el, slideId }: { el: PresentationElement; slideId: string }) {
  const { dispatch } = usePresentationStore();
  const data: TableData = el.tableData ?? { headers: [], rows: [], style: {}, cells: {} };
  const [headers, setHeaders] = useState(data.headers.join(' | '));
  const [rows, setRows] = useState(data.rows.map((r) => r.join(' | ')).join('\n'));
  const style = data.style ?? {};

  const commitTable = (value: typeof data, label: string) => {
    dispatch({ type: 'update_data', label, payload: { slideId, elementId: el.id, field: 'tableData', value } });
  };
  const setStyle = (patch: Partial<typeof style>) => {
    const next = { ...style };
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) delete next[k as keyof typeof next];
      else (next as Record<string, unknown>)[k] = v;
    }
    commitTable({ ...data, style: next }, 'Table style');
  };

  // Per-cell override addressing: row 0 is the header row, row r (≥ 1) is
  // body row r − 1 — the same addressing the canvas uses.
  const maxRow = data.rows.length;
  const maxCol = Math.max(data.headers.length, ...data.rows.map((r) => r.length), 1) - 1;
  const [cellRow, setCellRow] = useState(0);
  const [cellCol, setCellCol] = useState(0);
  const row = Math.max(0, Math.min(maxRow, cellRow));
  const col = Math.max(0, Math.min(maxCol, cellCol));
  const key = tableCellKey(row, col);
  const override = (data.cells ?? {})[key] ?? {};
  const setCell = (patch: { background?: string; color?: string }) => {
    const next = { ...(override ?? {}) };
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) delete next[k as keyof typeof next];
      else (next as Record<string, unknown>)[k] = v;
    }
    const cells = { ...(data.cells ?? {}) };
    if (Object.keys(next).length === 0) delete cells[key];
    else cells[key] = next;
    commitTable({ ...data, cells }, 'Cell style');
  };
  const overrideCount = Object.keys(data.cells ?? {}).length;

  return (
    <div className="space-y-1.5">
      <TextField label="Headers" value={headers} onChange={setHeaders} placeholder="Stage | Owner" />
      <label className="flex flex-col gap-1">
        <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-[var(--color-text-disabled)]">Rows</span>
        <textarea
          value={rows}
          rows={4}
          onChange={(e) => setRows(e.target.value)}
          className="w-full rounded-[5px] border border-[var(--color-border-control)] bg-[var(--color-background-card)] px-2 py-1 font-mono text-[11px] text-[var(--color-text-primary)]"
        />
      </label>
      <EmptyHint>One row per line, cells split by |. Tip: double-click a cell on the canvas to edit it in place.</EmptyHint>
      <ToolButton
        label="Apply table"
        size="xs"
        variant="primary"
        onClick={() => {
          const hs = headers.split('|').map((s) => s.trim()).slice(0, 12);
          const rs = rows.split('\n').map((l) => l.split('|').map((s) => s.trim())).filter((r) => r.some((c) => c)).slice(0, 30);
          commitTable({ ...data, headers: hs, rows: rs }, 'Edit table');
        }}
      />
      <div className="border-t border-[var(--color-border)] pt-1.5">
        <p className="mb-1 text-[10px] font-medium uppercase tracking-[0.1em] text-[var(--color-text-disabled)]">Colours</p>
        <Row>
          <ColorField label="Background" allowNone value={style.background ?? ''} onChange={(v) => setStyle({ background: v || undefined })} />
          <ColorField label="Header" allowNone value={style.headerBackground ?? ''} onChange={(v) => setStyle({ headerBackground: v || undefined })} />
        </Row>
        <Row>
          <ColorField label="Text" allowNone value={style.color ?? ''} onChange={(v) => setStyle({ color: v || undefined })} />
          <ColorField label="Header text" allowNone value={style.headerColor ?? ''} onChange={(v) => setStyle({ headerColor: v || undefined })} />
        </Row>
        <Row>
          <ColorField label="Border" allowNone value={style.borderColor ?? ''} onChange={(v) => setStyle({ borderColor: v || undefined })} />
          <NumberField label="Width" value={style.borderWidth ?? 1} min={0} max={8} onChange={(v) => setStyle({ borderWidth: v })} />
        </Row>
        <Row>
          <NumberField label="Font size" value={style.fontSize ?? 15} min={6} max={120} onChange={(v) => setStyle({ fontSize: v })} />
        </Row>
      </div>
      <div className="border-t border-[var(--color-border)] pt-1.5">
        <p className="mb-1 text-[10px] font-medium uppercase tracking-[0.1em] text-[var(--color-text-disabled)]">
          Cell{overrideCount > 0 ? ` · ${overrideCount} styled` : ''}
        </p>
        <Row>
          <NumberField label="Row (0 = header)" value={row} min={0} max={Math.max(0, maxRow)} onChange={setCellRow} />
          <NumberField label="Col" value={col} min={0} max={Math.max(0, maxCol)} onChange={setCellCol} />
        </Row>
        <Row>
          <ColorField label="Cell bg" allowNone value={override.background ?? ''} onChange={(v) => setCell({ background: v || undefined })} />
          <ColorField label="Cell text" allowNone value={override.color ?? ''} onChange={(v) => setCell({ color: v || undefined })} />
        </Row>
      </div>
    </div>
  );
}

function TimelineEditor({ el, slideId }: { el: PresentationElement; slideId: string }) {
  const { dispatch } = usePresentationStore();
  const data = el.timelineData ?? { title: '', events: [] };
  const set = (value: typeof data) => dispatch({ type: 'update_data', label: 'Edit timeline', payload: { slideId, elementId: el.id, field: 'timelineData', value } });
  return (
    <div className="space-y-1.5">
      <TextField label="Title" value={data.title} onChange={(v) => set({ ...data, title: v })} />
      {data.events.map((e, i) => (
        <div key={e.id} className="space-y-1 rounded-[6px] border border-[var(--color-border)] p-1.5">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-disabled)]">Event {i + 1}</span>
            <span className="flex items-center gap-0.5">
              <ToolButton label="Move earlier" size="xs" disabled={i === 0} onClick={() => { const ev = [...data.events]; const [m] = ev.splice(i, 1); ev.splice(i - 1, 0, m); set({ ...data, events: ev }); }} />
              <ToolButton label="Move later" size="xs" disabled={i === data.events.length - 1} onClick={() => { const ev = [...data.events]; const [m] = ev.splice(i, 1); ev.splice(i + 1, 0, m); set({ ...data, events: ev }); }} />
              <ToolButton label="Remove event" size="xs" variant="danger" onClick={() => set({ ...data, events: data.events.filter((x) => x.id !== e.id) })} />
            </span>
          </div>
          <Row>
            <TextField label="Label" value={e.label} onChange={(v) => set({ ...data, events: data.events.map((x) => x.id === e.id ? { ...x, label: v } : x) })} />
            <TextField label="Date" value={e.date} onChange={(v) => set({ ...data, events: data.events.map((x) => x.id === e.id ? { ...x, date: v } : x) })} />
          </Row>
        </div>
      ))}
      <ToolButton
        label="Add event"
        size="xs"
        onClick={() => set({ ...data, events: [...data.events, { id: `e-${Date.now().toString(36)}`, label: 'New event', date: '', description: '' }] })}
      />
    </div>
  );
}

function DiagramEditor({ el, slideId }: { el: PresentationElement; slideId: string }) {
  const { dispatch } = usePresentationStore();
  const data = el.diagramData ?? { title: '', nodes: [], edges: [] };
  const [from, setFrom] = useState(data.nodes[0]?.id ?? '');
  const [to, setTo] = useState(data.nodes[1]?.id ?? '');
  const set = (value: typeof data) => dispatch({ type: 'update_data', label: 'Edit diagram', payload: { slideId, elementId: el.id, field: 'diagramData', value } });
  return (
    <div className="space-y-1.5">
      <TextField label="Title" value={data.title} onChange={(v) => set({ ...data, title: v })} />
      <ul className="space-y-1">
        {data.nodes.map((n) => (
          <li key={n.id} className="flex items-center gap-1">
            <input
              value={n.label}
              aria-label="Node label"
              onChange={(e) => set({ ...data, nodes: data.nodes.map((x) => x.id === n.id ? { ...x, label: e.target.value } : x) })}
              className="h-7 w-full min-w-0 rounded-[5px] border border-[var(--color-border-control)] bg-[var(--color-background-card)] px-1.5 text-xs text-[var(--color-text-primary)]"
            />
            <ToolButton
              label="Remove node"
              size="xs"
              iconOnly
              variant="danger"
              onClick={() => set({ ...data, nodes: data.nodes.filter((x) => x.id !== n.id), edges: data.edges.filter((e) => e.from !== n.id && e.to !== n.id) })}
            />
          </li>
        ))}
      </ul>
      <Row>
        <ToolButton
          label="Add node"
          size="xs"
          onClick={() => set({ ...data, nodes: [...data.nodes, { id: `n-${Date.now().toString(36)}`, label: 'Node' }] })}
        />
        <div className="flex items-end gap-1">
          <SelectField className="flex-1" value={from} onChange={setFrom} options={data.nodes.map((n) => ({ value: n.id, label: n.label }))} />
          <SelectField className="flex-1" value={to} onChange={setTo} options={data.nodes.map((n) => ({ value: n.id, label: n.label }))} />
          <ToolButton
            label="Link"
            size="xs"
            onClick={() => {
              if (!from || !to || from === to) { alert('Pick two different nodes.'); return; }
              set({ ...data, edges: [...data.edges, { id: `e-${Date.now().toString(36)}`, from, to, label: '' }] });
            }}
          />
        </div>
      </Row>
      {data.edges.length > 0 && (
        <ul className="space-y-0.5">
          {data.edges.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-1 text-[11px] text-[var(--color-text-secondary)]">
              <span className="truncate">
                {data.nodes.find((n) => n.id === e.from)?.label ?? '?'} → {data.nodes.find((n) => n.id === e.to)?.label ?? '?'}
              </span>
              <ToolButton label="Remove link" size="xs" iconOnly variant="danger" onClick={() => set({ ...data, edges: data.edges.filter((x) => x.id !== e.id) })} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ─── Align / distribute cluster (multi-selection) ───────────────────────────

// ─── Panel content ──────────────────────────────────────────────────────────

function InspectorPanels() {
  const { doc, selection, dispatch, readOnly } = usePresentationStore();
  const studio = useStudio();
  const { t } = useI18n();
  const { open, dialogProps, confirm, close } = useConfirm();
  const replaceInput = useRef<HTMLInputElement>(null);
  const slide = doc.slides.find((s) => s.id === selection.slideId) ?? null;
  const els = (slide?.elements ?? []).filter((e) => selection.elementIds.includes(e.id));

  if (!slide) {
    return <p className="px-3 py-4 text-sm text-[var(--color-text-secondary)]">{t('studio.empty.noSlide')}</p>;
  }

  // ── read-only (link-shared view/comment): describe, never edit ──────────
  if (readOnly) {
    const el = els.length === 1 ? els[0] : null;
    return (
      <>
        <Section title={t('studio.section.document')}>
          <div className="space-y-1.5">
            <p className="truncate text-[13px] font-semibold text-[var(--color-text-primary)]">{doc.title}</p>
            <p className="text-[11px] text-[var(--color-text-disabled)]">
              {doc.slides.length} slide{doc.slides.length === 1 ? '' : 's'} ·{' '}
              {doc.slides.reduce((n, s) => n + s.elements.length, 0)} elements
            </p>
            <EmptyHint>{t('studio.shared.readOnlyHint')}</EmptyHint>
          </div>
        </Section>
        {el && (
          <Section title={kindLabel(t, el.kind)}>
            <p className="text-[11px] text-[var(--color-text-secondary)]">
              {Math.round(el.x)}, {Math.round(el.y)} · {Math.round(el.w)} × {Math.round(el.h)}
            </p>
          </Section>
        )}
      </>
    );
  }

  // ── no selection: the slide itself is the subject ───────────────────────
  if (els.length === 0) {
    return (
      <>
        <Section title={t('studio.section.slide')}>
          <div className="space-y-1.5">
            <TextField label="Name" value={slide.name} onChange={(v) => dispatch({ type: 'rename_slide', label: 'Rename slide', payload: { slideId: slide.id, name: v } })} />
            <ColorField label="Background" value={slide.background?.fill ?? '#ffffff'} onChange={(v) => dispatch({ type: 'set_slide_background', label: 'Slide background', payload: { slideId: slide.id, fill: v } })} />
            {(() => {
              const kind = slide.transition ?? 'fade';
              const def = transitionDef(kind);
              const opts = def?.options ?? [];
              return (
                <>
                  <Row>
                    <SelectField
                      label="Transition"
                      value={kind}
                      options={DECKCRAFT_TRANSITIONS.map((d) => ({ value: d.id, label: d.label }))}
                      onChange={(v) => {
                        const nd = transitionDef(v);
                        const validOpt = nd?.options.some((o) => o.value === slide.transitionOption) ? slide.transitionOption : (nd?.options[0]?.value ?? '');
                        dispatch({ type: 'set_slide_transition', label: 'Slide transition', payload: { slideId: slide.id, transition: v, option: validOpt || undefined } });
                      }}
                    />
                    <NumberField
                      label="Duration"
                      value={slide.transitionDuration ?? 0.4}
                      min={0}
                      max={10}
                      step={0.1}
                      suffix="s"
                      onChange={(v) => dispatch({ type: 'set_slide_transition', label: 'Transition duration', payload: { slideId: slide.id, transition: kind, duration: v } })}
                    />
                  </Row>
                  {opts.length > 0 && (
                    <SelectField
                      label="Effect"
                      value={slide.transitionOption && opts.some((o) => o.value === slide.transitionOption) ? slide.transitionOption : opts[0].value}
                      options={opts.map((o) => ({ value: o.value, label: o.label }))}
                      onChange={(v) => dispatch({ type: 'set_slide_transition', label: 'Transition effect', payload: { slideId: slide.id, transition: kind, option: v } })}
                    />
                  )}
                  <Row>
                    <SelectField
                      label="Sound"
                      value={slide.transitionSound ?? 'none'}
                      options={TRANSITION_SOUND_DEFS.map((s) => ({ value: s.id, label: s.label }))}
                      onChange={(v) => dispatch({ type: 'set_slide_transition', label: 'Transition sound', payload: { slideId: slide.id, transition: kind, sound: v } })}
                    />
                    <CheckField
                      label="Loop sound"
                      checked={!!slide.transitionSoundLoop}
                      onChange={(v) => dispatch({ type: 'set_slide_transition', label: 'Loop transition sound', payload: { slideId: slide.id, transition: kind, soundLoop: v } })}
                    />
                  </Row>
                  <div className="pt-0.5">
                    <ToolButton
                      label="Apply to all slides"
                      size="xs"
                      variant="outline"
                      className="w-full justify-center"
                      onClick={() => dispatch({ type: 'set_slide_transition', label: 'Apply transition to all', payload: { slideId: slide.id, transition: kind, option: slide.transitionOption, duration: slide.transitionDuration, sound: slide.transitionSound ?? 'none', soundLoop: !!slide.transitionSoundLoop, applyToAll: true } })}
                    />
                  </div>
                </>
              );
            })()}
            <Field label="Build">
              <Segmented
                ariaLabel="Build mode"
                value={slide.buildMode ?? 'auto'}
                options={[
                  { value: 'auto', label: 'Together', title: 'Reveal all animations at once' },
                  { value: 'manual', label: 'On click', title: 'Reveal one animation per click while presenting' },
                ]}
                onChange={(v) => dispatch({ type: 'set_slide_build_mode', label: 'Slide build', payload: { slideId: slide.id, mode: v } })}
              />
            </Field>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-[var(--color-text-disabled)]">Speaker notes</span>
              <textarea
                value={slide.notes}
                rows={3}
                onChange={(e) => dispatch({ type: 'set_slide_notes', label: 'Slide notes', payload: { slideId: slide.id, notes: e.target.value } })}
                className="w-full rounded-[5px] border border-[var(--color-border-control)] bg-[var(--color-background-card)] px-2 py-1 text-xs text-[var(--color-text-primary)]"
              />
            </label>
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <ToolButton
                label={slide.hidden ? 'Show slide' : 'Hide slide'}
                size="xs"
                variant="outline"
                active={slide.hidden}
                onClick={() => dispatch({ type: 'toggle_slide_hidden', label: slide.hidden ? 'Show slide' : 'Hide slide', payload: { slideId: slide.id, hidden: !slide.hidden } })}
              />
              <EmptyHint>
                {slide.hidden ? 'Skipped while presenting.' : 'Visible while presenting.'}
              </EmptyHint>
            </div>
          </div>
        </Section>

        <Section title={t('studio.section.story')} collapsible defaultOpen={false}>
          <div className="space-y-1.5">
            <NarrativeField key={`${slide.id}-role`} slideId={slide.id} field="role" label="Role" placeholder="e.g. problem, evidence, conclusion" value={slide.narrative?.role ?? ''} />
            <NarrativeField key={`${slide.id}-keyMessage`} slideId={slide.id} field="keyMessage" label="Key message" placeholder="One sentence this slide must land" value={slide.narrative?.keyMessage ?? ''} />
            <NarrativeField key={`${slide.id}-purpose`} slideId={slide.id} field="purpose" label="Purpose" placeholder="Why this slide exists" value={slide.narrative?.purpose ?? ''} />
            <NarrativeField key={`${slide.id}-visualFocus`} slideId={slide.id} field="visualFocus" label="Visual focus" placeholder="Where the eye should go first" value={slide.narrative?.visualFocus ?? ''} />
            <NarrativeField key={`${slide.id}-transitionIntent`} slideId={slide.id} field="transitionIntent" label="Transition intent" placeholder="How this slide hands off to the next" value={slide.narrative?.transitionIntent ?? ''} />
          </div>
          <EmptyHint>Story metadata travels with the slide and guides AI edits — it never renders.</EmptyHint>
        </Section>

        <Section title={t('studio.section.theme')}>
          <div className="grid grid-cols-2 gap-1">
            {R1_THEMES.map((theme) => (
              <button
                key={theme.name}
                type="button"
                title={`Apply ${theme.name} (explicit overrides preserved)`}
                onClick={() => {
                  confirm({
                    title: t('studio.section.theme'),
                    message: t('studio.theme.applyConfirm', { name: theme.name }),
                    confirmLabel: t('common.save'),
                    destructive: false,
                    onConfirm: () => dispatch({ type: 'apply_theme', label: `Apply theme ${theme.name}`, payload: { theme: theme.name } }),
                  });
                }}
                className={cn(
                  'rounded-[6px] border p-1.5 text-start text-[11px] transition-colors',
                  doc.theme?.name === theme.name
                    ? 'border-[var(--color-accent)] bg-[var(--color-background-surface)]'
                    : 'border-[var(--color-border)] hover:border-[var(--color-border-emphasized)]',
                )}
              >
                <span className="mb-1 flex gap-0.5" aria-hidden="true">
                  {[theme.slideBackground, theme.surfaceColor, theme.accentColor, theme.textColor].map((c) => (
                    <span key={c} className="h-3 w-3 rounded-[2px] border border-black/10" style={{ background: c }} />
                  ))}
                </span>
                <span className="block truncate font-medium">{theme.name}</span>
              </button>
            ))}
          </div>
          <EmptyHint>Themes recolor untouched elements only — your own styling survives.</EmptyHint>
        </Section>

        <Section title={t('studio.section.document')}>
          <div className="space-y-1.5">
            <TextField label="Title" value={doc.title} onChange={(v) => dispatch({ type: 'update_title', label: 'Rename presentation', payload: { title: v } })} />
            <p className="text-[11px] text-[var(--color-text-disabled)]">
              {doc.slides.length} slide{doc.slides.length === 1 ? '' : 's'} ·{' '}
              {doc.slides.reduce((n, s) => n + s.elements.length, 0)} elements
            </p>
          </div>
        </Section>
      </>
    );
  }

  // ── multiple selection: composition only ────────────────────────────────
  if (els.length > 1) {
    const ids = els.map((e) => e.id);
    const groupable = els.filter((e) => !e.groupId);
    return (
      <>
        <Section title={t('studio.section.elements', { count: els.length })}>
          <div className="space-y-2">
            <AlignmentGrid slideId={slide.id} ids={ids} />
            {groupable.length >= 2 && (
              <ToolButton
                label="Group selection"
                keys="Ctrl+G"
                size="sm"
                variant="primary"
                className="w-full"
                onClick={() => dispatch({ type: 'group', label: `Group ${groupable.length} elements`, payload: { slideId: slide.id, elementIds: groupable.map((e) => e.id) } })}
              />
            )}
          </div>
        </Section>
        <Section title={t('studio.section.state')}>
          <Row>
            <ToolButton label="Lock" size="sm" onClick={() => dispatch({ type: 'set_lock', label: 'Lock', payload: { slideId: slide.id, elementIds: ids, locked: true } })} />
            <ToolButton label="Hide" size="sm" onClick={() => dispatch({ type: 'set_hidden', label: 'Hide', payload: { slideId: slide.id, elementIds: ids, hidden: true } })} />
          </Row>
          <ToolButton
            label="Delete selection"
            keys="Del"
            size="sm"
            variant="outline"
            className="mt-1.5 w-full hover:!border-[var(--color-border-error)] hover:!bg-[var(--color-error-muted)] hover:!text-[var(--color-error)]"
            onClick={() => dispatch({ type: 'remove_element', label: `Delete ${els.length} elements`, payload: { slideId: slide.id, elementIds: ids } })}
          />
        </Section>
      </>
    );
  }

  // ── single element ──────────────────────────────────────────────────────
  const el = els[0];
  const def = getComponentDef(el.kind);
  const caps = new Set<Capability>(def.capabilities);
  const can = (c: Capability) => caps.has(c);
  const firstRun = el.text?.paragraphs[0]?.runs[0];
  const shadow = el.appearance?.shadow;
  const aspectLocked = (el.constraints?.aspectRatio ?? 0) > 0;
  // Fill/Radius only render on box shapes: stroke-only kinds (line, arrow,
  // divider, connector) and text renderers ignore them, and circle/ellipse
  // are always a true 50% round while a polygon is an SVG path.
  const showFill = can('fill');
  const showRadius =
    can('fill') && el.kind !== 'circle' && el.kind !== 'ellipse' && el.kind !== 'polygon';
  const allBold = Boolean(el.text?.paragraphs.every((p) => p.runs.every((r) => r.weight === 'bold')));

  const setText = (label: string, mutate: (t: NonNullable<PresentationElement['text']>) => void) => {
    const text = clone(el.text);
    if (!text) return;
    mutate(text);
    dispatch({ type: 'update_text', label, payload: { slideId: slide.id, elementId: el.id, text } });
  };

  return (
    <>
      <Section title={kindLabel(t, el.kind)}>
        <div className="space-y-1.5">
          <Row>
            <NumberField label="X" value={el.x} onChange={(v) => dispatch({ type: 'move_element', label: 'Move (properties)', payload: { slideId: slide.id, moves: { [el.id]: { x: v, y: el.y } } } })} />
            <NumberField label="Y" value={el.y} onChange={(v) => dispatch({ type: 'move_element', label: 'Move (properties)', payload: { slideId: slide.id, moves: { [el.id]: { x: el.x, y: v } } } })} />
          </Row>
          <Row>
            <NumberField label="W" value={el.w} min={1} onChange={(v) => dispatch({ type: 'resize_element', label: 'Resize (properties)', payload: { slideId: slide.id, elementId: el.id, w: Math.max(1, v), h: el.h } })} />
            <NumberField label="H" value={el.h} min={1} onChange={(v) => dispatch({ type: 'resize_element', label: 'Resize (properties)', payload: { slideId: slide.id, elementId: el.id, w: el.w, h: Math.max(1, v) } })} />
          </Row>
          <Row>
            {can('rotate') && (
              <NumberField
                label="Angle"
                value={el.rotation ?? 0}
                min={-180}
                max={180}
                suffix="°"
                onChange={(v) => dispatch({ type: 'rotate_element', label: 'Rotate (properties)', payload: { slideId: slide.id, elementId: el.id, rotation: v } })}
              />
            )}
            <CheckField
              label="Lock ratio"
              checked={aspectLocked}
              title="Keep the aspect ratio when resizing"
              onChange={(on) => dispatch({
                type: 'update_constraints',
                label: on ? 'Lock aspect' : 'Unlock aspect',
                payload: { slideId: slide.id, elementId: el.id, constraints: on ? { aspectRatio: Math.round((el.w / Math.max(1, el.h)) * 1000) / 1000 } : { aspectRatio: null } },
              })}
            />
          </Row>
        </div>
      </Section>

      <Section title={t('studio.section.transform')}>
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round((el.appearance?.opacity ?? 1) * 100)}
              aria-label="Opacity"
              onChange={(e) => dispatch({ type: 'update_appearance', label: 'Opacity', payload: { slideId: slide.id, elementIds: [el.id], appearance: { opacity: Number(e.target.value) / 100 } } })}
              className="r1-range h-1 flex-1 cursor-pointer"
            />
            <span className="w-9 shrink-0 text-right font-mono text-[11px] text-[var(--color-text-secondary)]">
              {Math.round((el.appearance?.opacity ?? 1) * 100)}%
            </span>
          </div>
        </div>
      </Section>

      {(can('fill') || can('stroke') || can('color')) && (
        <Section title={t('studio.section.appearance')}>
          <div className="space-y-1.5">
            {showFill && (
              <ColorField
                label="Fill"
                value={String(el.appearance?.fill ?? '#3b82f6')}
                onChange={(v) => dispatch({ type: 'update_appearance', label: 'Fill', payload: { slideId: slide.id, elementIds: [el.id], appearance: { fill: v } } })}
              />
            )}
            {can('stroke') && (
              <>
                <ColorField
                  label="Border"
                  value={String(el.appearance?.stroke ?? '#374151')}
                  onChange={(v) => dispatch({ type: 'update_appearance', label: 'Stroke', payload: { slideId: slide.id, elementIds: [el.id], appearance: { stroke: v } } })}
                />
                <Row>
                  <NumberField
                    label="Width"
                    value={el.appearance?.strokeWidth ?? 0}
                    min={0}
                    max={40}
                    onChange={(v) => dispatch({ type: 'update_appearance', label: 'Stroke width', payload: { slideId: slide.id, elementIds: [el.id], appearance: { strokeWidth: v } } })}
                  />
                  {showRadius && (
                    <NumberField
                      label="Radius"
                      value={el.appearance?.radius ?? 0}
                      min={0}
                      max={400}
                      onChange={(v) => dispatch({ type: 'update_appearance', label: 'Radius', payload: { slideId: slide.id, elementIds: [el.id], appearance: { radius: v } } })}
                    />
                  )}
                </Row>
                {el.kind === 'polygon' && (
                  <NumberField
                    label="Sides"
                    value={el.appearance?.sides ?? 6}
                    min={3}
                    max={12}
                    step={1}
                    onChange={(v) => dispatch({ type: 'update_appearance', label: 'Polygon sides', payload: { slideId: slide.id, elementIds: [el.id], appearance: { sides: Math.max(3, Math.min(12, Math.round(v))) } } })}
                  />
                )}
              </>
            )}
            {!can('stroke') && showRadius && (
              <NumberField
                label="Radius"
                value={el.appearance?.radius ?? 0}
                min={0}
                max={400}
                onChange={(v) => dispatch({ type: 'update_appearance', label: 'Radius', payload: { slideId: slide.id, elementIds: [el.id], appearance: { radius: v } } })}
              />
            )}
            {(showRadius || el.kind === 'polygon') && (
            <div className="border-t border-[var(--color-border)] pt-1.5">
              <CheckField
                label="Shadow"
                checked={shadow?.enabled ?? false}
                onChange={(on) => dispatch({ type: 'update_appearance', label: 'Shadow', payload: { slideId: slide.id, elementIds: [el.id], appearance: { shadow: { ...(shadow ?? {}), enabled: on } } } })}
              />
              {shadow?.enabled && (
                <div className="mt-1 space-y-1.5">
                  <Row>
                    <NumberField label="Blur" value={shadow.blur ?? 8} min={0} max={100} onChange={(v) => dispatch({ type: 'update_appearance', label: 'Shadow blur', payload: { slideId: slide.id, elementIds: [el.id], appearance: { shadow: { ...shadow, blur: v } } } })} />
                    <NumberField label="Y" value={shadow.offsetY ?? 2} min={-100} max={100} onChange={(v) => dispatch({ type: 'update_appearance', label: 'Shadow offset', payload: { slideId: slide.id, elementIds: [el.id], appearance: { shadow: { ...shadow, offsetY: v } } } })} />
                  </Row>
                  <ColorField label="Shadow" value={String(shadow.color ?? '#000000')} onChange={(v) => dispatch({ type: 'update_appearance', label: 'Shadow colour', payload: { slideId: slide.id, elementIds: [el.id], appearance: { shadow: { ...shadow, color: v } } } })} />
                </div>
              )}
            </div>
            )}
          </div>
        </Section>
      )}

      {can('typography') && firstRun && (
        <Section title={t('studio.section.typography')}>
          <div className="space-y-1.5">
            <SelectField
              label="Font"
              value={firstRun.fontFamily ?? ''}
              options={FONT_OPTIONS}
              onChange={(v) => setText('Font family', (t) => t.paragraphs.forEach((p) => p.runs.forEach((r) => { r.fontFamily = v || undefined; })))}
            />
            <div className="flex items-end gap-1.5">
              <NumberField
                label="Size"
                value={firstRun.fontSize ?? 20}
                min={1}
                max={800}
                onChange={(v) => setText('Font size', (t) => t.paragraphs.forEach((p) => p.runs.forEach((r) => { r.fontSize = v; })))}
                className="w-16 shrink-0"
              />
              <Segmented
                ariaLabel="Font weight"
                value={allBold ? 'bold' : 'normal'}
                options={[
                  { value: 'normal', title: 'Normal weight' },
                  { value: 'bold', title: 'Bold weight' },
                ]}
                onChange={(v) => setText('Font weight', (t) => t.paragraphs.forEach((p) => p.runs.forEach((r) => { r.weight = v; })))}
              />
              <Segmented
                ariaLabel="Text alignment"
                value={(el.text?.alignment ?? 'start') as (typeof ALIGN_OPTIONS)[number]['value']}
                options={ALIGN_OPTIONS.map((o) => ({ value: o.value, label: o.label, title: `Align ${o.label === 'L' ? 'left' : o.label === 'C' ? 'centre' : o.label === 'R' ? 'right' : 'justified'}` }))}
                onChange={(v) => setText('Alignment', (t) => { t.alignment = v; })}
              />
            </div>
            <ColorField
              label="Colour"
              value={firstRun.color ?? '#111111'}
              onChange={(v) => setText('Text colour', (t) => t.paragraphs.forEach((p) => p.runs.forEach((r) => { r.color = v; })))}
            />
            <Row>
              <NumberField
                label="Line"
                value={el.text?.lineHeight ?? 1.2}
                min={0.5}
                max={2.5}
                step={0.1}
                onChange={(v) => setText('Line height', (t) => { t.lineHeight = v; })}
              />
              <NumberField
                label="Spacing"
                value={el.text?.letterSpacing ?? 0}
                min={-5}
                max={20}
                step={0.5}
                onChange={(v) => setText('Letter spacing', (t) => { t.letterSpacing = v; })}
              />
            </Row>
            <div className="flex items-center gap-0.5 border-t border-[var(--color-border)] pt-1.5">
              <ToolButton
                label="Bold all"
                size="xs"
                iconOnly
                icon={<Bold size={12} aria-hidden="true" />}
                active={allBold}
                onClick={() => setText('Font weight', (t) => t.paragraphs.forEach((p) => p.runs.forEach((r) => { r.weight = allBold ? 'normal' : 'bold'; })))}
              />
              <ToolButton
                label="Italicise all"
                size="xs"
                iconOnly
                icon={<Italic size={12} aria-hidden="true" />}
                onClick={() => setText('Italic', (t) => t.paragraphs.forEach((p) => p.runs.forEach((r) => { r.italic = !r.italic; })))}
              />
              <ToolButton
                label="Underline all"
                size="xs"
                iconOnly
                icon={<Underline size={12} aria-hidden="true" />}
                onClick={() => setText('Underline', (t) => t.paragraphs.forEach((p) => p.runs.forEach((r) => { r.underline = !r.underline; })))}
              />
            </div>
          </div>
        </Section>
      )}

      {can('typography') && el.text && (
        <Section title={t('studio.section.richText')} collapsible defaultOpen={false}>
          <RunEditor el={el} slideId={slide.id} />
        </Section>
      )}

      {(el.kind === 'image' || el.kind === 'image-slot') && (
        <Section title={t('studio.section.image')}>
          <div className="space-y-1.5">
            <Row>
              <SelectField
                label="Fit"
                value={el.fit ?? el.imageSlot?.fit ?? 'fill'}
                options={['fill', 'fit']}
                onChange={(v) => dispatch({ type: 'set_crop', label: 'Image fit', payload: { slideId: slide.id, elementId: el.id, fit: v } })}
              />
              {el.kind === 'image-slot' && (
                <TextField
                  label="Subject"
                  value={el.imageSlot?.subject ?? ''}
                  onChange={(v) => dispatch({ type: 'update_slot', label: 'Slot subject', payload: { slideId: slide.id, elementId: el.id, subject: v } })}
                />
              )}
            </Row>
            <Row>
              <NumberField label="Focal X" value={Math.round((el.focalX ?? 0.5) * 100)} min={0} max={100} suffix="%" onChange={(v) => dispatch({ type: 'set_crop', label: 'Focal point', payload: { slideId: slide.id, elementId: el.id, focalX: v / 100 } })} />
              <NumberField label="Focal Y" value={Math.round((el.focalY ?? 0.5) * 100)} min={0} max={100} suffix="%" onChange={(v) => dispatch({ type: 'set_crop', label: 'Focal point', payload: { slideId: slide.id, elementId: el.id, focalY: v / 100 } })} />
            </Row>
            <div className="flex flex-wrap items-center gap-1">
              <ToolButton label="Crop on canvas" size="xs" variant="primary" onClick={() => studio.setCropId(el.id)} />
              <ToolButton label="Replace image…" size="xs" onClick={() => replaceInput.current?.click()} />
              {el.crop && (
                <ToolButton label="Reset crop" size="xs" onClick={() => dispatch({ type: 'set_crop', label: 'Reset crop', payload: { slideId: slide.id, elementId: el.id, crop: null } })} />
              )}
            </div>
            <input
              ref={replaceInput}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp,.gif"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void studio.uploadFor({ kind: 'replace', elementId: el.id }, f);
                e.target.value = '';
              }}
            />
            <EmptyHint>Double-click the image on the canvas to crop it in place.</EmptyHint>
          </div>
        </Section>
      )}

      {can('chart-data') && (
        <Section title={t('studio.section.chartData')} collapsible defaultOpen={false}>
          <ChartEditor el={el} slideId={slide.id} />
        </Section>
      )}
      {can('table-data') && (
        <Section title={t('studio.section.table')} collapsible defaultOpen={false}>
          <TableEditor el={el} slideId={slide.id} />
        </Section>
      )}
      {can('timeline-data') && (
        <Section title={t('studio.section.timeline')} collapsible defaultOpen={false}>
          <TimelineEditor el={el} slideId={slide.id} />
        </Section>
      )}
      {can('diagram-data') && (
        <Section title={t('studio.section.diagram')} collapsible defaultOpen={false}>
          <DiagramEditor el={el} slideId={slide.id} />
        </Section>
      )}

      <Section title={t('studio.section.layout')}>
        <div className="space-y-1.5">
          <AlignmentGrid slideId={slide.id} ids={[el.id]} />
          <SelectField
            label="Anchor"
            value={el.constraints?.anchor ?? 'top-left'}
            options={ANCHOR_OPTIONS}
            onChange={(v) => dispatch({ type: 'update_constraints', label: 'Anchor', payload: { slideId: slide.id, elementId: el.id, constraints: { anchor: v } } })}
          />
          <div>
            <p className="mb-1 text-[10px] font-medium uppercase tracking-[0.1em] text-[var(--color-text-disabled)]">Size limits</p>
            <div className="grid grid-cols-4 gap-1">
              <NumberField
                title="Minimum width (0 = no limit)"
                value={el.constraints?.minWidth ?? 0}
                min={0}
                onChange={(v) => dispatch({ type: 'update_constraints', label: 'Minimum width', payload: { slideId: slide.id, elementId: el.id, constraints: { minWidth: v > 0 ? v : null } } })}
              />
              <NumberField
                title="Maximum width (0 = no limit)"
                value={el.constraints?.maxWidth ?? 0}
                min={0}
                onChange={(v) => dispatch({ type: 'update_constraints', label: 'Maximum width', payload: { slideId: slide.id, elementId: el.id, constraints: { maxWidth: v > 0 ? v : null } } })}
              />
              <NumberField
                title="Minimum height (0 = no limit)"
                value={el.constraints?.minHeight ?? 0}
                min={0}
                onChange={(v) => dispatch({ type: 'update_constraints', label: 'Minimum height', payload: { slideId: slide.id, elementId: el.id, constraints: { minHeight: v > 0 ? v : null } } })}
              />
              <NumberField
                title="Maximum height (0 = no limit)"
                value={el.constraints?.maxHeight ?? 0}
                min={0}
                onChange={(v) => dispatch({ type: 'update_constraints', label: 'Maximum height', payload: { slideId: slide.id, elementId: el.id, constraints: { maxHeight: v > 0 ? v : null } } })}
              />
            </div>
          </div>
        </div>
      </Section>

      <Section title={t('studio.section.motion')} collapsible defaultOpen={false}>
        <div className="space-y-1.5">
          <Row>
            <SelectField
              label="Entrance"
              value={el.animation?.entrance?.type ?? 'none'}
              options={['none', 'fade', 'slide-up', 'slide-left', 'zoom', 'wipe']}
              onChange={(v) => {
                const animation = { ...(el.animation ?? {}) } as Record<string, unknown>;
                if (v === 'none') delete animation.entrance;
                else animation.entrance = { type: v, duration: el.animation?.entrance?.duration ?? 0.4, delay: el.animation?.entrance?.delay ?? 0, easing: 'ease-out' };
                dispatch({ type: 'set_animation', label: 'Entrance animation', payload: { slideId: slide.id, elementId: el.id, animation } });
              }}
            />
            <SelectField
              label="Emphasis"
              value={el.animation?.emphasis?.type ?? 'none'}
              options={['none', 'pulse', 'highlight']}
              onChange={(v) => {
                const animation = { ...(el.animation ?? {}) } as Record<string, unknown>;
                if (v === 'none') delete animation.emphasis;
                else animation.emphasis = { type: v, duration: 0.6, easing: 'ease-in-out' };
                dispatch({ type: 'set_animation', label: 'Emphasis animation', payload: { slideId: slide.id, elementId: el.id, animation } });
              }}
            />
          </Row>
          <Row>
            <SelectField
              label="Exit"
              value={el.animation?.exit?.type ?? 'none'}
              options={['none', 'fade']}
              onChange={(v) => {
                const animation = { ...(el.animation ?? {}) } as Record<string, unknown>;
                if (v === 'none') delete animation.exit;
                else animation.exit = { type: v, duration: 0.3, easing: 'ease-in' };
                dispatch({ type: 'set_animation', label: 'Exit animation', payload: { slideId: slide.id, elementId: el.id, animation } });
              }}
            />
            {(el.animation?.entrance || el.animation?.emphasis) && (
              <NumberField
                label="Duration"
                value={el.animation?.entrance?.duration ?? el.animation?.emphasis?.duration ?? 0.4}
                min={0}
                max={10}
                step={0.1}
                suffix="s"
                onChange={(v) => {
                  const animation = { ...(el.animation ?? {}) } as { entrance?: { duration?: number }; emphasis?: { duration?: number } };
                  if (animation.entrance) animation.entrance.duration = v;
                  if (animation.emphasis) animation.emphasis.duration = v;
                  dispatch({ type: 'set_animation', label: 'Animation duration', payload: { slideId: slide.id, elementId: el.id, animation } });
                }}
              />
            )}
          </Row>
          {el.animation?.entrance && (
            <NumberField
              label="Delay"
              value={el.animation.entrance.delay ?? 0}
              min={0}
              max={30}
              step={0.1}
              suffix="s"
              onChange={(v) => {
                const animation = { ...(el.animation ?? {}) } as { entrance: { delay?: number } };
                if (animation.entrance) animation.entrance.delay = v;
                dispatch({ type: 'set_animation', label: 'Animation delay', payload: { slideId: slide.id, elementId: el.id, animation } });
              }}
            />
          )}
        </div>
      </Section>

      {el.kind === 'html' && can('custom-code') && (
        <Section title={t('studio.section.source')} collapsible defaultOpen={false}>
          <CodeSourceEditor
            key={el.id}
            elementId={el.id}
            slideId={slide.id}
            slideIndex={Math.max(0, doc.slides.findIndex((s) => s.id === slide.id))}
            totalSlides={doc.slides.length}
            slideName={slide.name || '(untitled)'}
            initial={el.code ?? { html: '', css: '', js: '' }}
          />
        </Section>
      )}

      <Section title={t('studio.section.arrange')}>
        <div className="grid grid-cols-4 gap-1">
          {(
            [
              { op: 'front', label: 'Bring to front', d: 'M1 1h14v3H1zM1 6h10v9H1z' },
              { op: 'forward', label: 'Bring forward', d: 'M1 1h14v3H1zM1 6h8v9H1zM11 9l4 3.5-4 3.5z' },
              { op: 'backward', label: 'Send backward', d: 'M1 1h14v3H1zM1 12h8V6H1zM11 3l4 3.5-4 3.5z' },
              { op: 'back', label: 'Send to back', d: 'M1 12h14v3H1zM1 1h10v9H1z' },
            ] as const
          ).map((b) => (
            <ToolButton
              key={b.op}
              label={b.label}
              iconOnly
              tip="top"
              icon={<AlignIcon d={b.d} />}
              onClick={() => dispatch({ type: 'set_layer', label: `Layer ${b.op}`, payload: { slideId: slide.id, elementId: el.id, op: b.op } })}
            />
          ))}
        </div>
      </Section>

      <Section title={t('studio.section.state')}>
        <div className="grid grid-cols-2 gap-1">
          <ToolButton
            label={el.locked ? 'Unlock' : 'Lock'}
            keys="Ctrl+L"
            size="sm"
            active={el.locked}
            onClick={() => dispatch({ type: 'set_lock', label: el.locked ? 'Unlock' : 'Lock', payload: { slideId: slide.id, elementIds: [el.id], locked: !el.locked } })}
          />
          <ToolButton
            label="Hide"
            size="sm"
            onClick={() => dispatch({ type: 'set_hidden', label: 'Hide', payload: { slideId: slide.id, elementIds: [el.id], hidden: true } })}
          />
          <ToolButton
            label="Duplicate"
            keys="Ctrl+D"
            size="sm"
            onClick={() => dispatch({ type: 'duplicate_element', label: 'Duplicate', payload: { slideId: slide.id, elementIds: [el.id] } })}
          />
          {el.groupId ? (
            <ToolButton
              label="Ungroup"
              size="sm"
              onClick={() => dispatch({ type: 'ungroup', label: 'Ungroup', payload: { slideId: slide.id, groupId: el.groupId } })}
            />
          ) : (
            <ToolButton
              label="Delete"
              keys="Del"
              size="sm"
              variant="outline"
              className="hover:!border-[var(--color-border-error)] hover:!bg-[var(--color-error-muted)] hover:!text-[var(--color-error)]"
              onClick={() => dispatch({ type: 'remove_element', label: 'Delete element', payload: { slideId: slide.id, elementIds: [el.id] } })}
            />
          )}
        </div>
        {el.groupId && (
          <ToolButton
            label="Delete"
            keys="Del"
            size="sm"
            variant="outline"
            className="mt-1 w-full hover:!border-[var(--color-border-error)] hover:!bg-[var(--color-error-muted)] hover:!text-[var(--color-error)]"
            onClick={() => dispatch({ type: 'remove_element', label: 'Delete element', payload: { slideId: slide.id, elementIds: [el.id] } })}
          />
        )}
      </Section>
      <ConfirmDialog {...dialogProps} open={open} onCancel={close} />
    </>
  );
}

/**
 * The properties surface: one fixed, structured panel with a single scroll
 * region. `Inspector` is the same surface under its original name.
 */
export function PropertiesBar() {
  const { panel, setPanel } = useToolPanel();
  return (
    <div className="h-full w-full overflow-y-auto overscroll-contain" data-testid="properties-bar">
      {panel ? <ToolPanelContent panel={panel} onClose={() => setPanel(null)} /> : <InspectorPanels />}
    </div>
  );
}

export function Inspector() {
  return (
    <div className="flex h-full w-full flex-col" data-testid="inspector-panel">
      <InspectorPanels />
    </div>
  );
}
