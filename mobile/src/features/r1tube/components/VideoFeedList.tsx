/**
 * VideoFeedList — the shared list body for every R1Tube screen.
 *
 * One FlatList owns scrolling (never nested in a ScrollView), one pull-to-
 * refresh, one empty/error state and one honest "load more" that is only shown
 * when the server said there is another page.
 */

import React from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import { AppText, Button, Card, SkeletonList, StateView } from '@/design/components';
import { useTheme } from '@/design/theme';
import { spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

import { VideoCard } from './VideoCard';
import type { VideoFeedEntry, VideoFeedState } from '../use-video-feed';

export interface VideoFeedListProps {
  feed: VideoFeedState;
  /** Optional block rendered above the first row (filters, a channel card). */
  header?: React.ReactElement;
  emptyTitle: string;
  emptyBody: string;
  /** A real next step for the empty state (never a decorative button). */
  emptyAction?: { label: string; onPress: () => void };
  /** Per-entry meta override, e.g. "Watched 2 days ago". */
  metaFor?: (entry: VideoFeedEntry) => string | undefined;
  onPressVideo: (entry: VideoFeedEntry) => void;
  layout?: 'grid' | 'row';
  /** Shown at the end when the last page has been reached. */
  endNote?: string;
}

export function VideoFeedList({
  feed,
  header,
  emptyTitle,
  emptyBody,
  emptyAction,
  metaFor,
  onPressVideo,
  layout = 'grid',
  endNote,
}: VideoFeedListProps) {
  const theme = useTheme().theme;
  const { t } = useI18n();

  const empty = feed.loading ? (
    <SkeletonList rows={4} />
  ) : feed.error ? (
    <StateView kind="error" body={t(feed.error.messageKey)} onRetry={feed.reload} />
  ) : (
    <StateView
      kind="empty"
      title={emptyTitle}
      body={emptyBody}
      action={
        emptyAction ? (
          <Button
            label={emptyAction.label}
            variant="secondary"
            fullWidth={false}
            onPress={emptyAction.onPress}
            style={styles.emptyAction}
          />
        ) : undefined
      }
    />
  );

  return (
    <FlatList
      data={feed.items}
      keyExtractor={(entry) => entry.video.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      refreshControl={
        <RefreshControl
          refreshing={feed.refreshing}
          onRefresh={feed.reload}
          tintColor={theme.textMuted}
          colors={[theme.accent]}
        />
      }
      renderItem={({ item }) => (
        <View style={layout === 'row' ? styles.rowItem : styles.gridItem}>
          <VideoCard
            video={item.video}
            layout={layout}
            metaLine={metaFor?.(item)}
            onPress={() => onPressVideo(item)}
          />
        </View>
      )}
      ListFooterComponent={
        feed.items.length === 0 ? undefined : feed.hasMore ? (
          <Button
            label={t('r1tube.loadMore')}
            variant="secondary"
            loading={feed.loadingMore}
            onPress={feed.loadMore}
            style={styles.footerButton}
          />
        ) : endNote ? (
          <Card style={styles.endCard}>
            <AppText variant="caption" tone="faint" align="center">
              {endNote}
            </AppText>
          </Card>
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.xl, paddingBottom: spacing.giant, gap: spacing.xl },
  gridItem: { width: '100%' },
  rowItem: { width: '100%' },
  footerButton: { marginTop: spacing.sm },
  emptyAction: { marginTop: spacing.md },
  endCard: { marginTop: spacing.sm, paddingVertical: spacing.lg },
});
