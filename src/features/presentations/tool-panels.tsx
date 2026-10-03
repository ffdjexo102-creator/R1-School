// ─── R1 Presentation Studio: contextual tool panels ─────────────────────────
// Insert / By type / Align / Arrange used to open floating dropdowns in the
// toolbar row. They now render inside the right-hand Properties panel, which
// means:
//   · a change is never hidden behind a menu that closes itself
//   · one scroll region, so long lists scroll inside the panel instead of
//     spilling off the screen
//   · in RTL the panel already sits on the reading-start side, so the tools
//     follow the document direction instead of the toolbar's fixed order
// The toolbar buttons keep their labels; they just reveal this panel now.

'use client';

import React, { createContext, useContext } from 'react';
import {
  ArrowRight, BarChart3, BoxSelect, Circle, Copy, Image as ImageIcon, ImageOff, LayoutGrid,
  List as ListIcon, ListOrdered, Lock, LockOpen, Minus, MoveDown, MoveUp, PenLine,
  PieChart, Spline, Square, Table as TableIcon, Waypoints, Workflow, X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { usePresentationStore } from './store';
import { useStudio } from './Studio';
import { listComponentDefs } from '@/lib/presentations/registry';
import type { ComponentKind } from '@/lib/presentations/schema';
import { useI18n, type MessageKey, type TranslateFn } from '@/lib/i18n/provider';
import { PanelSection, ToolButton } from './editor-ui';
import { SharePanel } from './SharePanels';
import { AlignmentGrid } from './align-grid';
import { cn } from '@/lib/utils';

// ─── Panel plumbing ─────────────────────────────────────────────────────────

export type ToolPanelId = 'insert' | 'by-type' | 'align' | 'arrange' | 'share';

export const TOOL_PANEL_TESTID: Record<ToolPanelId, string> = {
  insert: 'tool-panel-insert',
  'by-type': 'tool-panel-by-type',
  align: 'tool-panel-align',
  arrange: 'tool-panel-arrange',
  share: 'tool-panel-share',
};

interface ToolPanelValue {
  panel: ToolPanelId | null;
  setPanel: (panel: ToolPanelId | null) => void;
}

/** Defaults to "no panel", so `<PropertiesBar />` alone still shows the
 *  inspector — the provider is supplied by the studio shell. */
export const ToolPanelContext = createContext<ToolPanelValue>({
  panel: null,
  setPanel: () => {},
});

export function useToolPanel(): ToolPanelValue {
  return useContext(ToolPanelContext);
}

// ─── Component icons + labels ───────────────────────────────────────────────

type IconComponent = LucideIcon;

/** Icon per creation tool, so the primary row is recognisable at a glance. */
export const KIND_ICONS: Partial<Record<ComponentKind, IconComponent>> = {
  heading: PenLine,
  subheading: PenLine,
  paragraph: ListIcon,
  list: ListIcon,
  'numbered-list': ListOrdered,
  caption: ListIcon,
  quote: ListIcon,
  label: ListIcon,
  image: ImageIcon,
  'image-slot': ImageIcon,
  'media-frame': ImageIcon,
  rect: Square,
  'rounded-rect': Square,
  circle: Circle,
  ellipse: Circle,
  polygon: Circle,
  line: Spline,
  arrow: Waypoints,
  divider: Minus,
  table: TableIcon,
  'bar-chart': BarChart3,
  'line-chart': Spline,
  'pie-chart': PieChart,
  'donut-chart': PieChart,
  'area-chart': Spline,
  timeline: Workflow,
  flowchart: Workflow,
  'diagram-node': BoxSelect,
  'diagram-connector': Waypoints,
};

/** Component names are the Studio's most visible text, so they are keyed
 *  rather than falling back to the registry's English label. */
export const KIND_LABEL_KEYS: Record<ComponentKind, MessageKey> = {
  heading: 'studio.kind.heading',
  subheading: 'studio.kind.subheading',
  paragraph: 'studio.kind.paragraph',
  caption: 'studio.kind.caption',
  quote: 'studio.kind.quote',
  label: 'studio.kind.label',
  list: 'studio.kind.list',
  'numbered-list': 'studio.kind.numbered-list',
  rect: 'studio.kind.rect',
  'rounded-rect': 'studio.kind.rounded-rect',
  circle: 'studio.kind.circle',
  ellipse: 'studio.kind.ellipse',
  line: 'studio.kind.line',
  arrow: 'studio.kind.arrow',
  polygon: 'studio.kind.polygon',
  divider: 'studio.kind.divider',
  image: 'studio.kind.image',
  'image-slot': 'studio.kind.image-slot',
  'media-frame': 'studio.kind.media-frame',
  table: 'studio.kind.table',
  'bar-chart': 'studio.kind.bar-chart',
  'line-chart': 'studio.kind.line-chart',
  'pie-chart': 'studio.kind.pie-chart',
  'donut-chart': 'studio.kind.donut-chart',
  'area-chart': 'studio.kind.area-chart',
  'stat-card': 'studio.kind.stat-card',
  metric: 'studio.kind.metric',
  timeline: 'studio.kind.timeline',
  'slide-title': 'studio.kind.slide-title',
  header: 'studio.kind.header',
  footer: 'studio.kind.footer',
  'page-number': 'studio.kind.page-number',
  citation: 'studio.kind.citation',
  callout: 'studio.kind.callout',
  'diagram-node': 'studio.kind.diagram-node',
  'diagram-connector': 'studio.kind.diagram-connector',
  flowchart: 'studio.kind.flowchart',
  html: 'studio.kind.html',
};

export function kindLabel(t: TranslateFn, kind: ComponentKind): string {
  return t(KIND_LABEL_KEYS[kind]);
}

/** Tools promoted to the toolbar row; everything else lives in the panel. */
export const PRIMARY_TOOLS: ComponentKind[] = [
  'heading',
  'subheading',
  'paragraph',
  'list',
  'image',
  'rect',
  'ellipse',
  'line',
  'arrow',
  'table',
  'bar-chart',
  'timeline',
  'flowchart',
];

const CATEGORIES = ['text', 'shape', 'media', 'data', 'chrome', 'diagram'] as const;
type Category = (typeof CATEGORIES)[number];

const CATEGORY_KEYS: Record<Category, MessageKey> = {
  text: 'studio.cat.text',
  shape: 'studio.cat.shape',
  media: 'studio.cat.media',
  data: 'studio.cat.data',
  chrome: 'studio.cat.chrome',
  diagram: 'studio.cat.diagram',
};

const PANEL_TITLE: Record<ToolPanelId, MessageKey> = {
  insert: 'studio.panel.insert',
  'by-type': 'studio.panel.byType',
  align: 'studio.panel.align',
  arrange: 'studio.panel.arrange',
  share: 'studio.share.title',
};

// ─── Panel body pieces ──────────────────────────────────────────────────────

/** One row in a panel list: the same density and affordance as a menu item,
 *  but a normal button — these are controls in a surface, not a menu. */
function Choice({
  icon,
  label,
  hint,
  onClick,
  disabled,
  grid,
}: {
  icon?: React.ReactNode;
  label: string;
  hint?: string;
  onClick: () => void;
  disabled?: boolean;
  grid?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex w-full items-center gap-2 rounded-[5px] px-2 py-1.5 text-start text-xs transition-colors duration-100',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-900/50 dark:focus-visible:ring-slate-100/50',
        'disabled:pointer-events-none disabled:opacity-35',
        'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
        grid && 'border border-slate-200/70 dark:border-slate-800/70',
      )}
    >
      {icon != null && (
        <span className="flex h-4 w-4 shrink-0 items-center justify-center text-slate-400">{icon}</span>
      )}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {hint && <span className="shrink-0 text-[10px] text-slate-400">{hint}</span>}
    </button>
  );
}

