// ─── R1 Presentation Studio: tool + arrange toolbar ─────────────────────────
// "What I can do" in one dense, quiet row, grouped by intent:
//
//   insert · history · align · arrange · select state · view · present
//
// Icon-led, tooltipped, one primary action (Present). Every button dispatches
// the same commands the editor has always used, so the tool surface grows
// without a second code path.

'use client';

import React, { useMemo, useState } from 'react';
import { listComponentDefs } from '@/lib/presentations/registry';
import type { ComponentKind } from '@/lib/presentations/schema';
import { usePresentationStore } from './store';
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalDistributeCenter,
  AlignStartHorizontal, AlignStartVertical, AlignVerticalDistributeCenter, ArrowRight, MoveDown, MoveHorizontal,
  MoveUp, MoveVertical, BarChart3, BoxSelect, Circle, Copy, Eye, GripVertical, Image as ImageIcon, ImageOff,
  LayoutGrid, ListOrdered, List as ListIcon, Lock, LockOpen, Minus, PenLine, PieChart, Plus, Redo2,
  ScanLine, Spline, Square, Table as TableIcon, Trash2, Undo2, Waypoints, Workflow,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Menu, MenuDivider, MenuItem, MenuLabel, ToolButton, ToolDivider } from './editor-ui';

type IconComponent = LucideIcon;

