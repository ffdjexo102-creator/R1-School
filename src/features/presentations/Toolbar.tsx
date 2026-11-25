// ─── R1 Presentation Studio: tool + arrange toolbar ──────────────────────────
// "What I can do" in one dense, quiet row, grouped by intent:
//
//   insert · history · align · arrange · select state · view · present
//
// Icon-led, tooltipped, one primary action (Present). Every button dispatches
// the same commands the editor has always used, so the tool surface grows
// without a second code path.
//
// Insert / By type / Align / Arrange do not open floating dropdowns — they
// open a panel in the right-hand properties surface (see tool-panels.tsx), so
// the controls stay visible while they are used and never clip against the
// toolbar's horizontal scroll.

'use client';

import React from 'react';
import { listComponentDefs } from '@/lib/presentations/registry';
import type { ComponentKind } from '@/lib/presentations/schema';
import { usePresentationStore } from './store';
import {
  AlignCenterHorizontal, Eye, GripVertical, LayoutGrid, MoveUp,
  Redo2, ScanLine, Trash2, Undo2,
} from 'lucide-react';
import { ToolButton, ToolDivider } from './editor-ui';
import { useI18n } from '@/lib/i18n/provider';
import { KIND_ICONS, PRIMARY_TOOLS, kindLabel, useInsertImage, useToolPanel, type ToolPanelId } from './tool-panels';

export interface ToolbarProps {
  onPresent?: () => void;
  onOpenHistory?: () => void;
  onToggleProperties?: () => void;
  propertiesOpen?: boolean;
  onToggleAgent?: () => void;
  agentOpen?: boolean;
  mode?: 'slide' | 'code';
  onToggleMode?: () => void;
}

