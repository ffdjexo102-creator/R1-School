/**
 * PostCard — one community post, shared by the feed and the post detail.
 *
 * Renders database-confirmed content, signed media thumbnails from Supabase
 * Storage, reactions, bookmarking, sharing, reporting, and author deletion.
 */

import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';

import { AppText, Avatar, Badge, Card, Icon } from '@/design/components';
import { useTheme } from '@/design/theme';
import { hitTarget, radius, spacing } from '@/design/tokens';
import { useI18n, type MessageKey } from '@/lib/i18n/provider';
import {
  getCommunityImageUrl,
  type CommunityPost,
  type CommunityPostType,
} from '@/lib/supabase/social';

const TYPE_LABEL_KEYS: Record<CommunityPostType, MessageKey> = {
  discussion: 'community.type.discussion',
  question: 'community.type.question',
  project: 'community.type.project',
  paper: 'community.type.paper',
  tutorial: 'community.type.tutorial',
  study_note: 'community.type.studyNote',
  announcement: 'community.type.announcement',
};

const TYPE_TONES: Partial<Record<CommunityPostType, 'accent' | 'info' | 'success' | 'warning'>> = {
  question: 'info',
  paper: 'accent',
  project: 'success',
  announcement: 'warning',
};

function CommunityMediaImage({ path }: { path: string }) {
  const theme = useTheme().theme;
  const isDirect = path.startsWith('http://') || path.startsWith('https://');
  const [signedUrl, setSignedUrl] = useState<string | null>(null);

  useEffect(() => {
    if (isDirect) return undefined;
    let cancelled = false;
    void getCommunityImageUrl(path)
      .then((signed) => {
        if (!cancelled) setSignedUrl(signed);
      })
      .catch(() => {
        if (!cancelled) setSignedUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isDirect, path]);

  const url = isDirect ? path : signedUrl;

  if (!url) {
    return <View style={[styles.mediaThumb, { backgroundColor: theme.surfaceSunken }]} />;
  }

  return (
    <Pressable
      onPress={() => void WebBrowser.openBrowserAsync(url).catch(() => undefined)}
      accessibilityRole="imagebutton"
      style={styles.mediaPressable}>
      <Image source={{ uri: url }} style={styles.mediaThumb} contentFit="cover" />
    </Pressable>
  );
}

export interface PostCardProps {
  post: CommunityPost;
  viewerId?: string | null;
  onPress?: () => void;
  onLike?: () => void;
  onSave?: () => void;
  onShare?: () => void;
  onDelete?: () => void;
  onReport?: () => void;
  /** Detail view: no line clamp and no outer press target. */
  expanded?: boolean;
}

export function PostCard({
  post,
  viewerId,
  onPress,
  onLike,
  onSave,
  onShare,
  onDelete,
  onReport,
  expanded = false,
}: PostCardProps) {
  const theme = useTheme().theme;
  const { t, relativeTime, direction } = useI18n();
  const isOwner = Boolean(viewerId && post.author_id === viewerId);
  const mediaUrls = post.media_urls ?? [];

  const body = (
    <>
      <View style={[styles.authorRow, { flexDirection: direction.row }]}>
        <Avatar uri={post.author_avatar} name={post.author_name} size={34} />
        <View style={styles.authorBody}>
          <AppText variant="smallStrong" numberOfLines={1}>
            {post.author_name}
          </AppText>
          <AppText variant="caption" tone="faint" numberOfLines={1}>
            {relativeTime(post.created_at)}
          </AppText>
        </View>
        <Badge
          label={t(TYPE_LABEL_KEYS[post.post_type] ?? 'community.type.discussion')}
          tone={TYPE_TONES[post.post_type] ?? 'neutral'}
        />
      </View>

      {post.title ? (
        <AppText variant="subheading" numberOfLines={expanded ? undefined : 2}>
          {post.title}
        </AppText>
      ) : null}

      {post.subject ? (
        <AppText variant="caption" tone="accent">
          {post.subject}
        </AppText>
      ) : null}

      <AppText variant="body" numberOfLines={expanded ? undefined : 8} style={styles.content}>
        {post.content}
      </AppText>

      {mediaUrls.length > 0 ? (
        <View style={[styles.mediaGrid, { flexDirection: direction.row }]}>
          {mediaUrls.slice(0, expanded ? 8 : 2).map((path) => (
            <CommunityMediaImage key={path} path={path} />
          ))}
        </View>
      ) : null}

      <View style={[styles.actions, { flexDirection: direction.row }]}>
        <Pressable
          onPress={onLike}
          disabled={!onLike}
          accessibilityRole="button"
          accessibilityLabel={t('community.like')}
          accessibilityState={{ selected: post.liked_by_me }}
          style={({ pressed }) => [
            styles.action,
            { flexDirection: direction.row, opacity: pressed ? 0.6 : 1 },
          ]}>
          <Icon
            name={post.liked_by_me ? 'heart' : 'heart-outline'}
            size={18}
            color={post.liked_by_me ? theme.accent : theme.textMuted}
          />
          <AppText variant="caption" tone={post.liked_by_me ? 'accent' : 'muted'}>
            {post.likes_count}
          </AppText>
        </Pressable>

        <View style={[styles.action, { flexDirection: direction.row }]}>
          <Icon name="chatbubble-outline" size={17} color={theme.textMuted} />
          <AppText variant="caption" tone="muted">
            {post.comments_count}
          </AppText>
        </View>

        <View style={styles.spacer} />

        {onSave ? (
          <Pressable
            onPress={onSave}
            accessibilityRole="button"
            accessibilityLabel={post.saved_by_me ? t('community.saved') : t('community.save')}
            accessibilityState={{ selected: post.saved_by_me }}
            style={({ pressed }) => [
              styles.iconAction,
              { opacity: pressed ? 0.6 : 1 },
            ]}>
            <Icon
              name={post.saved_by_me ? 'bookmark' : 'bookmark-outline'}
              size={18}
              color={post.saved_by_me ? theme.accent : theme.textMuted}
            />
          </Pressable>
        ) : null}

        {onShare ? (
          <Pressable
            onPress={onShare}
            accessibilityRole="button"
            accessibilityLabel={t('common.share')}
            style={({ pressed }) => [styles.iconAction, { opacity: pressed ? 0.6 : 1 }]}>
            <Icon name="share-social-outline" size={18} color={theme.textMuted} />
          </Pressable>
        ) : null}

        {isOwner && onDelete ? (
          <Pressable
            onPress={onDelete}
            accessibilityRole="button"
            accessibilityLabel={t('common.delete')}
            style={({ pressed }) => [styles.iconAction, { opacity: pressed ? 0.6 : 1 }]}>
            <Icon name="trash-outline" size={18} color={theme.danger} />
          </Pressable>
        ) : null}

        {!isOwner && onReport ? (
          <Pressable
            onPress={onReport}
            accessibilityRole="button"
            accessibilityLabel={t('community.report')}
            style={({ pressed }) => [styles.iconAction, { opacity: pressed ? 0.6 : 1 }]}>
            <Icon name="flag-outline" size={17} color={theme.textMuted} />
          </Pressable>
        ) : null}
      </View>
    </>
  );

  if (onPress && !expanded) {
    return (
      <Card
        onPress={onPress}
        style={styles.card}
        accessibilityLabel={post.title ?? post.content.slice(0, 80)}>
        {body}
      </Card>
    );
  }

  return <Card style={styles.card}>{body}</Card>;
}

const styles = StyleSheet.create({
  card: { gap: spacing.md, marginBottom: spacing.md },
  authorRow: { alignItems: 'center', gap: spacing.sm },
  authorBody: { flex: 1, gap: spacing.xxs },
  content: { marginTop: spacing.xxs },
  mediaGrid: { flexWrap: 'wrap', gap: spacing.sm },
  mediaPressable: { borderRadius: radius.md, overflow: 'hidden' },
  mediaThumb: {
    width: 140,
    height: 110,
    borderRadius: radius.md,
  },
  actions: { alignItems: 'center', gap: spacing.md },
  action: {
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: hitTarget.min,
    minWidth: hitTarget.min,
  },
  iconAction: {
    minHeight: hitTarget.min,
    minWidth: hitTarget.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spacer: { flex: 1 },
});