/** Icon per creation tool, so the primary row is recognisable at a glance. */
const KIND_ICONS: Partial<Record<ComponentKind, IconComponent>> = {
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

const PRIMARY_TOOLS: ComponentKind[] = [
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

const CATEGORY_LABEL: Record<Category, string> = {
  text: 'Text',
  shape: 'Shapes',
  media: 'Media',
  data: 'Data',
  chrome: 'Slide furniture',
  diagram: 'Diagrams',
};

const ALIGN_OPS = [
  { op: 'left', label: 'Align left', icon: AlignStartVertical },
  { op: 'center-h', label: 'Align centre horizontally', icon: AlignCenterVertical },
  { op: 'right', label: 'Align right', icon: AlignEndVertical },
  { op: 'top', label: 'Align top', icon: AlignStartHorizontal },
  { op: 'center-v', label: 'Align centre vertically', icon: AlignCenterHorizontal },
  { op: 'bottom', label: 'Align bottom', icon: AlignEndHorizontal },
] as const;

export interface ToolbarProps {
  onPresent?: () => void;
  onOpenHistory?: () => void;
  onToggleProperties?: () => void;
  propertiesOpen?: boolean;
  onToggleAgent?: () => void;
  agentOpen?: boolean;
  mode?: 'slide' | 'html';
  onToggleMode?: () => void;
}

export function Toolbar({
  onPresent,
  onOpenHistory,
  onToggleProperties,
  propertiesOpen,
  onToggleAgent,
  agentOpen,
  mode,
  onToggleMode,
}: ToolbarProps) {
  const { doc, selection, dispatch, undo, redo, canUndo, canRedo, guidesVisible, setGuidesVisible } = usePresentationStore();
  // One menu at a time: opening a second toolbar menu closes the first, so two
  // dropdowns can never stack on top of each other.
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const toggleMenu = (id: string) => setOpenMenu((cur) => (cur === id ? null : id));
  const closeMenu = () => setOpenMenu(null);
  const insertOpen = openMenu === 'insert';
  const byTypeOpen = openMenu === 'by-type';
  const alignOpen = openMenu === 'align';
  const arrangeOpen = openMenu === 'arrange';

  const defs = listComponentDefs();
  const labelOf = (kind: ComponentKind) => defs.find((d) => d.kind === kind)?.label ?? kind;
  const primary = PRIMARY_TOOLS.filter((k) => defs.some((d) => d.kind === k));
  const rest = defs.filter((d) => !PRIMARY_TOOLS.includes(d.kind as ComponentKind));

  const slideId = selection.slideId;
  const ids = selection.elementIds;
  const hasSelection = ids.length > 0;
  const single = ids.length === 1;

  const anyUnlocked = useMemo(() => {
    const slide = doc.slides.find((s) => s.id === selection.slideId);
    if (!slide || ids.length === 0) return true;
    return slide.elements.some((e) => ids.includes(e.id) && !e.locked);
  }, [doc.slides, selection.slideId, ids]);

  const insert = (kind: ComponentKind) => {
    if (!slideId) return;
    dispatch({
      type: 'add_element',
      label: `Insert ${kind}`,
      // Cascade slightly so repeated inserts never land invisibly on top.
      payload: { slideId, kind, x: 160 + (ids.length % 5) * 24, y: 140 + (ids.length % 4) * 24 },
    });
    closeMenu();
  };

  const kinds = (c: Category) => defs.filter((d) => d.category === c);

  return (
    <div
      className="flex h-9 shrink-0 items-center gap-0.5 overflow-x-auto px-2"
      data-testid="studio-toolbar"
      role="toolbar"
      aria-label="Editor tools"
    >
      <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="Insert ▾">
        {primary.map((kind) => {
          const Icon = KIND_ICONS[kind];
          return (
            <ToolButton
              key={kind}
              label={labelOf(kind)}
              ariaLabel={`Insert ${labelOf(kind)}`}
              iconOnly
              disabled={!slideId}
              onClick={() => insert(kind)}
              icon={Icon ? <Icon size={15} strokeWidth={1.75} /> : undefined}
            />
          );
        })}
      </div>

      <Menu
        label="Insert ▾"
        open={insertOpen}
        onOpenChange={(v) => (v ? toggleMenu('insert') : closeMenu())}
        width="w-52"
        trigger={
          <ToolButton
            label="Insert ▾"
            aria-expanded={insertOpen}
            aria-haspopup="menu"
            onClick={() => toggleMenu('insert')}
            icon={<Plus size={14} strokeWidth={2} />}
          />
        }
      >
        {(close) => (
          <>
            <MenuLabel>More components</MenuLabel>
            {rest.map((d) => {
              const Icon = KIND_ICONS[d.kind as ComponentKind];
              return (
                <MenuItem
                  key={d.kind}
                  label={d.label}
                  icon={Icon ? <Icon size={13} strokeWidth={1.75} /> : undefined}
                  onClick={() => { insert(d.kind as ComponentKind); close(); }}
                />
              );
            })}
          </>
        )}
      </Menu>

      <Menu
        label="By type ▾"
        open={byTypeOpen}
        onOpenChange={(v) => (v ? toggleMenu('by-type') : closeMenu())}
        width="w-56"
        trigger={
          <ToolButton
            label="By type ▾"
            aria-expanded={byTypeOpen}
            aria-haspopup="menu"
            onClick={() => toggleMenu('by-type')}
            icon={<LayoutGrid size={14} strokeWidth={1.75} />}
          />
        }
      >
        {(close) => (
          <>
            {CATEGORIES.map((c, i) => (
              <div key={c}>
                {i > 0 && <MenuDivider />}
                <MenuLabel>{CATEGORY_LABEL[c]}</MenuLabel>
                {kinds(c).map((d) => {
                  const Icon = KIND_ICONS[d.kind as ComponentKind];
                  return (
                    <MenuItem
                      key={d.kind}
                      label={d.label}
                      icon={Icon ? <Icon size={13} strokeWidth={1.75} /> : undefined}
                      onClick={() => { insert(d.kind as ComponentKind); close(); }}
                    />
                  );
                })}
              </div>
            ))}
          </>
        )}
      </Menu>

      <ToolDivider />

      <ToolButton
        label="Undo"
        keys="Ctrl+Z"
        iconOnly
        disabled={!canUndo}
        onClick={undo}
        icon={<Undo2 size={15} strokeWidth={1.75} />}
      />
      <ToolButton
        label="Redo"
        keys="Ctrl+Shift+Z"
        iconOnly
        disabled={!canRedo}
        onClick={redo}
        icon={<Redo2 size={15} strokeWidth={1.75} />}
      />

      <ToolDivider />

      <Menu
        label="Align and distribute"
        open={alignOpen}
        onOpenChange={(v) => (v ? toggleMenu('align') : closeMenu())}
        width="w-[15.5rem]"
        trigger={
          <ToolButton
            label="Align and distribute"
            iconOnly
            disabled={!hasSelection}
            aria-haspopup="menu"
            aria-expanded={alignOpen}
            onClick={() => toggleMenu('align')}
            icon={<AlignCenterHorizontal size={15} strokeWidth={1.75} />}
          />
        }
      >
        {(close) => (
          <>
            <MenuLabel>Align</MenuLabel>
            <div className="grid grid-cols-3 gap-0.5 pb-1">
              {ALIGN_OPS.map((a) => (
                <ToolButton
                  key={a.op}
                  label={a.label}
                  iconOnly
                  variant="subtle"
                  onClick={() => {
                    if (slideId) dispatch({ type: 'align', label: `Align ${a.op}`, payload: { slideId, elementIds: ids, op: a.op } });
                    close();
                  }}
                  icon={<a.icon size={15} strokeWidth={1.75} />}
                />
              ))}
            </div>
            <MenuDivider />
            <MenuItem
              label="Distribute horizontally"
              icon={<AlignHorizontalDistributeCenter size={13} strokeWidth={1.75} />}
              disabled={ids.length < 3}
              onClick={() => { if (slideId) dispatch({ type: 'distribute', label: 'Distribute horizontally', payload: { slideId, elementIds: ids, orientation: 'horizontal' } }); close(); }}
            />
            <MenuItem
              label="Distribute vertically"
              icon={<AlignVerticalDistributeCenter size={13} strokeWidth={1.75} />}
              disabled={ids.length < 3}
              onClick={() => { if (slideId) dispatch({ type: 'distribute', label: 'Distribute vertically', payload: { slideId, elementIds: ids, orientation: 'vertical' } }); close(); }}
            />
            <MenuDivider />
            <MenuItem
              label="Stack into a row"
              icon={<MoveHorizontal size={13} strokeWidth={1.75} />}
              disabled={ids.length < 2}
              onClick={() => { if (slideId) dispatch({ type: 'stack', label: 'Stack horizontally', payload: { slideId, elementIds: ids, direction: 'row', gap: 16, align: 'start' } }); close(); }}
            />
            <MenuItem
              label="Stack into a column"
              icon={<MoveVertical size={13} strokeWidth={1.75} />}
              disabled={ids.length < 2}
              onClick={() => { if (slideId) dispatch({ type: 'stack', label: 'Stack vertically', payload: { slideId, elementIds: ids, direction: 'column', gap: 16, align: 'start' } }); close(); }}
            />
          </>
        )}
      </Menu>

      <ToolButton
        label="Group"
        ariaLabel="Group selected elements"
        keys="Ctrl+G"
        iconOnly
        disabled={ids.length < 2}
        onClick={() => slideId && dispatch({ type: 'group', label: 'Group', payload: { slideId, elementIds: ids } })}
        icon={<GripVertical size={15} strokeWidth={1.75} />}
      />

      <Menu
        label="Arrange"
        open={arrangeOpen}
        onOpenChange={(v) => (v ? toggleMenu('arrange') : closeMenu())}
        width="w-52"
        trigger={
          <ToolButton
            label="Arrange"
            iconOnly
            disabled={!hasSelection}
            aria-haspopup="menu"
            aria-expanded={arrangeOpen}
            onClick={() => toggleMenu('arrange')}
            icon={<MoveUp size={15} strokeWidth={1.75} />}
          />
        }
      >
        {(close) => (
          <>
            <MenuLabel>Order</MenuLabel>
            <MenuItem
              label="Bring to front"
              icon={<MoveUp size={13} strokeWidth={1.75} />}
              disabled={!single}
              onClick={() => { if (slideId) dispatch({ type: 'set_layer', label: 'Bring to front', payload: { slideId, elementId: ids[0], op: 'front' } }); close(); }}
            />
            <MenuItem
              label="Bring forward"
              hint="Ctrl+]"
              icon={<ArrowRight size={13} strokeWidth={1.75} />}
              disabled={!single}
              onClick={() => { if (slideId) dispatch({ type: 'set_layer', label: 'Bring forward', payload: { slideId, elementId: ids[0], op: 'forward' } }); close(); }}
            />
            <MenuItem
              label="Send backward"
              hint="Ctrl+["
              icon={<ArrowRight size={13} strokeWidth={1.75} className="-scale-x-100" />}
              disabled={!single}
              onClick={() => { if (slideId) dispatch({ type: 'set_layer', label: 'Send backward', payload: { slideId, elementId: ids[0], op: 'backward' } }); close(); }}
            />
            <MenuItem
              label="Send to back"
              icon={<MoveDown size={13} strokeWidth={1.75} />}
              disabled={!single}
              onClick={() => { if (slideId) dispatch({ type: 'set_layer', label: 'Send to back', payload: { slideId, elementId: ids[0], op: 'back' } }); close(); }}
            />
            <MenuDivider />
            <MenuLabel>Selection</MenuLabel>
            <MenuItem
              label="Duplicate"
              hint="Ctrl+D"
              icon={<Copy size={13} strokeWidth={1.75} />}
              disabled={!hasSelection}
              onClick={() => { if (slideId) dispatch({ type: 'duplicate_element', label: 'Duplicate', payload: { slideId, elementIds: ids } }); close(); }}
            />
            <MenuItem
              label={anyUnlocked ? 'Lock' : 'Unlock'}
              hint="Ctrl+L"
              icon={anyUnlocked ? <Lock size={13} strokeWidth={1.75} /> : <LockOpen size={13} strokeWidth={1.75} />}
              disabled={!slideId || !hasSelection}
              onClick={() => { if (slideId) dispatch({ type: 'set_lock', label: anyUnlocked ? 'Lock' : 'Unlock', payload: { slideId, elementIds: ids, locked: anyUnlocked } }); close(); }}
            />
            <MenuItem
              label="Hide"
              icon={<ImageOff size={13} strokeWidth={1.75} />}
              disabled={!slideId || !hasSelection}
              onClick={() => { if (slideId) dispatch({ type: 'set_hidden', label: 'Hide', payload: { slideId, elementIds: ids, hidden: true } }); close(); }}
            />
          </>
        )}
      </Menu>

      <ToolButton
        label="Delete"
        keys="Del"
        iconOnly
        variant="danger"
        disabled={!slideId || !hasSelection}
        onClick={() => slideId && dispatch({ type: 'remove_element', label: 'Delete', payload: { slideId, elementIds: ids } })}
        icon={<Trash2 size={15} strokeWidth={1.75} />}
      />

      <ToolDivider />

      <ToolButton
        label="Snap guides"
        iconOnly
        active={guidesVisible}
        onClick={() => setGuidesVisible(!guidesVisible)}
        icon={<ScanLine size={15} strokeWidth={1.75} />}
      />

      <span className="ml-auto flex shrink-0 items-center gap-1 pl-2">
        {onToggleAgent && (
          <ToolButton
            label="AI Agent"
            iconOnly
            active={agentOpen}
            onClick={onToggleAgent}
            tip="left"
            icon={<SparkIcon />}
          />
        )}
        {onToggleProperties && (
          <ToolButton
            label="Properties"
            iconOnly
            active={propertiesOpen}
            onClick={onToggleProperties}
            tip="left"
            icon={<Eye size={15} strokeWidth={1.75} />}
          />
        )}
        {onOpenHistory && (
          <ToolButton
            label="Version history"
            iconOnly
            onClick={onOpenHistory}
            tip="left"
            icon={<HistoryIcon />}
          />
        )}
        {onToggleMode && (
          <ToolButton
            label={mode === 'html' ? 'Slide mode' : 'HTML mode'}
            keys="Ctrl+E"
            active={mode === 'html'}
            onClick={onToggleMode}
            tip="left"
            icon={<CodeIcon />}
          />
        )}
        {onPresent && (
          <ToolButton
            label="Present"
            keys="F5"
            variant="primary"
            onClick={onPresent}
            tip="left"
            icon={<PresentationIcon />}
          />
        )}
      </span>
    </div>
  );
}

function CodeIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 6l-5 6 5 6M16 6l5 6-5 6" />
    </svg>
  );
}

function SparkIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l1.9 4.6 4.6 1.9-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z" />
      <path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
    </svg>
  );
}

function HistoryIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 9A9 9 0 1 1 3 12.5" />
      <path d="M3 4.5V9h4.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}

function PresentationIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="4" width="19" height="12.5" rx="1.6" />
      <path d="M12 16.5v3M9 20h6" />
    </svg>
  );
}