/** Reveals the tool panel; the studio shell also raises the properties dock. */
function useToolPanelDisclosure() {
  const { panel, setPanel } = useToolPanel();
  return {
    panel,
    toggle: (id: ToolPanelId) => setPanel(panel === id ? null : id),
  };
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
  const { doc, selection, dispatch, undo, redo, canUndo, canRedo, guidesVisible, setGuidesVisible, readOnly } = usePresentationStore();
  const { t } = useI18n();
  const { panel, toggle } = useToolPanelDisclosure();

  const defs = listComponentDefs();
  const primary = PRIMARY_TOOLS.filter((k) => defs.some((d) => d.kind === k));

  const slideId = selection.slideId;
  const ids = selection.elementIds;
  const hasSelection = ids.length > 0;

  const { pickImage, imageInput } = useInsertImage();

  const insert = (kind: ComponentKind) => {
    if (!slideId) return;
    // Images import a file straight into the new element (see tool-panels).
    if (kind === 'image') { pickImage(); return; }
    dispatch({
      type: 'add_element',
      label: `Insert ${kind}`,
      // Cascade slightly so repeated inserts never land invisibly on top.
      payload: { slideId, kind, x: 160 + (ids.length % 5) * 24, y: 140 + (ids.length % 4) * 24 },
    });
  };

  /** Shared attributes so a panel button reads as a disclosure, not a menu. */
  const disclosure = (id: ToolPanelId) => ({
    'aria-expanded': panel === id,
    'aria-controls': `studio-tool-${id}`,
    onClick: () => toggle(id),
  });

  // Read-only (shared view/comment): viewing chrome only — no insert,
  // history, align, arrange or delete affordances. Presenting stays.
  if (readOnly) {
    return (
      <div
        className="r1-scroll-none flex h-11 shrink-0 items-center gap-0.5 overflow-x-auto px-2 md:h-9"
        data-testid="studio-toolbar"
        role="toolbar"
        aria-label={t('studio.tools.toolbar')}
      >
        <ToolButton
          label={t('studio.tools.snapGuides')}
          iconOnly
          active={guidesVisible}
          onClick={() => setGuidesVisible(!guidesVisible)}
          icon={<ScanLine size={15} strokeWidth={1.75} />}
        />
        <span className="ms-auto flex shrink-0 items-center gap-0.5 ps-2">
          {onToggleProperties && (
            <ToolButton
              label={propertiesOpen ? t('studio.chrome.hideProperties') : t('studio.tools.properties')}
              iconOnly
              active={propertiesOpen}
              onClick={onToggleProperties}
              tip="left"
              icon={<Eye size={15} strokeWidth={1.75} />}
            />
          )}
          {onPresent && (
            <ToolButton
              label={t('studio.tools.present')}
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

  return (
    <div
      className="r1-scroll-none flex h-11 shrink-0 items-center gap-0.5 overflow-x-auto px-2 md:h-9"
      data-testid="studio-toolbar"
      role="toolbar"
      aria-label={t('studio.tools.toolbar')}
    >
      <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label={t('studio.tools.insert')}>
        {imageInput}
        {primary.map((kind) => {
          const Icon = KIND_ICONS[kind];
          const name = kindLabel(t, kind);
          return (
            <ToolButton
              key={kind}
              label={name}
              ariaLabel={t('studio.tools.insertItem', { name })}
              iconOnly
              disabled={!slideId}
              onClick={() => insert(kind)}
              icon={Icon ? <Icon size={15} strokeWidth={1.75} /> : undefined}
            />
          );
        })}
        <ToolButton
          label={t('studio.tools.insert')}
          iconOnly
          {...disclosure('insert')}
          icon={
            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          }
        />
        <ToolButton
          label={t('studio.tools.byType')}
          iconOnly
          disabled={!slideId}
          {...disclosure('by-type')}
          icon={<LayoutGrid size={14} strokeWidth={1.75} />}
        />
      </div>

      <ToolDivider />

      <ToolButton
        label={t('studio.tools.undo')}
        keys="Ctrl+Z"
        iconOnly
        disabled={!canUndo}
        onClick={undo}
        icon={<Undo2 size={15} strokeWidth={1.75} />}
      />
      <ToolButton
        label={t('studio.tools.redo')}
        keys="Ctrl+Shift+Z"
        iconOnly
        disabled={!canRedo}
        onClick={redo}
        icon={<Redo2 size={15} strokeWidth={1.75} />}
      />

      <ToolDivider />

      <ToolButton
        label={t('studio.tools.align')}
        iconOnly
        disabled={!hasSelection}
        {...disclosure('align')}
        icon={<AlignCenterHorizontal size={15} strokeWidth={1.75} />}
      />

      <ToolButton
        label={t('studio.tools.group')}
        ariaLabel={t('studio.tools.groupAll')}
        keys="Ctrl+G"
        iconOnly
        disabled={ids.length < 2}
        onClick={() => slideId && dispatch({ type: 'group', label: t('studio.tools.group'), payload: { slideId, elementIds: ids } })}
        icon={<GripVertical size={15} strokeWidth={1.75} />}
      />

      <ToolButton
        label={t('studio.tools.arrange')}
        iconOnly
        disabled={!hasSelection}
        {...disclosure('arrange')}
        icon={<MoveUp size={15} strokeWidth={1.75} />}
      />

      <ToolButton
        label={t('studio.tools.delete')}
        keys="Del"
        iconOnly
        variant="danger"
        disabled={!slideId || !hasSelection}
        onClick={() => slideId && dispatch({ type: 'remove_element', label: t('studio.tools.delete'), payload: { slideId, elementIds: ids } })}
        icon={<Trash2 size={15} strokeWidth={1.75} />}
      />

      <ToolDivider />

      <ToolButton
        label={t('studio.tools.snapGuides')}
        iconOnly
        active={guidesVisible}
        onClick={() => setGuidesVisible(!guidesVisible)}
        icon={<ScanLine size={15} strokeWidth={1.75} />}
      />

      <span className="ms-auto flex shrink-0 items-center gap-1 ps-2">
        {onToggleAgent && (
          <ToolButton
            label={t('studio.tools.agent')}
            size="sm"
            active={agentOpen}
            onClick={onToggleAgent}
            tip="left"
            icon={<SparkIcon />}
          />
        )}
        {onToggleProperties && (
          <ToolButton
            label={propertiesOpen ? t('studio.chrome.hideProperties') : t('studio.tools.properties')}
            iconOnly
            active={propertiesOpen}
            onClick={onToggleProperties}
            tip="left"
            icon={<Eye size={15} strokeWidth={1.75} />}
          />
        )}
        {onOpenHistory && (
          <ToolButton
            label={t('studio.tools.history')}
            iconOnly
            onClick={onOpenHistory}
            tip="left"
            icon={<HistoryIcon />}
          />
        )}
        {onToggleMode && (
          <ToolButton
            label={mode === 'code' ? t('studio.tools.slideMode') : t('studio.tools.codingMode')}
            keys="Ctrl+E"
            active={mode === 'code'}
            onClick={onToggleMode}
            tip="left"
            icon={<CodeIcon />}
          />
        )}
        {onPresent && (
          <ToolButton
            label={t('studio.tools.present')}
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
