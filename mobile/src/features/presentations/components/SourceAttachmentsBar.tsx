/**
 * Source file & image attachments bar for the Android/mobile Presentation Agent
 * and AI Presentation Generator.
 *
 * Uses the existing `/api/files` upload and `/api/files/[id]/extract` extraction
 * pipeline so mobile decks enjoy full source-grounded generation parity with Web.
 */

import React, { useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Badge, Button } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { AppError } from '@/lib/api/errors';
import { useI18n } from '@/lib/i18n/provider';
import { pickImageFromLibrary, pickSourceDocuments } from '@/lib/native/media';

import { extractSourceFile, uploadSourceFile } from '../deck-api';

export interface SourceAssetDescriptor {
  uri: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  extension: string;
}

export interface AttachedSourceItem {
  localId: string;
  asset: SourceAssetDescriptor;
  status: 'uploading' | 'extracting' | 'ready' | 'error';
  fileId?: string;
  chunks?: number;
  tables?: number;
  images?: number;
  warnings?: string[];
  error?: string;
}

export function readyFileIdsOf(items: AttachedSourceItem[]): string[] {
  return items
    .filter((item) => item.status === 'ready' && typeof item.fileId === 'string' && item.fileId.length > 0)
    .map((item) => item.fileId as string);
}

function extensionFromName(name: string, mimeType: string): string {
  const dotIdx = name.lastIndexOf('.');
  if (dotIdx >= 0) {
    const ext = name.slice(dotIdx + 1).toLowerCase().trim();
    if (ext) return ext;
  }
  if (mimeType.includes('png')) return 'png';
  if (mimeType.includes('webp')) return 'webp';
  if (mimeType.includes('svg')) return 'svg';
  return 'jpg';
}

function describeAttachmentError(error: unknown): string {
  if (error instanceof AppError) {
    return error.message && error.message !== error.kind ? error.message : error.kind;
  }
  if (error instanceof Error) {
    if (error.message.startsWith('UNSUPPORTED_SOURCE_TYPE:')) {
      const ext = error.message.split(':')[1] || 'file';
      return `Unsupported file format (.${ext}). Use PDF, PPTX, DOCX, XLSX, CSV, TXT, MD, or images.`;
    }
    if (error.message.startsWith('SOURCE_FILE_TOO_LARGE:')) {
      const name = error.message.split(':')[1] || 'File';
      return `${name} exceeds the maximum upload size.`;
    }
    return error.message;
  }
  return 'Upload failed.';
}

export function useSourceAttachments() {
  const [items, setItems] = useState<AttachedSourceItem[]>([]);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const removedIdsRef = useRef<Set<string>>(new Set());

  const processItem = useCallback(async (localId: string, asset: SourceAssetDescriptor) => {
    const updateItem = (patch: Partial<AttachedSourceItem>) => {
      if (removedIdsRef.current.has(localId)) return;
      setItems((prev) =>
        prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item)),
      );
    };

    try {
      updateItem({ status: 'uploading', error: undefined });
      const uploaded = await uploadSourceFile({
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType,
      });

      if (removedIdsRef.current.has(localId)) return;
      updateItem({ status: 'extracting', fileId: uploaded.id });

      const extracted = await extractSourceFile(uploaded.id);
      if (removedIdsRef.current.has(localId)) return;

      if (!extracted.ok) {
        updateItem({
          status: 'error',
          fileId: uploaded.id,
          error: extracted.error || 'Could not extract content from file.',
        });
        return;
      }

      updateItem({
        status: 'ready',
        fileId: uploaded.id,
        chunks: extracted.chunks ?? 0,
        tables: extracted.tables ?? 0,
        images: extracted.images ?? 0,
        warnings: extracted.warnings,
      });
    } catch (thrown) {
      updateItem({
        status: 'error',
        error: describeAttachmentError(thrown),
      });
    }
  }, []);

  const enqueueAssets = useCallback(
    (assets: SourceAssetDescriptor[]) => {
      if (assets.length === 0) return;
      const newItems: AttachedSourceItem[] = assets.map((asset, index) => ({
        localId: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
        asset,
        status: 'uploading',
      }));
      setItems((prev) => [...prev, ...newItems]);
      for (const item of newItems) {
        void processItem(item.localId, item.asset);
      }
    },
    [processItem],
  );

  const attachDocuments = useCallback(async () => {
    setPickerError(null);
    try {
      const picked = await pickSourceDocuments();
      if (picked.length === 0) return;
      enqueueAssets(picked);
    } catch (thrown) {
      setPickerError(describeAttachmentError(thrown));
    }
  }, [enqueueAssets]);

  const attachImage = useCallback(async () => {
    setPickerError(null);
    try {
      const picked = await pickImageFromLibrary();
      if (!picked) return;
      enqueueAssets([
        {
          uri: picked.uri,
          name: picked.fileName,
          mimeType: picked.mimeType,
          sizeBytes: 0,
          extension: extensionFromName(picked.fileName, picked.mimeType),
        },
      ]);
    } catch (thrown) {
      setPickerError(describeAttachmentError(thrown));
    }
  }, [enqueueAssets]);

  const retryItem = useCallback(
    (localId: string) => {
      const target = items.find((item) => item.localId === localId);
      if (!target || target.status === 'uploading' || target.status === 'extracting') return;
      void processItem(localId, target.asset);
    },
    [items, processItem],
  );

  const removeItem = useCallback((localId: string) => {
    removedIdsRef.current.add(localId);
    setItems((prev) => prev.filter((item) => item.localId !== localId));
  }, []);

  const clearAll = useCallback(() => {
    setItems((prev) => {
      for (const item of prev) removedIdsRef.current.add(item.localId);
      return [];
    });
    setPickerError(null);
  }, []);

  return {
    items,
    pickerError,
    readyFileIds: readyFileIdsOf(items),
    hasInFlight: items.some((i) => i.status === 'uploading' || i.status === 'extracting'),
    attachDocuments,
    attachImage,
    retryItem,
    removeItem,
    clearAll,
  };
}

