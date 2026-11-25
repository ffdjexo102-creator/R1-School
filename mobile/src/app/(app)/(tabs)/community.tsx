/**
 * Community tab — the academic feed with full parity: post filters, debounced
 * search, saved posts filter, photo thumbnails, bookmarks, share, author
 * delete, moderation reporting, and live Realtime updates.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, RefreshControl, Share, StyleSheet, View } from 'react-native';

import {
  AppHeader,
  AppText,
  Button,
  Card,
  ChipRow,
  NotificationBellButton,
  Screen,
  SkeletonList,
  StateView,
  TextField,
  type ChipOption,
} from '@/design/components';
import { useTheme } from '@/design/theme';
import { spacing } from '@/design/tokens';
import { PostCard } from '@/features/community/components/PostCard';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { useI18n } from '@/lib/i18n/provider';
import { navigatePush } from '@/lib/routing/navigation';
import { API_ORIGIN } from '@/lib/supabase/env';
import {
  deleteCommunityPost,
  getCommunityFeed,
  reportCommunityTarget,
  subscribeToCommunityFeed,
  togglePostReaction,
  toggleSavedPost,
  type CommunityPost,
  type CommunityPostType,
} from '@/lib/supabase/social';

type FeedFilter = CommunityPostType | 'all' | 'saved';

export default function CommunityScreen() {
  const { t } = useI18n();
  const theme = useTheme().theme;
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const [filter, setFilter] = useState<FeedFilter>('all');
  const [searchDraft, setSearchDraft] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(searchDraft.trim());
    }, 280);
    return () => clearTimeout(timer);
  }, [searchDraft]);

  const feed = useAsyncData(
    () =>
      getCommunityFeed(userId as string, {
        postType: filter === 'saved' ? 'all' : filter,
        savedOnly: filter === 'saved',
        query: searchQuery || undefined,
        limit: 30,
      }),
    [userId, filter, searchQuery],
    { enabled: Boolean(userId) },
  );

  const reloadRef = useRef(feed.reload);
  useEffect(() => {
    reloadRef.current = feed.reload;
  }, [feed.reload]);

  useEffect(() => {
    if (!userId) return undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const channel = subscribeToCommunityFeed(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        reloadRef.current();
      }, 350);
    });
    return () => {
      if (timer) clearTimeout(timer);
      void channel.unsubscribe();
    };
  }, [userId]);

  const filters: ChipOption<FeedFilter>[] = useMemo(
    () => [
      { value: 'all', label: t('community.filter.all') },
      { value: 'saved', label: t('community.filter.saved') },
      { value: 'question', label: t('community.filter.questions') },
      { value: 'discussion', label: t('community.filter.discussions') },
      { value: 'project', label: t('community.filter.projects') },
      { value: 'paper', label: t('community.filter.papers') },
      { value: 'tutorial', label: t('community.filter.tutorials') },
    ],
    [t],
  );

  const like = useCallback(
    async (post: CommunityPost) => {
      if (busyId) return;
      setBusyId(`like:${post.id}`);
      try {
        const liked = await togglePostReaction(post.id, 'like');
        const current = feed.data;
        if (current) {
          feed.setData(
            current.map((item) =>
              item.id === post.id
                ? {
                    ...item,
                    liked_by_me: liked,
                    likes_count: Math.max(0, item.likes_count + (liked ? 1 : -1)),
                  }
                : item,
            ),
          );
        }
      } catch {
        // Reload restores confirmed server state on failure.
      } finally {
        setBusyId(null);
      }
    },
    [busyId, feed],
  );

  const toggleSave = useCallback(
    async (post: CommunityPost) => {
      if (!userId || busyId) return;
      setBusyId(`save:${post.id}`);
      try {
        const saved = await toggleSavedPost(userId, post.id);
        const current = feed.data;
        if (current) {
          const next = current
            .map((item) => (item.id === post.id ? { ...item, saved_by_me: saved } : item))
            .filter((item) => (filter === 'saved' ? item.saved_by_me : true));
          feed.setData(next);
        }
      } catch {
        /* ignore */
      } finally {
        setBusyId(null);
      }
    },
    [busyId, feed, filter, userId],
  );

  const sharePost = useCallback((post: CommunityPost) => {
    const link = API_ORIGIN ? `${API_ORIGIN}/community/${post.id}` : '';
    const snippet = post.title || post.content.slice(0, 140);
    const message = link ? `${snippet}\n${link}` : snippet;
    void Share.share({ message }).catch(() => undefined);
  }, []);

  const confirmDelete = useCallback(
    (post: CommunityPost) => {
      Alert.alert(t('community.deletePostTitle'), '', [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () => {
            void deleteCommunityPost(post.id)
              .then(() => {
                if (feed.data) {
                  feed.setData(feed.data.filter((item) => item.id !== post.id));
                }
              })
              .catch(() => undefined);
          },
        },
      ]);
    },
    [feed, t],
  );

  const confirmReport = useCallback(
    (post: CommunityPost) => {
      if (!userId) return;
      Alert.alert(t('community.report'), t('community.reportConfirm'), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('community.report'),
          style: 'destructive',
          onPress: () => {
            void reportCommunityTarget(userId, 'post', post.id, 'Reported from R1 Android')
              .then(() => {
                Alert.alert(t('community.reported'));
              })
              .catch(() => undefined);
          },
        },
      ]);
    },
    [t, userId],
  );

  const header = (
    <View style={styles.header}>
      <AppHeader
        title={t('community.title')}
        subtitle={t('community.subtitle')}
        kicker={t('nav.label')}
        action={<NotificationBellButton />}
      />
      <Button
        label={t('community.newPost')}
        icon="create-outline"
        onPress={() => navigatePush('/community/new')}
        style={styles.newPost}
      />
      <TextField
        label={t('common.search')}
        placeholder={t('community.searchPlaceholder')}
        value={searchDraft}
        onChangeText={setSearchDraft}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <ChipRow options={filters} value={filter} onChange={setFilter} />
    </View>
  );

  const empty =
    feed.loading ? (
      <SkeletonList rows={4} />
    ) : feed.error ? (
      <StateView kind="error" body={t(feed.error.messageKey)} onRetry={feed.reload} />
    ) : (
      <StateView
        kind="empty"
        title={t('community.emptyTitle')}
        body={filter === 'all' && !searchQuery ? t('community.emptyBody') : t('community.emptyFilterBody')}
      />
    );

  return (
    <Screen padded={false}>
      <FlatList
        data={feed.data ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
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
          <PostCard
            post={item}
            viewerId={userId}
            onPress={() => navigatePush(`/community/${item.id}`)}
            onLike={() => void like(item)}
            onSave={() => void toggleSave(item)}
            onShare={() => sharePost(item)}
            onDelete={() => confirmDelete(item)}
            onReport={() => confirmReport(item)}
          />
        )}
        ListFooterComponent={
          feed.data && feed.data.length >= 30 ? (
            <Card style={styles.footerCard}>
              <AppText variant="caption" tone="faint" align="center">
                {t('community.feedWindow')}
              </AppText>
            </Card>
          ) : undefined
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.xl, paddingBottom: spacing.giant },
  header: { gap: spacing.md, marginBottom: spacing.sm },
  newPost: { marginTop: spacing.xs },
  footerCard: { marginTop: spacing.md, paddingVertical: spacing.lg },
});
