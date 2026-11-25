/**
 * CommentsSection — the discussion under a video.
 *
 * The server owns the permission: `canComment` decides whether the composer is
 * offered, and `canDelete` on each row decides whether the trash control is
 * drawn. The component never guesses from the viewer's role, and a failed
 * action leaves the loaded list untouched rather than pretending it worked.
 */

import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { AppText, Avatar, Button, Icon, SkeletonList, StateView, TextField } from '@/design/components';
import { useTheme } from '@/design/theme';
import { hitTarget, spacing } from '@/design/tokens';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { useI18n } from '@/lib/i18n/provider';

import { formatCompactCount } from '../format';
import { deleteComment, getComments, postComment } from '../r1tube-api';

export interface CommentsSectionProps {
  videoId: string;
}

export function CommentsSection({ videoId }: CommentsSectionProps) {
  const { t, intl, relativeTime, direction } = useI18n();
  const theme = useTheme().theme;
  const { user } = useAuth();

  const thread = useAsyncData((signal) => getComments(videoId, signal), [videoId]);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const comments = thread.data?.comments ?? [];
  const canComment = Boolean(thread.data?.canComment) && Boolean(user);

  const post = async () => {
    const body = draft.trim();
    if (!body || posting) return;
    setPosting(true);
    setActionError(null);
    try {
      const comment = await postComment(videoId, body);
      const current = thread.data;
      if (current) {
        thread.setData({ ...current, comments: [comment, ...current.comments] });
      }
      setDraft('');
    } catch {
      setActionError(t('r1tube.comments.failed'));
    } finally {
      setPosting(false);
    }
  };

  const remove = async (commentId: string) => {
    if (deletingId) return;
    setDeletingId(commentId);
    setActionError(null);
    try {
      await deleteComment(videoId, commentId);
      const current = thread.data;
      if (current) {
        thread.setData({
          ...current,
          comments: current.comments.filter((comment) => comment.id !== commentId),
        });
      }
    } catch {
      setActionError(t('r1tube.comments.deleteFailed'));
    } finally {
      setDeletingId(null);
    }
  };

  const confirmDelete = (commentId: string) => {
    Alert.alert(t('r1tube.comments.deleteConfirm'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => void remove(commentId),
      },
    ]);
  };

  return (
    <View style={styles.section}>
      <AppText variant="heading">
        {t('r1tube.comments.count', {
          count: formatCompactCount(comments.length, intl),
        })}
      </AppText>

      {thread.loading ? (
        <SkeletonList rows={2} />
      ) : thread.error ? (
        <StateView kind="error" body={t(thread.error.messageKey)} onRetry={thread.reload} />
      ) : (
        <>
          {canComment ? (
            <View style={[styles.composer, { flexDirection: direction.row }]}>
              <Avatar name={user?.displayName} size={32} />
              <View style={styles.composerBody}>
                <TextField
                  label={t('r1tube.comments.placeholder')}
                  value={draft}
                  onChangeText={setDraft}
                  multiline
                  maxLength={1000}
                  editable={!posting}
                />
                <View style={styles.postRow}>
                  <Button
                    label={t('r1tube.comments.post')}
                    icon="send-outline"
                    size="md"
                    fullWidth={false}
                    loading={posting}
                    disabled={!draft.trim()}
                    onPress={() => void post()}
                  />
                </View>
              </View>
            </View>
          ) : thread.data?.canComment === false ? (
            <AppText variant="small" tone="muted">
              {t('r1tube.comments.disabled')}
            </AppText>
          ) : (
            <AppText variant="small" tone="muted">
              {t('r1tube.comments.signedOut')}
            </AppText>
          )}

          {actionError ? (
            <AppText variant="caption" tone="danger" accessibilityLiveRegion="polite">
              {actionError}
            </AppText>
          ) : null}

          {comments.length === 0 ? (
            <AppText variant="small" tone="faint">
              {t('r1tube.comments.empty')}
            </AppText>
          ) : (
            <View style={styles.list}>
              {comments.map((comment) => (
                <View
                  key={comment.id}
                  style={[styles.comment, { flexDirection: direction.row }]}>
                  <Avatar name={comment.authorName} size={32} />
                  <View style={styles.commentBody}>
                    <View style={[styles.commentHead, { flexDirection: direction.row }]}>
                      <AppText variant="caption" numberOfLines={1} style={styles.author}>
                        {comment.authorName ?? '—'}
                      </AppText>
                      <AppText variant="caption" tone="faint">
                        {relativeTime(comment.createdAt)}
                      </AppText>
                    </View>
                    <AppText variant="small" style={styles.body}>
                      {comment.body}
                    </AppText>
                  </View>

                  {comment.canDelete ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('r1tube.comments.delete')}
                      accessibilityHint={t('r1tube.comments.author', {
                        name: comment.authorName ?? '—',
                      })}
                      hitSlop={8}
                      disabled={deletingId === comment.id}
                      onPress={() => confirmDelete(comment.id)}
                      style={({ pressed }) => [
                        styles.deleteButton,
                        { opacity: deletingId === comment.id ? 0.4 : pressed ? 0.6 : 1 },
                      ]}>
                      <Icon name="trash-outline" size={16} color={theme.textFaint} />
                    </Pressable>
                  ) : null}
                </View>
              ))}
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  composer: { alignItems: 'flex-start', gap: spacing.md },
  composerBody: { flex: 1, gap: spacing.sm },
  postRow: { flexDirection: 'row', justifyContent: 'flex-end' },
  list: { gap: spacing.lg },
  comment: { alignItems: 'flex-start', gap: spacing.md },
  commentBody: { flex: 1, minWidth: 0, gap: spacing.xxs },
  commentHead: { alignItems: 'center', gap: spacing.sm },
  author: { flexShrink: 1, fontWeight: '600' },
  body: { lineHeight: 21 },
  deleteButton: {
    width: hitTarget.min,
    height: hitTarget.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
