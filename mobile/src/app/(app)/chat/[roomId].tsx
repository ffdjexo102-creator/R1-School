/**
 * Chat thread — one room's messages with Realtime updates, photo sharing,
 * voice-note handoff, own-message deletion, and reconnect auto-resync.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

import {
  AppText,
  Avatar,
  Card,
  Icon,
  Screen,
  Spinner,
  StateView,
} from '@/design/components';
import { useTheme } from '@/design/theme';
import { hitTarget, radius, spacing } from '@/design/tokens';
import { useKeyboardOverlap } from '@/features/assistant/useKeyboardOverlap';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { useI18n } from '@/lib/i18n/provider';
import {
  captureImageWithCamera,
  pickImageFromLibrary,
  type PickedImageAsset,
} from '@/lib/native/media';
import { useNetwork } from '@/lib/net/network';
import {
  deleteChatMessage,
  getChatAudioUrl,
  getChatImageUrl,
  getProfilesByIds,
  getRoomById,
  getRoomMessages,
  getRoomParticipants,
  isChatImageMedia,
  markRoomRead,
  sendMessage,
  subscribeToRoomMessages,
  uploadChatImage,
  type SocialMessage,
  type SocialProfileRow,
  type SocialRoom,
} from '@/lib/supabase/social';

interface ThreadData {
  room: SocialRoom | null;
  title: string;
  isGroup: boolean;
  messages: SocialMessage[];
  profiles: SocialProfileRow[];
}

function ChatMediaImage({
  mediaUrl,
  fallbackLabel,
}: {
  mediaUrl: string;
  fallbackLabel: string;
}) {
  const theme = useTheme().theme;
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getChatImageUrl(mediaUrl)
      .then((url) => {
        if (!cancelled) {
          setSignedUrl(url);
          setFailed(false);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [mediaUrl]);

  if (failed) {
    return (
      <View style={[styles.mediaPlaceholder, { backgroundColor: theme.surfaceSunken }]}>
        <Icon name="image-outline" size={20} color={theme.textMuted} />
        <AppText variant="caption" tone="muted">
          {fallbackLabel}
        </AppText>
      </View>
    );
  }

  if (!signedUrl) {
    return (
      <View style={[styles.mediaPlaceholder, { backgroundColor: theme.surfaceSunken }]}>
        <Spinner />
      </View>
    );
  }

  return (
    <Pressable
      onPress={() => void WebBrowser.openBrowserAsync(signedUrl).catch(() => undefined)}
      accessibilityRole="imagebutton"
      accessibilityLabel={fallbackLabel}>
      <Image source={{ uri: signedUrl }} style={styles.chatImage} contentFit="cover" />
    </Pressable>
  );
}

export default function ChatThreadScreen() {
  const { t, relativeTime, direction } = useI18n();
  const theme = useTheme().theme;
  const { user } = useAuth();
  const { isOnline } = useNetwork();
  const { roomId } = useLocalSearchParams<{ roomId: string }>();
  const id = typeof roomId === 'string' ? roomId : '';
  const userId = user?.id ?? null;

  const listRef = useRef<FlatList<SocialMessage>>(null);
  const sendingRef = useRef(false);
  const [appended, setAppended] = useState<SocialMessage[]>([]);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [pendingImage, setPendingImage] = useState<PickedImageAsset | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const { containerRef, keyboardOverlap, onContainerLayout } = useKeyboardOverlap(true);

  const state = useAsyncData<ThreadData>(
    async () => {
      const [room, participants, roomMessages] = await Promise.all([
        getRoomById(id),
        getRoomParticipants([id]),
        getRoomMessages(id),
      ]);
      const otherIds = participants
        .map((participant) => participant.user_id)
        .filter((participantId) => participantId !== userId);
      const profiles = otherIds.length > 0 ? await getProfilesByIds(otherIds) : [];
      const other = profiles[0] ?? null;

      await markRoomRead(id, userId as string).catch(() => undefined);

      return {
        room,
        title: room
          ? room.is_group
            ? room.name || t('chat.group')
            : other?.display_name || other?.username || t('chat.member')
          : t('chat.threadTitle'),
        isGroup: Boolean(room?.is_group),
        messages: roomMessages,
        profiles,
      };
    },
    [id, userId, t],
    { enabled: Boolean(id) && Boolean(userId) },
  );

  const reloadRef = useRef(state.reload);
  useEffect(() => {
    reloadRef.current = state.reload;
  }, [state.reload]);

  const deletedSet = useMemo(() => new Set(deletedIds), [deletedIds]);

  const messages = useMemo(() => {
    const base = state.data?.messages ?? [];
    const baseIds = new Set(base.map((message) => message.id));
    const extra = appended.filter((message) => !baseIds.has(message.id));
    return [...base, ...extra]
      .filter((message) => !deletedSet.has(message.id))
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  }, [appended, deletedSet, state.data]);

  useEffect(() => {
    if (!id || !userId) return undefined;
    const channel = subscribeToRoomMessages(id, (incoming) => {
      setAppended((previous) =>
        previous.some((message) => message.id === incoming.id)
          ? previous
          : [...previous, incoming],
      );
      if (incoming.sender_id !== userId) {
        void markRoomRead(id, userId).catch(() => undefined);
      }
    });
    return () => {
      void channel.unsubscribe();
    };
  }, [id, userId]);

  const prevOnlineRef = useRef(isOnline);
  useEffect(() => {
    if (!prevOnlineRef.current && isOnline && id && userId) {
      reloadRef.current();
    }
    prevOnlineRef.current = isOnline;
  }, [id, isOnline, userId]);

  useEffect(() => {
    if (!id || !userId) return undefined;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        reloadRef.current();
      }
    });
    return () => sub.remove();
  }, [id, userId]);

  const profilesById = useMemo(() => {
    const map = new Map<string, SocialProfileRow>();
    (state.data?.profiles ?? []).forEach((profile) => map.set(profile.id, profile));
    return map;
  }, [state.data]);

  const pickPhoto = useCallback(async (source: 'camera' | 'gallery') => {
    try {
      const picked =
        source === 'camera' ? await captureImageWithCamera() : await pickImageFromLibrary();
      if (picked) {
        setPendingImage(picked);
        setSendError(null);
      }
    } catch {
      setSendError(t('chat.sendError'));
    }
  }, [t]);

  const send = useCallback(async () => {
    const text = draft.trim();
    if ((!text && !pendingImage) || !userId || !id || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setSendError(null);
    try {
      let mediaPath: string | null = null;
      if (pendingImage) {
        mediaPath = await uploadChatImage(id, pendingImage.uri, pendingImage.mimeType);
      }
      const sent = await sendMessage(id, userId, text, mediaPath);
      setDraft('');
      setPendingImage(null);
      setAppended((previous) =>
        previous.some((message) => message.id === sent.id) ? previous : [...previous, sent],
      );
    } catch (thrown) {
      const detail = thrown instanceof Error ? thrown.message : '';
      setSendError(detail && detail.length <= 300 ? detail : t('chat.sendError'));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }, [draft, id, pendingImage, t, userId]);

  const confirmDeleteMessage = useCallback(
    (message: SocialMessage) => {
      if (message.sender_id !== userId) return;
      Alert.alert(t('chat.deleteMessageTitle'), t('chat.deleteMessageBody'), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () => {
            void deleteChatMessage(message.id)
              .then(() => {
                setDeletedIds((prev) => [...prev, message.id]);
              })
              .catch(() => {
                setSendError(t('error.unknown'));
              });
          },
        },
      ]);
    },
    [t, userId],
  );

  const openAudioNote = useCallback(
    async (mediaPath: string) => {
      try {
        const url = await getChatAudioUrl(mediaPath);
        await WebBrowser.openBrowserAsync(url);
      } catch {
        setSendError(t('error.unknown'));
      }
    },
    [t],
  );

  if (state.loading) {
    return (
      <Screen center>
        <Stack.Screen options={{ title: t('chat.threadTitle') }} />
        <Spinner label={t('state.loading')} />
      </Screen>
    );
  }

  if (state.error) {
    return (
      <Screen center>
        <Stack.Screen options={{ title: t('chat.threadTitle') }} />
        <StateView kind="error" body={t(state.error.messageKey)} onRetry={state.reload} />
      </Screen>
    );
  }

  if (!state.data?.room) {
    return (
      <Screen center>
        <Stack.Screen options={{ title: t('chat.threadTitle') }} />
        <StateView kind="empty" title={t('chat.roomMissing')} body={t('chat.roomMissingBody')} />
      </Screen>
    );
  }

  const title = state.data.title;
  const isGroup = state.data.isGroup;

  return (
    <Screen keyboard={false} padded={false}>
      <Stack.Screen options={{ title }} />
      <View
        ref={containerRef}
        onLayout={onContainerLayout}
        style={[styles.flex, { paddingBottom: keyboardOverlap }]}>
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.messages}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
        ListEmptyComponent={
          <Card style={styles.emptyCard}>
            <AppText variant="small" tone="muted" align="center">
              {t('chat.noMessages')}
            </AppText>
          </Card>
        }
        renderItem={({ item }) => {
          const mine = item.sender_id === userId;
          const sender = profilesById.get(item.sender_id);
          const showSender = isGroup && !mine;
          const hasImage = isChatImageMedia(item.media_url);
          const hasAudio = Boolean(item.media_url && !hasImage);
          return (
            <View
              style={[
                styles.messageRow,
                { flexDirection: direction.row },
                mine ? styles.messageRowMine : null,
              ]}>
              {!mine && isGroup ? (
                <Avatar uri={sender?.avatar_url} name={sender?.display_name} size={28} />
              ) : null}
              <Pressable
                onLongPress={() => confirmDeleteMessage(item)}
                delayLongPress={380}
                style={[
                  styles.bubble,
                  mine ? styles.bubbleMine : styles.bubbleTheirs,
                  {
                    backgroundColor: mine ? theme.accentSoft : theme.surface,
                    borderColor: mine ? theme.accent : theme.border,
                  },
                ]}>
                {showSender ? (
                  <AppText variant="caption" tone="accent">
                    {sender?.display_name || sender?.username || t('chat.member')}
                  </AppText>
                ) : null}
                {hasImage && item.media_url ? (
                  <ChatMediaImage mediaUrl={item.media_url} fallbackLabel={t('chat.photoLabel')} />
                ) : null}
                {hasAudio && item.media_url ? (
                  <Pressable
                    onPress={() => void openAudioNote(item.media_url as string)}
                    style={[
                      styles.audioPill,
                      {
                        flexDirection: direction.row,
                        backgroundColor: theme.surfaceSunken,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.audioMessage')}>
                    <Icon name="mic-outline" size={18} color={theme.accentText} />
                    <AppText variant="smallStrong" tone="accent">
                      {t('chat.audioMessage')}
                    </AppText>
                  </Pressable>
                ) : null}
                {item.message_text?.trim() ? (
                  <AppText variant="body" selectable>
                    {item.message_text}
                  </AppText>
                ) : null}
                <AppText variant="caption" tone="faint" align={mine ? 'end' : 'start'}>
                  {relativeTime(item.created_at)}
                </AppText>
              </Pressable>
            </View>
          );
        }}
      />

      {sendError ? (
        <View style={styles.errorWrap}>
          <Card style={styles.errorCard}>
            <AppText variant="small" tone="danger">
              {sendError}
            </AppText>
          </Card>
        </View>
      ) : null}

      {pendingImage ? (
        <View
          style={[
            styles.pendingMediaBar,
            {
              flexDirection: direction.row,
              borderTopColor: theme.border,
              backgroundColor: theme.surfaceSunken,
            },
          ]}>
          <Image source={{ uri: pendingImage.uri }} style={styles.previewThumb} contentFit="cover" />
          <AppText variant="caption" numberOfLines={1} style={styles.pendingMediaName}>
            {pendingImage.fileName}
          </AppText>
          <Pressable
            onPress={() => setPendingImage(null)}
            accessibilityRole="button"
            accessibilityLabel={t('common.remove')}
            style={styles.iconHitTarget}>
            <Icon name="close-outline" size={20} color={theme.text} />
          </Pressable>
        </View>
      ) : null}

        <View
          style={[
            styles.composerOuter,
            { borderTopColor: theme.border, backgroundColor: theme.background },
          ]}>
          {attachOpen ? (
            <View style={[styles.attachDrawer, { flexDirection: direction.row }]}>
              <Pressable
                onPress={() => {
                  setAttachOpen(false);
                  void pickPhoto('camera');
                }}
                accessibilityRole="button"
                accessibilityLabel={t('common.camera')}
                style={[
                  styles.attachPill,
                  {
                    flexDirection: direction.row,
                    backgroundColor: theme.surface,
                    borderColor: theme.borderStrong,
                  },
                ]}>
                <Icon name="camera-outline" size={16} color={theme.accentText} />
                <AppText variant="caption">{t('common.camera')}</AppText>
              </Pressable>
              <Pressable
                onPress={() => {
                  setAttachOpen(false);
                  void pickPhoto('gallery');
                }}
                accessibilityRole="button"
                accessibilityLabel={t('common.gallery')}
                style={[
                  styles.attachPill,
                  {
                    flexDirection: direction.row,
                    backgroundColor: theme.surface,
                    borderColor: theme.borderStrong,
                  },
                ]}>
                <Icon name="images-outline" size={16} color={theme.accentText} />
                <AppText variant="caption">{t('common.gallery')}</AppText>
              </Pressable>
            </View>
          ) : null}

          <View
            style={[
              styles.composerPill,
              {
                flexDirection: direction.row,
                backgroundColor: theme.surface,
                borderColor: theme.borderStrong,
              },
            ]}>
            <Pressable
              onPress={() => setAttachOpen((prev) => !prev)}
              accessibilityRole="button"
              accessibilityLabel={t('common.gallery')}
              hitSlop={6}
              style={[
                styles.attachToggle,
                { backgroundColor: attachOpen ? theme.accentSoft : theme.surfaceSunken },
              ]}>
              <Icon
                name={attachOpen ? 'close-outline' : 'add'}
                size={19}
                color={attachOpen ? theme.accentText : theme.textMuted}
              />
            </Pressable>
            <TextInput
              placeholder={t('chat.messagePlaceholder')}
              placeholderTextColor={theme.textFaint}
              value={draft}
              onChangeText={setDraft}
              multiline
              maxLength={4000}
              accessibilityLabel={t('chat.messagePlaceholder')}
              style={[
                styles.input,
                { color: theme.text, textAlign: direction.textAlign },
              ]}
            />
            <Pressable
              onPress={() => void send()}
              disabled={sending || (!draft.trim() && !pendingImage)}
              accessibilityRole="button"
              accessibilityLabel={t('chat.send')}
              style={[
                styles.sendCircle,
                {
                  backgroundColor:
                    draft.trim() || pendingImage ? theme.accent : theme.surfaceSunken,
                },
              ]}>
              <Icon
                name="send"
                size={16}
                color={draft.trim() || pendingImage ? theme.onAccent : theme.textFaint}
              />
            </Pressable>
          </View>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  messages: {
    flexGrow: 1,
    justifyContent: 'flex-end',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.xs,
  },
  emptyCard: { marginTop: spacing.xl, paddingVertical: spacing.xl },
  messageRow: { alignItems: 'flex-end', gap: spacing.xs },
  messageRowMine: { justifyContent: 'flex-end' },
  bubble: {
    maxWidth: '82%',
    gap: 3,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
  },
  bubbleMine: { borderBottomRightRadius: 4 },
  bubbleTheirs: { borderBottomLeftRadius: 4 },
  chatImage: {
    width: 220,
    height: 165,
    borderRadius: radius.md,
  },
  mediaPlaceholder: {
    width: 220,
    height: 120,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  audioPill: {
    minHeight: hitTarget.min,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    alignItems: 'center',
    gap: spacing.xs,
  },
  errorWrap: { paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
  errorCard: { borderColor: 'transparent' },
  pendingMediaBar: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  previewThumb: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
  },
  pendingMediaName: { flex: 1 },
  composerOuter: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  attachDrawer: {
    gap: spacing.xs,
  },
  attachPill: {
    minHeight: 32,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    gap: 5,
  },
  composerPill: {
    alignItems: 'flex-end',
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 22,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  attachToggle: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconHitTarget: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    minHeight: 34,
    maxHeight: 92,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  sendCircle: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
