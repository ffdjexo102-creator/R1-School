/**
 * New community post — creates a `community_posts` row with optional photos
 * uploaded to the shared `community-images` bucket.
 */

import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Stack } from 'expo-router';

import {
  AppText,
  Button,
  Card,
  ChipRow,
  Icon,
  Screen,
  TextField,
  type ChipOption,
} from '@/design/components';
import { useTheme } from '@/design/theme';
import { hitTarget, radius, spacing } from '@/design/tokens';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useI18n } from '@/lib/i18n/provider';
import {
  captureImageWithCamera,
  pickImageFromLibrary,
  type PickedImageAsset,
} from '@/lib/native/media';
import { navigateReplace } from '@/lib/routing/navigation';
import {
  createCommunityPost,
  STUDENT_POST_TYPES,
  uploadCommunityImage,
  type CommunityPostType,
} from '@/lib/supabase/social';

export default function NewPostScreen() {
  const { t, direction } = useI18n();
  const theme = useTheme().theme;
  const { user } = useAuth();
  const [postType, setPostType] = useState<CommunityPostType>('discussion');
  const [content, setContent] = useState('');
  const [subject, setSubject] = useState('');
  const [images, setImages] = useState<PickedImageAsset[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const types: ChipOption<CommunityPostType>[] = STUDENT_POST_TYPES.map((value) => ({
    value,
    label: t(typeLabelKey(value)),
  }));

  const attachPhoto = async (source: 'camera' | 'gallery') => {
    if (images.length >= 4) return;
    try {
      const picked =
        source === 'camera' ? await captureImageWithCamera() : await pickImageFromLibrary();
      if (picked) {
        setImages((prev) => [...prev, picked].slice(0, 4));
      }
    } catch {
      setError(t('community.postError'));
    }
  };

  const removeImage = (uri: string) => {
    setImages((prev) => prev.filter((item) => item.uri !== uri));
  };

  const submit = async () => {
    if (busy) return;
    const clean = content.trim();
    if (!user) {
      setError(t('community.signInRequired'));
      return;
    }
    if (clean.length < 1 && images.length === 0) {
      setError(t('community.contentRequired'));
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const mediaUrls: string[] = [];
      for (const img of images) {
        const path = await uploadCommunityImage(user.id, img.uri, img.mimeType);
        mediaUrls.push(path);
      }

      const postId = await createCommunityPost(user.id, {
        postType,
        content: clean,
        subject: subject.trim() || undefined,
        mediaUrls,
      });
      navigateReplace(`/community/${postId}`);
    } catch (thrown) {
      setError(thrown instanceof Error ? thrown.message : t('community.postError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll keyboard>
      <Stack.Screen options={{ title: t('community.newPost') }} />
      <View style={styles.body}>
        <AppText variant="title">{t('community.newPost')}</AppText>
        <AppText variant="small" tone="muted">
          {t('community.newPostBody')}
        </AppText>

        <View style={styles.field}>
          <AppText variant="smallStrong">{t('community.postType')}</AppText>
          <ChipRow options={types} value={postType} onChange={setPostType} />
        </View>

        <TextField
          label={t('community.subject')}
          placeholder={t('community.subjectPlaceholder')}
          value={subject}
          onChangeText={setSubject}
          maxLength={150}
        />

        <TextField
          label={t('community.content')}
          placeholder={t('community.contentPlaceholder')}
          value={content}
          onChangeText={setContent}
          multiline
          numberOfLines={8}
          maxLength={20000}
          style={styles.contentField}
        />

        <View style={styles.field}>
          <AppText variant="smallStrong">{t('community.addImage')}</AppText>
          <View style={[styles.photoButtons, { flexDirection: direction.row }]}>
            <Button
              label={t('common.camera')}
              icon="camera-outline"
              variant="secondary"
              fullWidth={false}
              disabled={images.length >= 4 || busy}
              onPress={() => void attachPhoto('camera')}
            />
            <Button
              label={t('common.gallery')}
              icon="images-outline"
              variant="secondary"
              fullWidth={false}
              disabled={images.length >= 4 || busy}
              onPress={() => void attachPhoto('gallery')}
            />
          </View>

          {images.length > 0 ? (
            <View style={[styles.previewGrid, { flexDirection: direction.row }]}>
              {images.map((item) => (
                <View key={item.uri} style={styles.previewWrap}>
                  <Image source={{ uri: item.uri }} style={styles.previewImage} contentFit="cover" />
                  <Pressable
                    onPress={() => removeImage(item.uri)}
                    accessibilityRole="button"
                    accessibilityLabel={t('common.remove')}
                    style={[styles.removeBadge, { backgroundColor: theme.surface }]}>
                    <Icon name="close-outline" size={16} color={theme.text} />
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        {error ? (
          <Card style={styles.errorCard}>
            <AppText variant="small" tone="danger">
              {error}
            </AppText>
          </Card>
        ) : null}

        <Button
          label={t('community.publish')}
          icon="send"
          onPress={() => void submit()}
          loading={busy}
          size="lg"
        />
      </View>
    </Screen>
  );
}

function typeLabelKey(value: CommunityPostType) {
  switch (value) {
    case 'question':
      return 'community.type.question' as const;
    case 'project':
      return 'community.type.project' as const;
    case 'tutorial':
      return 'community.type.tutorial' as const;
    case 'study_note':
      return 'community.type.studyNote' as const;
    default:
      return 'community.type.discussion' as const;
  }
}

const styles = StyleSheet.create({
  body: { gap: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xxl },
  field: { gap: spacing.xs },
  contentField: { minHeight: 160, textAlignVertical: 'top' },
  photoButtons: { gap: spacing.sm, flexWrap: 'wrap' },
  previewGrid: { flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  previewWrap: { position: 'relative' },
  previewImage: { width: 92, height: 92, borderRadius: radius.md },
  removeBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: hitTarget.min,
    height: hitTarget.min,
    borderRadius: hitTarget.min / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorCard: { borderColor: 'transparent' },
});
