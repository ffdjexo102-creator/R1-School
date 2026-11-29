/**
 * MobilePresentationEditor — the full Canva-inspired React Native + Expo
 * Presentation Editor orchestrating:
 *   - Compact PresentationTopBar (back guard, rename, sync status, undo/redo, present, more)
 *   - Dynamic 16:9 PresentationCanvas (zoom/pan, touch select/drag/resize/rotate, snap guides)
 *   - SlideFilmstrip (real miniature thumbnails, drag-and-drop reorder, + slide, Grid View)
 *   - ContextualToolBar / MainToolBar (portrait bottom bar & landscape vertical rail)
 *   - 3-state expandable ToolBottomSheet hosting Design, Elements, Text, Uploads,
 *     Layers, Property Inspectors, More, AI Assistant, Code & Notes, and Checkpoints
 *   - Keyboard-aware MobileTextEditor and multi-column SlideGridView
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Alert, BackHandler, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';

import { useTheme } from '@/design/theme';
import { useI18n } from '@/lib/i18n/provider';
import { copyTextToClipboard, shareTextFile } from '@/lib/native/media';

import {
  enableShareLink,
  exportDeckHtml,
  type ComponentKind,
  type DeckDocument,
  type PresentationElement,
} from '../deck-api';
import {
  addSlide,
  deleteSlide,
  deleteSlides,
  duplicateSlide,
  duplicateSlides,
  renameSlide,
  reorderSlideToIndex,
  setBackground,
  setSlideBackgroundImage,
  setSlideNotes,
  setSlideSource,
  setSlideTransition,
  setTitle,
  slidesOf,
  toggleHidden,
  visibleSlides,
} from '../deck';
import {
  addElementToSlide,
  addSlideWithLayout,
  alignElementsOnSlide,
  applyDeckTheme,
  applyLayoutToSlide,
  classifyElement,
  deleteElements,
  distributeElementsOnSlide,
  duplicateElements,
  findElement,
  groupElementsOnSlide,
  reorderElementLayer,
  sortedElementsOf,
  specForKind,
  toggleElementHidden,
  toggleElementLock,
  ungroupElementsOnSlide,
  updateElementAppearance,
  updateElementGeometry,
  updateElementImage,
  updateElementText,
  updateElementTextStyle,
  getElementLabel,
} from '../elements';
import { usePresentationEditor, type EditorPanelId } from '../usePresentationEditor';
import { PresentModal } from './SlidePreview';
import { PresentationTopBar } from './PresentationTopBar';
import { PresentationCanvas, moveElementsByDelta } from './PresentationCanvas';
import { SlideFilmstrip } from './SlideFilmstrip';
import { MainToolBar } from './MainToolBar';
import { ContextualToolBar, type ContextualActionId } from './ContextualToolBar';
import { ToolBottomSheet } from './ToolBottomSheet';
import { MobileTextEditor } from './MobileTextEditor';
import { SlideGridView } from './SlideGridView';
import { DesignPanel } from './panels/DesignPanel';
import { ElementsPanel } from './panels/ElementsPanel';
import { TextPanel } from './panels/TextPanel';
import { UploadsPanel } from './panels/UploadsPanel';
import { LayersPanel } from './panels/LayersPanel';
import { PropertyInspectorSheet } from './panels/PropertyInspectorSheet';
import {
  AiStudioSheet,
  CheckpointsSheet,
  CodeAndNotesSheet,
  MorePanel,
} from './panels/MorePanel';

export interface MobilePresentationEditorProps {
  deckId: string;
  serverDocument: DeckDocument;
  version: number;
  selectedSlideId: string | null;
  onSelectSlide: (slideId: string | null) => void;
  onReloadFromServer: () => void;
}

export function MobilePresentationEditor({
  deckId,
  serverDocument,
  version,
  selectedSlideId,
  onSelectSlide,
  onReloadFromServer,
}: MobilePresentationEditorProps) {
  const { theme } = useTheme();
  const { t } = useI18n();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const editor = usePresentationEditor({
    deckId,
    serverDocument,
    initialVersion: version,
    selectedSlideId,
    onSelectSlide,
    onReloadFromServer,
  });

  const [uploadTarget, setUploadTarget] = useState<'insert' | 'replace' | 'background'>('insert');
  const [shareMessage, setShareMessage] = useState<string | null>(null);

  const slides = slidesOf(editor.doc);
  const visible = visibleSlides(editor.doc);
  const activeSlide = editor.activeSlide;
  const activeSlideId = editor.activeSlideId;
  const safeTitle = typeof editor.doc.title === 'string' ? editor.doc.title : '';

  const selectedElements: PresentationElement[] = activeSlide
    ? sortedElementsOf(activeSlide).filter((el) => editor.selectedElementIds.includes(el.id))
    : [];
  const primarySelected = selectedElements.length === 1 ? selectedElements[0] : null;
  const editingElement =
    editor.editingTextElementId && activeSlide
      ? findElement(activeSlide, editor.editingTextElementId)
      : null;

  // Sync fresh server payload when user explicitly reloads and draft isn't diverged.
  useEffect(() => {
    if (!editor.dirty && version !== editor.serverVersion) {
      editor.syncFromServer(serverDocument, version);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, serverDocument]);

  // ── Leave Guard & Android Hardware Back ────────────────────────────────────
  const handleExitAttempt = useCallback(() => {
    if (editor.editingTextElementId) {
      editor.previewDocument(null);
      editor.setEditingTextElementId(null);
      return true;
    }
    if (editor.activePanel !== null) {
      editor.closePanel();
      return true;
    }
    if (editor.viewMode === 'grid') {
      editor.setViewMode('editor');
      return true;
    }
    if (editor.selectedElementIds.length > 0) {
      editor.selectElements([]);
      return true;
    }

    if (!editor.dirty) {
      router.back();
      return true;
    }

    Alert.alert(
      t('presentations.editor.leaveUnsavedTitle'),
      t('presentations.editor.leaveUnsavedBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('presentations.editor.discardExit'),
          style: 'destructive',
          onPress: () => router.back(),
        },
        {
          text: t('presentations.editor.saveAndExit'),
          onPress: () => {
            void editor.saveNow().then((ok) => {
              if (ok) router.back();
            });
          },
        },
      ],
    );
    return true;
  }, [editor, t]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', handleExitAttempt);
    return () => sub.remove();
  }, [handleExitAttempt]);

  // ── Element Insertion Helpers ──────────────────────────────────────────────
  const insertElement = (kind: ComponentKind, overrides?: Partial<PresentationElement>) => {
    const targetSlideId = activeSlideId ?? slides[0]?.id;
    if (!targetSlideId) return;
    const { document: nextDoc, elementId } = addElementToSlide(
      editor.committedDoc,
      targetSlideId,
      kind,
      overrides,
    );
    editor.commitDocument(nextDoc, `Add ${kind}`);
    editor.selectElements([elementId]);
    editor.closePanel();
  };

  // ── Slide Actions ──────────────────────────────────────────────────────────
  const handleAddSlide = () => {
    const res = addSlide(editor.committedDoc, activeSlideId ?? undefined);
    editor.commitDocument(res.document, 'Add slide');
    editor.selectSlide(res.slideId);
  };

  const handleDuplicateSlide = (slideId: string) => {
    const res = duplicateSlide(editor.committedDoc, slideId);
    editor.commitDocument(res.document, 'Duplicate slide');
    editor.selectSlide(res.slideId);
  };

  const handleDeleteSlide = (slideId: string) => {
    if (slides.length <= 1) return;
    const idx = slides.findIndex((s) => s.id === slideId);
    const nextDoc = deleteSlide(editor.committedDoc, slideId);
    editor.commitDocument(nextDoc, 'Delete slide');
    if (activeSlideId === slideId) {
      const remaining = slidesOf(nextDoc);
      editor.selectSlide(remaining[Math.max(0, idx - 1)]?.id ?? remaining[0]?.id ?? null);
    }
  };

  // ── Contextual Toolbar Actions ─────────────────────────────────────────────
  const handleContextualAction = (action: ContextualActionId) => {
    if (!activeSlideId) return;

    if (action === 'done') {
      editor.selectElements([]);
      editor.setMultiSelectMode(false);
      editor.closePanel();
      return;
    }

    if (action === 'multi-toggle') {
      editor.setMultiSelectMode((m) => !m);
      return;
    }

    if (action === 'edit-text' && primarySelected) {
      editor.closePanel();
      editor.setEditingTextElementId(primarySelected.id);
      return;
    }

    if (action === 'replace-image') {
      setUploadTarget('replace');
      editor.openPanel('uploads', 'half');
      return;
    }

    if (action === 'layers') {
      editor.openPanel('layers', 'half');
      return;
    }

    if (action === 'duplicate') {
      const res = duplicateElements(
        editor.committedDoc,
        activeSlideId,
        editor.selectedElementIds,
      );
      editor.commitDocument(res.document, 'Duplicate element');
      if (res.elementIds.length > 0) editor.selectElements(res.elementIds);
      return;
    }

    if (action === 'delete') {
      const next = deleteElements(
        editor.committedDoc,
        activeSlideId,
        editor.selectedElementIds,
      );
      editor.commitDocument(next, 'Delete element');
      editor.selectElements([]);
      editor.closePanel();
      return;
    }

    if (action === 'lock' && primarySelected) {
      editor.commitDocument(
        toggleElementLock(editor.committedDoc, activeSlideId, primarySelected.id),
        'Toggle lock',
      );
      return;
    }

    if (action === 'flip-h' && primarySelected) {
      editor.commitDocument(
        updateElementImage(editor.committedDoc, activeSlideId, primarySelected.id, {
          flipX: !primarySelected.metadata?.flipX,
        }),
        'Flip horizontal',
      );
      return;
    }

    if (action === 'flip-v' && primarySelected) {
      editor.commitDocument(
        updateElementImage(editor.committedDoc, activeSlideId, primarySelected.id, {
          flipY: !primarySelected.metadata?.flipY,
        }),
        'Flip vertical',
      );
      return;
    }

    if (action === 'group') {
      const res = groupElementsOnSlide(
        editor.committedDoc,
        activeSlideId,
        editor.selectedElementIds,
      );
      if (res.groupId) editor.commitDocument(res.document, 'Group elements');
      return;
    }

    if (action === 'ungroup' && primarySelected === null && selectedElements[0]?.groupId) {
      editor.commitDocument(
        ungroupElementsOnSlide(
          editor.committedDoc,
          activeSlideId,
          selectedElements[0].groupId,
        ),
        'Ungroup elements',
      );
      return;
    }

    if (action.startsWith('prop-')) {
      const panelId = action as EditorPanelId;
      if (editor.activePanel === panelId) editor.closePanel();
      else editor.openPanel(panelId, 'half');
    }
  };

  // ── More Actions (Share & HTML Export) ─────────────────────────────────────
  const handleShareLink = async () => {
    setShareMessage(null);
    try {
      const sharing = await enableShareLink(deckId);
      if (sharing.url) {
        await copyTextToClipboard(sharing.url);
        setShareMessage(t('presentations.linkCopied'));
      }
    } catch {
      setShareMessage(t('presentations.shareError'));
    }
  };

  const handleExportHtml = async () => {
    setShareMessage(null);
    try {
      const html = await exportDeckHtml(deckId);
      const slug = (safeTitle || 'presentation').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      await shareTextFile({
        filename: `${slug || 'presentation'}.html`,
        content: html,
        mimeType: 'text/html',
        dialogTitle: safeTitle || t('presentations.title'),
      });
    } catch {
      setShareMessage(t('error.unknown'));
    }
  };

  // ── Sheet Title Mapping ────────────────────────────────────────────────────
  const sheetTitle = (() => {
    switch (editor.activePanel) {
      case 'design':
        return t('presentations.editor.toolDesign');
      case 'elements':
        return t('presentations.editor.toolElements');
      case 'text':
        return t('presentations.editor.toolText');
      case 'uploads':
        return t('presentations.editor.toolUploads');
      case 'layers':
        return t('presentations.editor.toolLayers');
      case 'more':
        return t('presentations.editor.toolMore');
      case 'ai':
        return t('presentations.agentSection');
      case 'code':
        return t('presentations.editor.codeAndNotes');
      case 'checkpoints':
        return t('presentations.checkpoints');
      case 'prop-color':
        return t('presentations.editor.ctxColor');
      case 'prop-font':
        return t('presentations.editor.ctxFont');
      case 'prop-size':
        return t('presentations.editor.ctxSize');
      case 'prop-format':
        return t('presentations.editor.ctxFormat');
      case 'prop-border':
        return t('presentations.editor.ctxBorder');
      case 'prop-opacity':
        return t('presentations.editor.ctxOpacity');
      case 'prop-crop':
        return t('presentations.editor.ctxCrop');
      case 'prop-rotate':
        return t('presentations.editor.ctxRotate');
      case 'prop-position':
        return t('presentations.editor.ctxPosition');
      default:
        return '';
    }
  })();

  const renderSheetContent = () => {
    if (!editor.activePanel) return null;

    switch (editor.activePanel) {
      case 'design':
        return (
          <DesignPanel
            currentTheme={editor.doc.theme}
            activeSlide={activeSlide}
            onApplyTheme={(def) => {
              editor.commitDocument(applyDeckTheme(editor.committedDoc, def), `Theme: ${def.name}`);
            }}
            onApplyLayoutToSlide={(layoutId) => {
              if (!activeSlideId) return;
              editor.commitDocument(
                applyLayoutToSlide(editor.committedDoc, activeSlideId, layoutId),
                `Layout: ${layoutId}`,
              );
              editor.selectElements([]);
              editor.closePanel();
            }}
            onAddSlideWithLayout={(layoutId) => {
              const res = addSlideWithLayout(
                editor.committedDoc,
                layoutId,
                activeSlideId ?? undefined,
              );
              editor.commitDocument(res.document, `Add ${layoutId} slide`);
              editor.selectSlide(res.slideId);
              editor.closePanel();
            }}
            onSetBackgroundColor={(color) => {
              if (!activeSlideId) return;
              editor.commitDocument(
                setBackground(editor.committedDoc, activeSlideId, color),
                'Background color',
              );
            }}
            onOpenBackgroundImagePicker={() => {
              setUploadTarget('background');
              editor.openPanel('uploads', 'half');
            }}
            onClearBackgroundImage={() => {
              if (!activeSlideId) return;
              editor.commitDocument(
                setSlideBackgroundImage(editor.committedDoc, activeSlideId, undefined),
                'Remove background image',
              );
            }}
            onSetTransition={(tr) => {
              if (!activeSlideId) return;
              editor.commitDocument(
                setSlideTransition(editor.committedDoc, activeSlideId, tr),
                'Slide transition',
              );
            }}
          />
        );

      case 'elements':
        return <ElementsPanel onInsertElement={(kind) => insertElement(kind)} />;

      case 'text':
        return <TextPanel onInsertText={(kind) => insertElement(kind)} />;

      case 'uploads': {
        const replaceLabel =
          uploadTarget === 'replace' &&
          primarySelected &&
          classifyElement(primarySelected) === 'image'
            ? getElementLabel(primarySelected)
            : uploadTarget === 'background'
              ? t('presentations.editor.background')
              : null;
        return (
          <UploadsPanel
            deckId={deckId}
            doc={editor.committedDoc}
            recentUploads={editor.recentUploads}
            replaceTargetLabel={replaceLabel}
            onUploaded={editor.recordUpload}
            onSelectImageUrl={(url) => {
              if (!activeSlideId) return;
              if (uploadTarget === 'background') {
                editor.commitDocument(
                  setSlideBackgroundImage(editor.committedDoc, activeSlideId, url),
                  'Background image',
                );
                setUploadTarget('insert');
                editor.closePanel();
                return;
              }
              if (
                uploadTarget === 'replace' &&
                primarySelected &&
                (classifyElement(primarySelected) === 'image' ||
                  primarySelected.kind === 'media-frame')
              ) {
                editor.commitDocument(
                  updateElementImage(editor.committedDoc, activeSlideId, primarySelected.id, {
                    imageUrl: url,
                  }),
                  'Replace image',
                );
                setUploadTarget('insert');
                editor.closePanel();
                return;
              }
              insertElement('image', { imageUrl: url });
            }}
          />
        );
      }

      case 'layers':
        return (
          <LayersPanel
            slide={activeSlide}
            selectedElementIds={editor.selectedElementIds}
            onSelectElement={(id) => editor.selectElements([id])}
            onMoveLayer={(elId, dir) => {
              if (!activeSlideId) return;
              editor.commitDocument(
                reorderElementLayer(editor.committedDoc, activeSlideId, elId, dir),
                'Reorder layer',
              );
            }}
            onToggleHidden={(elId) => {
              if (!activeSlideId) return;
              editor.commitDocument(
                toggleElementHidden(editor.committedDoc, activeSlideId, elId),
                'Toggle visibility',
              );
            }}
            onToggleLock={(elId) => {
              if (!activeSlideId) return;
              editor.commitDocument(
                toggleElementLock(editor.committedDoc, activeSlideId, elId),
                'Toggle lock',
              );
            }}
            onDuplicate={(elId) => {
              if (!activeSlideId) return;
              const res = duplicateElements(editor.committedDoc, activeSlideId, [elId]);
              editor.commitDocument(res.document, 'Duplicate element');
              if (res.elementIds[0]) editor.selectElements([res.elementIds[0]]);
            }}
            onDelete={(elId) => {
              if (!activeSlideId) return;
              editor.commitDocument(
                deleteElements(editor.committedDoc, activeSlideId, [elId]),
                'Delete element',
              );
              editor.selectElements([]);
            }}
          />
        );

      case 'more':
        return (
          <MorePanel
            deckId={deckId}
            activeSlide={activeSlide}
            shareMessage={shareMessage}
            onOpenAi={() => editor.openPanel('ai', 'full')}
            onOpenCode={() => editor.openPanel('code', 'full')}
            onOpenCheckpoints={() => editor.openPanel('checkpoints', 'half')}
            onOpenGrid={() => {
              editor.closePanel();
              editor.setViewMode('grid');
            }}
            onPresent={() => {
              editor.closePanel();
              const visIdx = visible.findIndex((s) => s.id === activeSlideId);
              editor.setPresentIndex(Math.max(0, visIdx));
              editor.setPresenting(true);
            }}
            onShareLink={() => void handleShareLink()}
            onExportHtml={() => void handleExportHtml()}
            onToggleSlideHidden={() => {
              if (!activeSlideId) return;
              editor.commitDocument(
                toggleHidden(editor.committedDoc, activeSlideId),
                'Toggle slide visibility',
              );
            }}
          />
        );

      case 'ai':
        return (
          <AiStudioSheet
            deckId={deckId}
            slideId={activeSlideId ?? undefined}
            themeName={editor.committedDoc.theme?.name}
            selectedElementIds={editor.selectedElementIds}
            onApplied={(appliedDoc, nextVersion) => {
              editor.commitExternalDocument(appliedDoc, 'AI Studio update', nextVersion);
              editor.closePanel();
            }}
          />
        );

      case 'code':
        return (
          <CodeAndNotesSheet
            slide={activeSlide}
            onRenameSlide={(name) => {
              if (!activeSlideId) return;
              editor.commitDocument(renameSlide(editor.committedDoc, activeSlideId, name), 'Rename slide');
            }}
            onUpdateNotes={(notes) => {
              if (!activeSlideId) return;
              editor.commitDocument(setSlideNotes(editor.committedDoc, activeSlideId, notes), 'Edit notes');
            }}
            onUpdateSource={(patch) => {
              if (!activeSlideId) return;
              editor.commitDocument(setSlideSource(editor.committedDoc, activeSlideId, patch), 'Edit HTML/CSS/JS');
            }}
          />
        );

      case 'checkpoints':
        return (
          <CheckpointsSheet
            deckId={deckId}
            onRestored={(restoredDoc) => {
              editor.commitExternalDocument(restoredDoc, 'Restore checkpoint');
              editor.closePanel();
            }}
          />
        );

      default:
        if (editor.activePanel.startsWith('prop-') && activeSlideId) {
          return (
            <PropertyInspectorSheet
              panel={editor.activePanel}
              selectedElements={selectedElements}
              onUpdateTextStyle={(patch) => {
                if (!primarySelected) return;
                editor.commitDocument(
                  updateElementTextStyle(editor.committedDoc, activeSlideId, primarySelected.id, patch),
                  'Style text',
                );
              }}
              onUpdateAppearance={(patch) => {
                if (!primarySelected) return;
                editor.commitDocument(
                  updateElementAppearance(editor.committedDoc, activeSlideId, primarySelected.id, patch),
                  'Style element',
                );
              }}
              onUpdateGeometry={(patch) => {
                if (!primarySelected) return;
                editor.commitDocument(
                  updateElementGeometry(editor.committedDoc, activeSlideId, primarySelected.id, patch),
                  'Transform element',
                );
              }}
              onUpdateImage={(patch) => {
                if (!primarySelected) return;
                editor.commitDocument(
                  updateElementImage(editor.committedDoc, activeSlideId, primarySelected.id, patch),
                  'Adjust image',
                );
              }}
              onAlign={(op) => {
                editor.commitDocument(
                  alignElementsOnSlide(
                    editor.committedDoc,
                    activeSlideId,
                    editor.selectedElementIds,
                    op,
                  ),
                  `Align ${op}`,
                );
              }}
              onDistribute={(axis) => {
                editor.commitDocument(
                  distributeElementsOnSlide(
                    editor.committedDoc,
                    activeSlideId,
                    editor.selectedElementIds,
                    axis,
                  ),
                  `Distribute ${axis}`,
                );
              }}
              onLayerMove={(dir) => {
                if (!primarySelected) return;
                editor.commitDocument(
                  reorderElementLayer(editor.committedDoc, activeSlideId, primarySelected.id, dir),
                  'Reorder layer',
                );
              }}
            />
          );
        }
        return null;
    }
  };

  const toolbarNode =
    selectedElements.length > 0 ? (
      <ContextualToolBar
        selectedElements={selectedElements}
        multiSelectMode={editor.multiSelectMode}
        activePanel={editor.activePanel}
        vertical={isLandscape}
        onAction={handleContextualAction}
      />
    ) : (
      <MainToolBar
        activePanel={editor.activePanel}
        vertical={isLandscape}
        onSelectTool={(tool) => {
          if (tool === 'uploads') setUploadTarget('insert');
          if (editor.activePanel === tool) editor.closePanel();
          else editor.openPanel(tool, 'half');
        }}
      />
    );

  const canvasNode = (
    <PresentationCanvas
      slide={activeSlide}
      deckTitle={safeTitle}
      deckTheme={editor.doc.theme}
      selectedElementIds={editor.selectedElementIds}
      multiSelectMode={editor.multiSelectMode}
      editingTextElementId={editor.editingTextElementId}
      zoom={editor.zoom}
      pan={editor.pan}
      onZoomChange={editor.setZoom}
      onPanChange={editor.setPan}
      onResetZoom={editor.resetZoom}
      onSelectElements={(ids, opts) => {
        editor.selectElements(ids, opts);
      }}
      onBeginTextEdit={(elId) => {
        editor.closePanel();
        editor.setEditingTextElementId(elId);
      }}
      onLivePreviewElements={(slideId, updater) => {
        const base = editor.committedDoc;
        const nextSlides = slidesOf(base).map((s) =>
          s.id === slideId ? { ...s, elements: updater(sortedElementsOf(s)) } : s,
        );
        editor.previewDocument({ ...base, slides: nextSlides });
      }}
      onMoveCommit={(slideId, ids, dx, dy) => {
        editor.commitDocument(moveElementsByDelta(editor.committedDoc, slideId, ids, dx, dy), 'Move element');
      }}
      onResizeOrRotateCommit={(slideId, elId, rect, label) => {
        editor.commitDocument(
          updateElementGeometry(editor.committedDoc, slideId, elId, rect),
          label,
        );
      }}
      onClearPreview={() => editor.previewDocument(null)}
      onDuplicateSelected={() => handleContextualAction('duplicate')}
      onDeleteSelected={() => handleContextualAction('delete')}
      onToggleLockSelected={() => handleContextualAction('lock')}
      onReplaceImageSelected={() => handleContextualAction('replace-image')}
      onOpenLayers={() => handleContextualAction('layers')}
      onGroupSelected={() => handleContextualAction('group')}
      onUngroupSelected={() => handleContextualAction('ungroup')}
      onOpenCodeSheet={() => editor.openPanel('code', 'full')}
      onTapEmptyCanvas={() => {
        if (editor.editingTextElementId) editor.setEditingTextElementId(null);
        if (editor.activePanel?.startsWith('prop-')) editor.closePanel();
      }}
    />
  );

  const filmstripNode = (
    <SlideFilmstrip
      slides={slides}
      activeSlideId={activeSlideId}
      deckTheme={editor.doc.theme}
      vertical={isLandscape}
      onSelectSlide={(id) => editor.selectSlide(id)}
      onAddSlide={handleAddSlide}
      onDuplicateSlide={handleDuplicateSlide}
      onDeleteSlide={handleDeleteSlide}
      onToggleSlideHidden={(id) =>
        editor.commitDocument(toggleHidden(editor.committedDoc, id), 'Toggle slide visibility')
      }
      onReorderSlide={(id, toIdx) =>
        editor.commitDocument(reorderSlideToIndex(editor.committedDoc, id, toIdx), 'Reorder slide')
      }
      onOpenGrid={() => {
        editor.closePanel();
        editor.setViewMode('grid');
      }}
    />
  );

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]} testID="mobile-presentation-editor">
      <PresentationTopBar
        title={safeTitle}
        compactLandscape={isLandscape}
        saveStatus={editor.saveStatus}
        canUndo={editor.canUndo}
        canRedo={editor.canRedo}
        canPresent={visible.length > 0}
        onBack={() => void handleExitAttempt()}
        onRenameTitle={(nextTitle) => {
          editor.commitDocument(setTitle(editor.committedDoc, nextTitle), 'Rename presentation');
        }}
        onUndo={editor.undo}
        onRedo={editor.redo}
        onSaveNow={() => void editor.saveNow()}
        onPresent={() => {
          const visIdx = visible.findIndex((s) => s.id === activeSlideId);
          editor.setPresentIndex(Math.max(0, visIdx));
          editor.setPresenting(true);
        }}
        onOpenMore={() => {
          if (editor.activePanel === 'more') editor.closePanel();
          else editor.openPanel('more', 'half');
        }}
        onConflictReload={editor.resolveConflictReload}
        onConflictKeepLocal={() => void editor.resolveConflictKeepLocal()}
      />

      {editor.viewMode === 'grid' ? (
        <SlideGridView
          slides={slides}
          activeSlideId={activeSlideId}
          deckTheme={editor.doc.theme}
          onSelectSlideAndClose={(id) => {
            editor.selectSlide(id);
            editor.setViewMode('editor');
          }}
          onCloseGrid={() => editor.setViewMode('editor')}
          onAddSlide={handleAddSlide}
          onDuplicateSlide={handleDuplicateSlide}
          onDeleteSlide={handleDeleteSlide}
          onReorderSlide={(id, toIdx) =>
            editor.commitDocument(reorderSlideToIndex(editor.committedDoc, id, toIdx), 'Reorder slide')
          }
          onBulkDuplicate={(ids) => {
            const res = duplicateSlides(editor.committedDoc, ids);
            editor.commitDocument(res.document, 'Duplicate slides');
          }}
          onBulkDelete={(ids) => {
            const nextDoc = deleteSlides(editor.committedDoc, ids);
            editor.commitDocument(nextDoc, 'Delete slides');
            const remaining = slidesOf(nextDoc);
            if (!remaining.some((s) => s.id === activeSlideId)) {
              editor.selectSlide(remaining[0]?.id ?? null);
            }
          }}
        />
      ) : isLandscape ? (
        <View style={styles.landscapeBody} testID="editor-layout-landscape">
          {filmstripNode}
          <View style={styles.canvasCol}>{canvasNode}</View>
          {toolbarNode}
        </View>
      ) : (
        <View style={styles.portraitBody} testID="editor-layout-portrait">
          <View style={styles.canvasCol}>{canvasNode}</View>
          {filmstripNode}
          {toolbarNode}
        </View>
      )}

      {/* Expandable Tool / Inspector Bottom Sheet */}
      <ToolBottomSheet
        snap={editor.sheetSnap}
        title={sheetTitle}
        onSnapChange={editor.setSheetSnap}
        onClose={editor.closePanel}>
        {renderSheetContent()}
      </ToolBottomSheet>

      {/* Keyboard-aware Inline Mobile Text Editor */}
      {editingElement && activeSlideId ? (
        <MobileTextEditor
          element={editingElement}
          onLiveText={(txt) => {
            editor.previewDocument(
              updateElementText(editor.doc, activeSlideId, editingElement.id, txt),
            );
          }}
          onLiveStyle={(patch) => {
            editor.commitDocument(
              updateElementTextStyle(editor.committedDoc, activeSlideId, editingElement.id, patch),
              'Format text',
            );
          }}
          onDone={(finalText) => {
            const nextDoc = updateElementText(
              editor.committedDoc,
              activeSlideId,
              editingElement.id,
              finalText,
            );
            editor.commitDocument(nextDoc, 'Edit text');
            editor.setEditingTextElementId(null);
            // Guarantee underlying spec minimum height doesn't collapse
            void specForKind(editingElement.kind);
          }}
        />
      ) : null}

      <PresentModal
        visible={editor.presenting}
        slides={visible}
        index={editor.presentIndex}
        deckTitle={safeTitle}
        deckTheme={editor.doc.theme}
        onIndexChange={editor.setPresentIndex}
        onRequestClose={() => editor.setPresenting(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  portraitBody: {
    flex: 1,
    flexDirection: 'column',
  },
  landscapeBody: {
    flex: 1,
    flexDirection: 'row',
  },
  canvasCol: {
    flex: 1,
  },
});