// ─── Image import ───────────────────────────────────────────────────────────
// Inserting an image opens the file picker and uploads straight into the new
// element, instead of dropping an empty placeholder the user must fill in a
// second step. The placeholder path stays available via image slots.
export function useInsertImage(): { pickImage: () => void; imageInput: React.ReactNode } {
  const studio = useStudio();
  const inputRef = React.useRef<HTMLInputElement>(null);
  return {
    pickImage: () => inputRef.current?.click(),
    imageInput: (
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void studio.uploadFor({ kind: 'new' }, f);
          e.target.value = '';
        }}
      />
    ),
  };
}

// ─── The panel ──────────────────────────────────────────────────────────────

export function ToolPanelContent({
  panel,
  onClose,
}: {
  panel: ToolPanelId;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { doc, selection, dispatch } = usePresentationStore();
  const studio = useStudio();
  const defs = listComponentDefs();

  const slideId = selection.slideId;
  const ids = selection.elementIds;
  const hasSelection = ids.length > 0;
  const single = ids.length === 1;
  const anyUnlocked = React.useMemo(() => {
    const slide = doc.slides.find((s) => s.id === selection.slideId);
    if (!slide || ids.length === 0) return true;
    return slide.elements.some((e) => ids.includes(e.id) && !e.locked);
  }, [doc.slides, selection.slideId, ids]);

  const { pickImage, imageInput } = useInsertImage();

  const insert = (kind: ComponentKind) => {
    if (!slideId) return;
    // Images import a file straight into the new element (upload, place,
    // select, move, resize and persist all flow through the stored URL).
    if (kind === 'image') { pickImage(); return; }
    dispatch({
      type: 'add_element',
      label: `Insert ${kind}`,
      // Cascade slightly so repeated inserts never land invisibly on top.
      payload: { slideId, kind, x: 160 + (ids.length % 5) * 24, y: 140 + (ids.length % 4) * 24 },
    });
  };

  const insertChoice = (kind: ComponentKind, grid: boolean) => {
    const Icon = KIND_ICONS[kind];
    return (
      <Choice
        key={kind}
        grid={grid}
        label={kindLabel(t, kind)}
        icon={Icon ? <Icon size={13} strokeWidth={1.75} /> : undefined}
        disabled={!slideId}
        onClick={() => insert(kind)}
      />
    );
  };

  const primary = PRIMARY_TOOLS.filter((k) => defs.some((d) => d.kind === k));
  const rest = defs.filter((d) => !primary.includes(d.kind as ComponentKind));

  let body: React.ReactNode = null;
  if (panel === 'insert') {
    body = (
      <div className="grid grid-cols-2 gap-1 p-3">
        {imageInput}
        {rest.map((d) => insertChoice(d.kind as ComponentKind, true))}
      </div>
    );
  } else if (panel === 'by-type') {
    body = (
      <>
        {imageInput}
        {CATEGORIES.map((c) => {
          const kinds = defs.filter((d) => d.category === c);
          if (kinds.length === 0) return null;
          return (
            <PanelSection key={c} title={t(CATEGORY_KEYS[c])} dense>
              <div className="grid grid-cols-2 gap-1">
                {kinds.map((d) => insertChoice(d.kind as ComponentKind, true))}
              </div>
            </PanelSection>
          );
        })}
      </>
    );
  } else if (panel === 'align') {
    body = (
      <div className="p-3">
        {hasSelection && slideId ? (
          <AlignmentGrid slideId={slideId} ids={ids} />
        ) : (
          <p className="px-1 text-[11px] leading-relaxed text-slate-400">{t('studio.panel.noSelection')}</p>
        )}
      </div>
    );
  } else if (panel === 'share') {
    body = <SharePanel presentationId={studio.presentationId} />;
  } else {
    body = (
      <>
        <PanelSection title={t('studio.arrange.order')} dense>
          <div className="space-y-0.5">
            <Choice
              label={t('studio.arrange.front')}
              icon={<MoveUp size={13} strokeWidth={1.75} />}
              disabled={!single}
              onClick={() => slideId && dispatch({ type: 'set_layer', label: t('studio.arrange.front'), payload: { slideId, elementId: ids[0], op: 'front' } })}
            />
            <Choice
              label={t('studio.arrange.forward')}
              hint="Ctrl+]"
              icon={<ArrowRight size={13} strokeWidth={1.75} />}
              disabled={!single}
              onClick={() => slideId && dispatch({ type: 'set_layer', label: t('studio.arrange.forward'), payload: { slideId, elementId: ids[0], op: 'forward' } })}
            />
            <Choice
              label={t('studio.arrange.backward')}
              hint="Ctrl+["
              icon={<ArrowRight size={13} strokeWidth={1.75} className="-scale-x-100" />}
              disabled={!single}
              onClick={() => slideId && dispatch({ type: 'set_layer', label: t('studio.arrange.backward'), payload: { slideId, elementId: ids[0], op: 'backward' } })}
            />
            <Choice
              label={t('studio.arrange.back')}
              icon={<MoveDown size={13} strokeWidth={1.75} />}
              disabled={!single}
              onClick={() => slideId && dispatch({ type: 'set_layer', label: t('studio.arrange.back'), payload: { slideId, elementId: ids[0], op: 'back' } })}
            />
          </div>
        </PanelSection>
        <PanelSection title={t('studio.arrange.selection')} dense>
          <div className="space-y-0.5">
            <Choice
              label={t('studio.arrange.duplicate')}
              hint="Ctrl+D"
              icon={<Copy size={13} strokeWidth={1.75} />}
              disabled={!hasSelection}
              onClick={() => slideId && dispatch({ type: 'duplicate_element', label: t('studio.arrange.duplicate'), payload: { slideId, elementIds: ids } })}
            />
            <Choice
              label={anyUnlocked ? t('studio.arrange.lock') : t('studio.arrange.unlock')}
              hint="Ctrl+L"
              icon={anyUnlocked ? <Lock size={13} strokeWidth={1.75} /> : <LockOpen size={13} strokeWidth={1.75} />}
              disabled={!slideId || !hasSelection}
              onClick={() => slideId && dispatch({ type: 'set_lock', label: anyUnlocked ? t('studio.arrange.lock') : t('studio.arrange.unlock'), payload: { slideId, elementIds: ids, locked: anyUnlocked } })}
            />
            <Choice
              label={t('studio.arrange.hide')}
              icon={<ImageOff size={13} strokeWidth={1.75} />}
              disabled={!slideId || !hasSelection}
              onClick={() => slideId && dispatch({ type: 'set_hidden', label: t('studio.arrange.hide'), payload: { slideId, elementIds: ids, hidden: true } })}
            />
          </div>
        </PanelSection>
      </>
    );
  }

  return (
    <div data-testid="tool-panel" data-panel={panel}>
      <div className="flex items-center gap-1 border-b border-slate-200/80 px-3 py-2 dark:border-slate-800/80">
        <h3 className="min-w-0 flex-1 truncate text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
          {t(PANEL_TITLE[panel])}
        </h3>
        <ToolButton
          label={t('studio.panel.close')}
          ariaLabel={t('studio.panel.close')}
          size="xs"
          iconOnly
          tip="bottom"
          onClick={onClose}
          icon={<X size={14} strokeWidth={2} aria-hidden="true" />}
        />
      </div>
      {body}
    </div>
  );
}