export interface SourceAttachmentsBarProps {
  items: AttachedSourceItem[];
  pickerError?: string | null;
  disabled?: boolean;
  onAttachDocuments: () => void;
  onAttachImage: () => void;
  onRetryItem: (localId: string) => void;
  onRemoveItem: (localId: string) => void;
}

export function SourceAttachmentsBar({
  items,
  pickerError,
  disabled = false,
  onAttachDocuments,
  onAttachImage,
  onRetryItem,
  onRemoveItem,
}: SourceAttachmentsBarProps) {
  const { t } = useI18n();
  const { theme } = useTheme();

  return (
    <View style={styles.root}>
      <View style={styles.buttonRow}>
        <Button
          label={t('presentations.attachFiles')}
          variant="secondary"
          icon="document-attach-outline"
          fullWidth={false}
          disabled={disabled}
          onPress={onAttachDocuments}
          style={styles.pickButton}
          testID="attach-source-files"
        />
        <Button
          label={t('presentations.attachImages')}
          variant="secondary"
          icon="image-outline"
          fullWidth={false}
          disabled={disabled}
          onPress={onAttachImage}
          style={styles.pickButton}
          testID="attach-source-image"
        />
      </View>

      <AppText variant="caption" tone="faint">
        {t('presentations.attachmentsHint')}
      </AppText>

      {pickerError ? (
        <AppText variant="small" tone="danger" testID="source-picker-error">
          {pickerError}
        </AppText>
      ) : null}

      {items.length > 0 ? (
        <View style={styles.list}>
          {items.map((item) => {
            const badgeLabel =
              item.status === 'uploading'
                ? t('presentations.attachmentUploading')
                : item.status === 'extracting'
                  ? t('presentations.attachmentExtracting')
                  : item.status === 'ready'
                    ? t('presentations.attachmentReady')
                    : t('presentations.attachmentFailed');

            const badgeTone =
              item.status === 'ready'
                ? 'success'
                : item.status === 'error'
                  ? 'danger'
                  : 'info';

            const stats: string[] = [];
            if (typeof item.chunks === 'number' && item.chunks > 0) stats.push(`${item.chunks} chunks`);
            if (typeof item.tables === 'number' && item.tables > 0) stats.push(`${item.tables} tables`);
            if (typeof item.images === 'number' && item.images > 0) stats.push(`${item.images} images`);

            return (
              <View key={item.localId} style={[styles.itemCard, { borderColor: theme.border, backgroundColor: theme.surfaceSunken }]} testID={`source-item-${item.localId}`}>
                <View style={styles.itemHeader}>
                  <AppText variant="small" style={styles.itemName} numberOfLines={1}>
                    {item.asset.name}
                  </AppText>
                  <Badge label={badgeLabel} tone={badgeTone} />
                </View>

                {stats.length > 0 ? (
                  <AppText variant="caption" tone="muted">
                    {stats.join(' · ')}
                  </AppText>
                ) : null}

                {item.error ? (
                  <AppText variant="caption" tone="danger">
                    {item.error}
                  </AppText>
                ) : null}

                <View style={styles.itemActions}>
                  {item.status === 'error' ? (
                    <Button
                      label={t('presentations.attachmentRetry')}
                      variant="secondary"
                      fullWidth={false}
                      onPress={() => onRetryItem(item.localId)}
                      style={styles.miniButton}
                      testID={`source-retry-${item.localId}`}
                    />
                  ) : null}
                  <Button
                    label={t('presentations.attachmentRemove')}
                    variant="ghost"
                    fullWidth={false}
                    onPress={() => onRemoveItem(item.localId)}
                    style={styles.miniButton}
                    testID={`source-remove-${item.localId}`}
                  />
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.xs },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  pickButton: { minWidth: 132 },
  list: { gap: spacing.xs, marginTop: spacing.xxs },
  itemCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: spacing.sm,
    gap: spacing.xxs,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  itemName: { flex: 1, fontWeight: '600' },
  itemActions: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.xxs },
  miniButton: { minWidth: 80 },
});
