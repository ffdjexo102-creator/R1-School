/**
 * Deck editor — the editable surface for one deck.
 *
 * Deliberately *not* a route: the screen in `src/app` owns fetching and the
 * honest non-content states, and mounts this component with a `key` derived
 * from the deck's id and version. That makes the state model trivial and
 * synchronous:
 *
 *   - `draft` is born from `serverDocument` in `useState`, never synced by an
 *     effect, so an in-flight edit can never be clobbered by a background
 *     refetch.
 *   - every write (save, restore, agent apply) makes the server version bump;
 *     the screen refetches, the key changes, and this component remounts with
 *     the authoritative copy. What you see after a save is what the server has,
 *     by construction rather than by reconciliation.
 *
 * The draft is memory-only on purpose: persisting unsaved slide code to the
 * device would create a second source of truth the server never sees, and the
 * honest behaviour for "I did not save" is "it did not save".
 */

import React, { useCallback, useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';

import {
  AppText,
  Badge,
  Button,
  Card,
  Divider,
  Screen,
  SectionHeader,
  StateView,
  TextField,
} from '@/design/components';
import { spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';
import { AppError } from '@/lib/api/errors';
import { copyTextToClipboard, shareTextFile } from '@/lib/native/media';

import {
  enableShareLink,
  exportDeckHtml,
  saveDeck,
  type DeckDocument,
} from '../deck-api';
import {
  addSlide,
  canDeleteSlide,
  deleteSlide,
  duplicateSlide,
  findSlide,
  moveSlide,
  slideCount,
  slidesOf,
  visibleSlides,
} from '../deck';
import { isDocumentDirty, safeStringifyDocument } from '../draft';
import { PresentModal } from './SlidePreview';
import { SlideInspector } from './SlideInspector';
import { Checkpoints } from './Checkpoints';
import { AgentPanel } from './AgentPanel';

export interface DeckEditorProps {
  deckId: string;
  /** The authoritative document as last read from the server. */
  serverDocument: DeckDocument;
  version: number;
  /** Selection lives with the screen so it survives a remount after save. */
  selectedSlideId: string | null;
  onSelectSlide: (slideId: string | null) => void;
  /**
   * Called after any write (save, restore, agent apply). The PATCH response
   * carries no document, so the authoritative copy comes back from a refetch —
   * which also bumps the version and remounts this component.
   */
  onChangedOnServer: () => void;
}

export function DeckEditor({
  deckId,
  serverDocument,
  version,
  selectedSlideId,
  onSelectSlide,
  onChangedOnServer,
}: DeckEditorProps) {
  const { t } = useI18n();

  const [draft, setDraft] = useState<DeckDocument>(serverDocument);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<AppError | null>(null);
  const [sharingBusy, setSharingBusy] = useState(false);
  const [exportingBusy, setExportingBusy] = useState(false);
  const [shareStatus, setShareStatus] = useState<{ tone: 'accent' | 'danger'; text: string } | null>(
    null,
  );
  const [presenting, setPresenting] = useState(false);
  const [presentIndex, setPresentIndex] = useState(0);

  const slides = slidesOf(draft);
  const visible = visibleSlides(draft);
  const serverSnapshot = useMemo(() => safeStringifyDocument(serverDocument), [serverDocument]);
  const dirty = isDocumentDirty(serverDocument, draft, serverSnapshot);
  const safeTitle = typeof draft.title === 'string' ? draft.title : '';
  // Falls back to the first slide when the selection no longer exists (after a
  // restore or an agent apply removed it) — derived, so no effect is needed.
  const activeSlideId =
    selectedSlideId && findSlide(draft, selectedSlideId) ? selectedSlideId : slides[0]?.id ?? null;

  const save = useCallback(async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await saveDeck(deckId, { document: draft, title: safeTitle });
      // The save response carries no document, so the authoritative copy comes
      // back from a refetch — the same path restore and agent-apply take.
      onChangedOnServer();
    } catch (error) {
      setSaveError(error instanceof AppError ? error : new AppError('unknown'));
    } finally {
      setSaving(false);
    }
  }, [deckId, draft, onChangedOnServer, safeTitle]);

  const shareDeckLink = useCallback(async () => {
    if (sharingBusy) return;
    setSharingBusy(true);
    setShareStatus(null);
    try {
      const sharing = await enableShareLink(deckId);
      if (sharing.url) {
        await copyTextToClipboard(sharing.url);
        setShareStatus({ tone: 'accent', text: t('presentations.linkCopied') });
      }
    } catch {
      setShareStatus({ tone: 'danger', text: t('presentations.shareError') });
    } finally {
      setSharingBusy(false);
    }
  }, [deckId, sharingBusy, t]);

  const exportHtml = useCallback(async () => {
    if (exportingBusy) return;
    setExportingBusy(true);
    setShareStatus(null);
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
      setShareStatus({ tone: 'danger', text: t('error.unknown') });
    } finally {
      setExportingBusy(false);
    }
  }, [deckId, exportingBusy, safeTitle, t]);

  const saveButton = (
    <Button
      label={saving ? t('presentations.saving') : t('presentations.save')}
      variant="ghost"
      fullWidth={false}
      disabled={!dirty || saving}
      loading={saving}
      onPress={() => void save()}
      testID="deck-save"
    />
  );

  return (
    <>
      <Stack.Screen
        options={{
          title: safeTitle || t('presentations.title'),
          headerRight: () => saveButton,
        }}
      />
      <Screen scroll>
        <Card style={styles.headerCard}>
          <View style={styles.headerRow}>
            <TextField
              label={t('presentations.deckTitleLabel')}
              value={safeTitle}
              onChangeText={(title) => setDraft({ ...draft, title })}
              maxLength={120}
              style={styles.titleField}
              testID="deck-title"
            />
          </View>

          <View style={styles.captionRow}>
            <AppText variant="caption" tone="faint" style={styles.caption}>
              {`${t('presentations.versionLabel', { version })} · ${t('presentations.slideCount', { count: slideCount(draft) })}`}
            </AppText>
            {dirty ? <Badge label={t('presentations.unsaved')} tone="warning" /> : null}
          </View>

          {saveError ? (
            <AppText variant="small" tone="danger">
              {`${t('presentations.saveError')} — ${t(saveError.messageKey)}`}
            </AppText>
          ) : null}

          {shareStatus ? (
            <AppText variant="small" tone={shareStatus.tone}>
              {shareStatus.text}
            </AppText>
          ) : null}

          <View style={styles.headerActions}>
            <Button
              label={saving ? t('presentations.saving') : t('presentations.save')}
              icon="save-outline"
              fullWidth={false}
              disabled={!dirty || saving}
              loading={saving}
              onPress={() => void save()}
              style={styles.headerAction}
              testID="deck-save-body"
            />
            <Button
              label={t('presentations.present')}
              icon="play-outline"
              variant="secondary"
              fullWidth={false}
              disabled={visible.length === 0}
              onPress={() => {
                setPresentIndex(0);
                setPresenting(true);
              }}
              style={styles.headerAction}
              testID="deck-present"
            />
            <Button
              label={t('presentations.shareLink')}
              icon="link-outline"
              variant="secondary"
              fullWidth={false}
              loading={sharingBusy}
              onPress={() => void shareDeckLink()}
              style={styles.headerAction}
              testID="deck-share-link"
            />
            {Platform.OS !== 'web' ? (
              <Button
                label={t('courses.exportHtml')}
                icon="share-social-outline"
                variant="secondary"
                fullWidth={false}
                loading={exportingBusy}
                onPress={() => void exportHtml()}
                style={styles.headerAction}
                testID="deck-export-html"
              />
            ) : null}
          </View>

          {visible.length === 0 ? (
            <AppText variant="caption" tone="faint">
              {t('presentations.presentEmpty')}
            </AppText>
          ) : null}
        </Card>

        <SectionHeader
          title={t('presentations.slideCount', { count: slideCount(draft) })}
          style={styles.section}
        />

        {slideCount(draft) === 0 ? (
          <StateView
            kind="empty"
            title={t('presentations.emptyTitle')}
            body={t('presentations.emptyBody')}
          />
        ) : (
          slides.map((slide, index) => {
            const slideLabel =
              (typeof slide.name === 'string' && slide.name) ||
              t('presentations.slideOf', { index: index + 1, total: slides.length });
            return (
              <Card
                key={slide.id || `slide-${index}`}
                style={styles.slideCard}
                selected={slide.id === activeSlideId}
                onPress={() => onSelectSlide(slide.id)}
                accessibilityLabel={slideLabel}>
                <AppText variant="bodyStrong" numberOfLines={1}>
                  {slideLabel}
                </AppText>

              <View style={styles.slideMeta}>
                <AppText variant="caption" tone="faint">
                  {t('presentations.slideOf', { index: index + 1, total: slides.length })}
                </AppText>
                {slide.hidden ? <Badge label={t('presentations.hidden')} tone="neutral" /> : null}
              </View>

              <Divider style={styles.slideDivider} />

              <View style={styles.slideActions}>
                <Button
                  label={t('presentations.moveUp')}
                  variant="ghost"
                  icon="arrow-up"
                  fullWidth={false}
                  disabled={index === 0}
                  onPress={() => setDraft(moveSlide(draft, slide.id, -1))}
                  style={styles.slideAction}
                />
                <Button
                  label={t('presentations.moveDown')}
                  variant="ghost"
                  icon="arrow-down"
                  fullWidth={false}
                  disabled={index === slides.length - 1}
                  onPress={() => setDraft(moveSlide(draft, slide.id, 1))}
                  style={styles.slideAction}
                />
                <Button
                  label={t('presentations.duplicateSlide')}
                  variant="ghost"
                  icon="copy-outline"
                  fullWidth={false}
                  onPress={() => {
                    const next = duplicateSlide(draft, slide.id);
                    setDraft(next.document);
                    onSelectSlide(next.slideId);
                  }}
                  style={styles.slideAction}
                />
                <Button
                  label={t('presentations.deleteSlide')}
                  variant="ghost"
                  icon="trash-outline"
                  fullWidth={false}
                  disabled={!canDeleteSlide(draft, slide.id)}
                  onPress={() => {
                    const next = deleteSlide(draft, slide.id);
                    setDraft(next);
                    if (activeSlideId === slide.id) {
                      onSelectSlide(slidesOf(next)[Math.max(index - 1, 0)]?.id ?? null);
                    }
                  }}
                  style={styles.slideAction}
                />
              </View>
            </Card>
            );
          })
        )}

        <Button
          label={t('presentations.addSlide')}
          icon="add"
          variant="secondary"
          fullWidth={false}
          onPress={() => {
            const next = addSlide(draft, activeSlideId ?? undefined);
            setDraft(next.document);
            onSelectSlide(next.slideId);
          }}
          style={styles.addSlide}
          testID="deck-add-slide"
        />

        {activeSlideId ? (
          <>
            <SectionHeader title={t('presentations.openEditor')} style={styles.section} />
            <SlideInspector
              document={draft}
              slideId={activeSlideId}
              deckTitle={safeTitle}
              onDocumentChange={setDraft}
            />
          </>
        ) : null}

        {/* Restore and agent-apply both change the document server-side, so the
            screen refetches and this component remounts with the new copy. */}
        <Checkpoints deckId={deckId} onRestored={onChangedOnServer} />

        <AgentPanel deckId={deckId} slideId={activeSlideId ?? undefined} onApplied={onChangedOnServer} />

        <View style={styles.tail} />
      </Screen>

      <PresentModal
        visible={presenting}
        slides={visible}
        index={presentIndex}
        deckTitle={safeTitle}
        deckTheme={draft.theme}
        onIndexChange={setPresentIndex}
        onRequestClose={() => setPresenting(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  headerCard: { marginTop: spacing.md, gap: spacing.sm },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  titleField: { flex: 1 },
  captionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  caption: { flexShrink: 1 },
  headerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  headerAction: { minWidth: 140 },
  section: { marginTop: spacing.xxl, marginBottom: spacing.md },
  slideCard: { marginBottom: spacing.md, gap: spacing.xs },
  slideMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  slideDivider: { marginVertical: spacing.sm },
  slideActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  slideAction: { minWidth: 104 },
  addSlide: { alignSelf: 'flex-start', marginTop: spacing.sm },
  tail: { height: spacing.huge },
});
