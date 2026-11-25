/**
 * Post detail — the post, media, save/share/report/delete actions, comments,
 * comment moderation, and live Realtime updates.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';

import {
  AppText,
  Avatar,
  Button,
  Card,
  Divider,
  Icon,
  Screen,
  SectionHeader,
  Spinner,
  StateView,
  TextField,
} from '@/design/components';
import { useTheme } from '@/design/theme';
import { hitTarget, spacing } from '@/design/tokens';
import { PostCard } from '@/features/community/components/PostCard';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { useI18n } from '@/lib/i18n/provider';
import { API_ORIGIN } from '@/lib/supabase/env';
import {
  addComment,
  deleteCommunityComment,
  deleteCommunityPost,
  getPostById,
  getPostComments,
  reportCommunityTarget,
  subscribeToCommunityFeed,
  toggleCommentReaction,
  togglePostReaction,
  toggleSavedPost,
  type CommunityComment,
  type CommunityPost,
} from '@/lib/supabase/social';

interface PostData {
  post: CommunityPost | null;
  comments: CommunityComment[];
}

export default function PostDetailScreen() {
  const { t, relativeTime, direction } = useI18n();
  const theme = useTheme().theme;
  const router = useRouter();
  const { user } = useAuth();
  const { postId } = useLocalSearchParams<{ postId: string }>();
  const id = typeof postId === 'string' ? postId : '';
  const userId = user?.id ?? null;

  const state = useAsyncData<PostData>(
    async () => {
      const [post, comments] = await Promise.all([
        getPostById(id, userId as string),
        getPostComments(id, userId as string),
      ]);
      return { post, comments };
    },
    [id, userId],
    { enabled: Boolean(id) && Boolean(userId) },
  );

  const reloadRef = useRef(state.reload);
  useEffect(() => {
    reloadRef.current = state.reload;
  }, [state.reload]);

  useEffect(() => {
    if (!id || !userId) return undefined;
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
  }, [id, userId]);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const post = state.data?.post ?? null;
  const comments = state.data?.comments ?? [];

  const likePost = async () => {
    if (!post || busyId) return;
    setBusyId(post.id);
    try {
      const liked = await togglePostReaction(post.id, 'like');
      if (state.data) {
        state.setData({
          ...state.data,
          post: {
            ...post,
            liked_by_me: liked,
            likes_count: Math.max(0, post.likes_count + (liked ? 1 : -1)),
          },
        });
      }
    } catch {
      /* ignore */
    } finally {
      setBusyId(null);
    }
  };

  const toggleSave = async () => {
    if (!post || !userId || busyId) return;
    setBusyId(`save:${post.id}`);
    try {
      const saved = await toggleSavedPost(userId, post.id);
      if (state.data) {
        state.setData({
          ...state.data,
          post: { ...post, saved_by_me: saved },
        });
      }
    } catch {
      /* ignore */
    } finally {
      setBusyId(null);
    }
  };

  const sharePost = () => {
    if (!post) return;
    const link = API_ORIGIN ? `${API_ORIGIN}/community/${post.id}` : '';
    const snippet = post.title || post.content.slice(0, 140);
    void Share.share({ message: link ? `${snippet}\n${link}` : snippet }).catch(() => undefined);
  };

  const confirmDeletePost = () => {
    if (!post) return;
    Alert.alert(t('community.deletePostTitle'), '', [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          void deleteCommunityPost(post.id)
            .then(() => {
              router.back();
            })
            .catch(() => {
              setActionError(t('error.unknown'));
            });
        },
      },
    ]);
  };

  const confirmReportPost = () => {
    if (!post || !userId) return;
    Alert.alert(t('community.report'), t('community.reportConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('community.report'),
        style: 'destructive',
        onPress: () => {
          void reportCommunityTarget(userId, 'post', post.id, 'Reported from R1 Android')
            .then(() => Alert.alert(t('community.reported')))
            .catch(() => setActionError(t('error.unknown')));
        },
      },
    ]);
  };

  const likeComment = async (comment: CommunityComment) => {
    if (busyId) return;
    setBusyId(comment.id);
    try {
      const liked = await toggleCommentReaction(comment.id, 'like');
      if (state.data) {
        state.setData({
          ...state.data,
          comments: state.data.comments.map((item) =>
            item.id === comment.id
              ? {
                  ...item,
                  liked_by_me: liked,
                  likes_count: Math.max(0, item.likes_count + (liked ? 1 : -1)),
                }
              : item,
          ),
        });
      }
    } catch {
      /* ignore */
    } finally {
      setBusyId(null);
    }
  };

  const confirmDeleteComment = (comment: CommunityComment) => {
    Alert.alert(t('community.deleteCommentTitle'), '', [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          void deleteCommunityComment(comment.id)
            .then(() => {
              if (state.data) {
                state.setData({
                  ...state.data,
                  comments: state.data.comments.filter((c) => c.id !== comment.id),
                });
              }
            })
            .catch(() => setActionError(t('error.unknown')));
        },
      },
    ]);
  };

  const confirmReportComment = (comment: CommunityComment) => {
    if (!userId) return;
    Alert.alert(t('community.report'), t('community.reportConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('community.report'),
        style: 'destructive',
        onPress: () => {
          void reportCommunityTarget(userId, 'comment', comment.id, 'Reported from R1 Android')
            .then(() => Alert.alert(t('community.reported')))
            .catch(() => setActionError(t('error.unknown')));
        },
      },
    ]);
  };

  const submit = async () => {
    const content = draft.trim();
    if (!content || !userId || !id || sending) return;
    setSending(true);
    setActionError(null);
    try {
      await addComment(userId, id, content);
      setDraft('');
      state.reload();
    } catch (thrown) {
      setActionError(thrown instanceof Error ? thrown.message : t('community.commentError'));
    } finally {
      setSending(false);
    }
  };

  if (state.loading) {
    return (
      <Screen center>
        <Stack.Screen options={{ title: t('community.postTitle') }} />
        <Spinner label={t('state.loading')} />
      </Screen>
    );
  }

  if (state.error) {
    return (
      <Screen center>
        <Stack.Screen options={{ title: t('community.postTitle') }} />
        <StateView kind="error" body={t(state.error.messageKey)} onRetry={state.reload} />
      </Screen>
    );
  }

  if (!post) {
    return (
      <Screen center>
        <Stack.Screen options={{ title: t('community.postTitle') }} />
        <StateView
          kind="empty"
          title={t('community.postMissing')}
          body={t('community.postMissingBody')}
        />
      </Screen>
    );
  }

  return (
    <Screen scroll keyboard refreshing={state.refreshing} onRefresh={state.reload}>
      <Stack.Screen options={{ title: t('community.postTitle') }} />

      <PostCard
        post={post}
        viewerId={userId}
        expanded
        onLike={() => void likePost()}
        onSave={() => void toggleSave()}
        onShare={sharePost}
        onDelete={confirmDeletePost}
        onReport={confirmReportPost}
      />

      {actionError ? (
        <Card style={styles.errorCard}>
          <AppText variant="small" tone="danger">
            {actionError}
          </AppText>
        </Card>
      ) : null}

      <SectionHeader
        title={t('community.comments', { count: comments.length })}
        style={styles.commentsHeader}
      />

      {comments.length === 0 ? (
        <Card>
          <AppText variant="small" tone="muted" align="center">
            {t('community.noComments')}
          </AppText>
        </Card>
      ) : (
        <View style={styles.comments}>
          {comments.map((comment) => {
            const isOwnComment = Boolean(userId && comment.author_id === userId);
            return (
              <View key={comment.id} style={[styles.comment, { flexDirection: direction.row }]}>
                <Avatar uri={comment.author_avatar} name={comment.author_name} size={30} />
                <View style={styles.commentBody}>
                  <View style={[styles.commentHead, { flexDirection: direction.row }]}>
                    <AppText variant="smallStrong" numberOfLines={1} style={styles.commentName}>
                      {comment.author_name}
                    </AppText>
                    <AppText variant="caption" tone="faint">
                      {relativeTime(comment.created_at)}
                    </AppText>
                  </View>
                  {comment.parent_id ? (
                    <AppText variant="caption" tone="faint">
                      {t('community.reply')}
                    </AppText>
                  ) : null}
                  <AppText variant="small" selectable>
                    {comment.content}
                  </AppText>
                </View>
                <Pressable
                  onPress={() => void likeComment(comment)}
                  accessibilityRole="button"
                  accessibilityLabel={t('community.likeComment')}
                  accessibilityState={{ selected: comment.liked_by_me }}
                  style={({ pressed }) => [
                    styles.commentAction,
                    { flexDirection: direction.row, opacity: pressed ? 0.6 : 1 },
                  ]}>
                  <Icon
                    name={comment.liked_by_me ? 'heart' : 'heart-outline'}
                    size={15}
                    color={comment.liked_by_me ? theme.accent : theme.textFaint}
                  />
                  <AppText variant="caption" tone="faint">
                    {comment.likes_count}
                  </AppText>
                </Pressable>
                <Pressable
                  onPress={() =>
                    isOwnComment ? confirmDeleteComment(comment) : confirmReportComment(comment)
                  }
                  accessibilityRole="button"
                  accessibilityLabel={isOwnComment ? t('common.delete') : t('community.report')}
                  style={({ pressed }) => [styles.commentAction, { opacity: pressed ? 0.6 : 1 }]}>
                  <Icon
                    name={isOwnComment ? 'trash-outline' : 'flag-outline'}
                    size={15}
                    color={isOwnComment ? theme.danger : theme.textFaint}
                  />
                </Pressable>
              </View>
            );
          })}
        </View>
      )}

      <Divider style={styles.rule} />

      <Card style={styles.composer}>
        <TextField
          label={t('community.addComment')}
          placeholder={t('community.commentPlaceholder')}
          value={draft}
          onChangeText={setDraft}
          multiline
          maxLength={4000}
        />
        <Button
          label={t('community.sendComment')}
          icon="send"
          onPress={() => void submit()}
          loading={sending}
          disabled={!draft.trim()}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  errorCard: { marginBottom: spacing.md, borderColor: 'transparent' },
  commentsHeader: { marginTop: spacing.xl, marginBottom: spacing.md },
  comments: { gap: spacing.lg },
  comment: { alignItems: 'flex-start', gap: spacing.sm },
  commentBody: { flex: 1, gap: spacing.xxs },
  commentHead: { alignItems: 'baseline', gap: spacing.sm },
  commentName: { flexShrink: 1 },
  commentAction: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xxs,
    minHeight: hitTarget.min,
    minWidth: hitTarget.min,
  },
  rule: { marginVertical: spacing.xl },
  composer: { gap: spacing.md },
});
