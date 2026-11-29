/**
 * Uploads panel backed by the existing `/api/presentations/[id]/images` endpoint
 * and Expo ImagePicker (library & camera), plus direct image URL input and reuse
 * of existing deck & session images. Supports both inserting and replacing images.
 */

import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';

import { AppText } from '@/design/components/AppText';
import { Button } from '@/design/components/Button';
import { Icon } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';
import { captureImageWithCamera, pickImageFromLibrary } from '@/lib/native/media';

import { uploadDeckImage, type DeckDocument } from '../../deck-api';
import { slidesOf } from '../../deck';
import { elementsOf } from '../../elements';
import type { RecentUploadItem } from '../../usePresentationEditor';

export interface UploadsPanelProps {
  deckId: string;
  doc: DeckDocument;
  recentUploads: RecentUploadItem[];
  replaceTargetLabel?: string | null;
  onUploaded: (item: RecentUploadItem) => void;
  onSelectImageUrl: (url: string) => void;
}

export function UploadsPanel({
  deckId,
  doc,
  recentUploads,
  replaceTargetLabel,
  onUploaded,
  onSelectImageUrl,
}: UploadsPanelProps) {
  const { theme } = useTheme();
  const { t } = useI18n();

  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState('');

  // Collect images already referenced in the deck plus this session's uploads.
  const galleryUrls = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const item of recentUploads) {
      if (item.url && !seen.has(item.url)) {
        seen.add(item.url);
        list.push(item.url);
      }
    }
    for (const s of slidesOf(doc)) {
      if (s.background && typeof s.background === 'object' && !Array.isArray(s.background) && s.background.imageUrl) {
        if (!seen.has(s.background.imageUrl)) {
          seen.add(s.background.imageUrl);
          list.push(s.background.imageUrl);
        }
      }
      for (const el of elementsOf(s)) {
        const u = el.imageUrl || el.imageSlot?.imageUrl;
        if (u && !seen.has(u)) {
          seen.add(u);
          list.push(u);
        }
      }
    }
    return list;
  }, [doc, recentUploads]);

  const handlePick = async (source: 'library' | 'camera') => {
    if (uploading) return;
    setErrorMsg(null);
    try {
      const picked =
        source === 'camera' ? await captureImageWithCamera() : await pickImageFromLibrary();
      if (!picked) return;
      setUploading(true);
      const uploaded = await uploadDeckImage(deckId, picked);
      onUploaded({ url: uploaded.url, key: uploaded.key, label: picked.fileName });
      onSelectImageUrl(uploaded.url);
    } catch (err) {
      const detail = err instanceof Error ? err.message : '';
      setErrorMsg(detail || t('presentations.editor.uploadError'));
    } finally {
      setUploading(false);
    }
  };

  const applyUrl = () => {
    const trimmed = urlInput.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      setErrorMsg(t('presentations.editor.uploadError'));
      return;
    }
    setErrorMsg(null);
    onUploaded({ url: trimmed, label: 'Image URL' });
    onSelectImageUrl(trimmed);
    setUrlInput('');
  };

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="uploads-panel">
      {replaceTargetLabel ? (
        <View style={[styles.modeBanner, { backgroundColor: theme.accentSoft }]}>
          <AppText variant="caption" style={{ color: theme.accentText, fontWeight: '600' }}>
            {`${t('presentations.editor.ctxReplace')}: ${replaceTargetLabel}`}
          </AppText>
        </View>
      ) : null}

      <View style={styles.actionRow}>
        <Button
          label={t('presentations.editor.uploadGallery')}
          icon="images-outline"
          fullWidth={false}
          disabled={uploading}
          onPress={() => void handlePick('library')}
          style={styles.actionBtn}
          testID="uploads-gallery-btn"
        />
        <Button
          label={t('presentations.editor.uploadCamera')}
          icon="camera-outline"
          variant="secondary"
          fullWidth={false}
          disabled={uploading}
          onPress={() => void handlePick('camera')}
          style={styles.actionBtn}
          testID="uploads-camera-btn"
        />
      </View>

      {uploading ? (
        <View style={styles.uploadingRow} testID="uploads-progress">
          <ActivityIndicator size="small" color={theme.accent} />
          <AppText variant="small" tone="muted">
            {t('presentations.editor.uploading')}
          </AppText>
        </View>
      ) : null}

      {errorMsg ? (
        <AppText variant="small" tone="danger" testID="uploads-error">
          {errorMsg}
        </AppText>
      ) : null}

      <View style={styles.urlRow}>
        <TextInput
          value={urlInput}
          onChangeText={setUrlInput}
          placeholder={t('presentations.editor.uploadUrl')}
          placeholderTextColor={theme.textFaint}
          autoCapitalize="none"
          keyboardType="url"
          returnKeyType="done"
          onSubmitEditing={applyUrl}
          style={[
            styles.urlInput,
            { color: theme.text, backgroundColor: theme.surfaceSunken, borderColor: theme.border },
          ]}
          testID="uploads-url-input"
        />
        <Button
          label={t('common.open')}
          variant="secondary"
          fullWidth={false}
          disabled={!urlInput.trim()}
          onPress={applyUrl}
          testID="uploads-url-apply"
        />
      </View>

      {galleryUrls.length > 0 ? (
        <View style={styles.gallerySection}>
          <AppText variant="smallStrong">{t('presentations.editor.deckImages')}</AppText>
          <View style={styles.thumbGrid}>
            {galleryUrls.map((url) => (
              <Pressable
                key={url}
                onPress={() => onSelectImageUrl(url)}
                style={[styles.thumbCard, { borderColor: theme.border, backgroundColor: theme.surfaceSunken }]}
                testID="uploads-gallery-item">
                <Image source={{ uri: url }} contentFit="cover" style={StyleSheet.absoluteFill} />
                <View style={styles.thumbBadge}>
                  <Icon name="add" size={14} color="#FFFFFF" />
                </View>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.md,
    paddingBottom: spacing.xxxl,
  },
  modeBanner: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  actionBtn: { flex: 1, minWidth: 140 },
  uploadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  urlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  urlInput: {
    flex: 1,
    height: 40,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    fontSize: 14,
  },
  gallerySection: { gap: spacing.sm },
  thumbGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  thumbCard: {
    width: '31%',
    aspectRatio: 16 / 10,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    position: 'relative',
  },
  thumbBadge: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(28,25,23,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
