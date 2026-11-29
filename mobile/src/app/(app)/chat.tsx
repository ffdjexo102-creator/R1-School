/**
 * Chat — the caller's rooms, live updates, and entry point to Friends & New Chat.
 *
 * Reads the same `chat_participants`, `chat_rooms`, `messages`, `friend_requests`
 * and `profiles` tables the web client reads, under RLS. Subscribes to live
 * Supabase Realtime inserts/participant changes and auto-resyncs on reconnect
 * or foreground return.
 */

import React, { useEffect, useMemo, useRef } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  Avatar,
  Badge,
  Button,
  Card,
  Divider,
  Screen,
  SkeletonList,
  StateView,
} from '@/design/components';
import { useTheme } from '@/design/theme';
import { hitTarget, spacing } from '@/design/tokens';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { useI18n } from '@/lib/i18n/provider';
import { useNetwork } from '@/lib/net/network';
import { R1_ANDROID_CHANNELS, presentLocalNotification } from '@/lib/notifications/local';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';
import {
  getFriendRequestsForUser,
  getMyRooms,
  getProfilesByIds,
  getRecentMessagesForRooms,
  getRoomParticipants,
  isChatImageMedia,
  subscribeToMessages,
  subscribeToMyChatRooms,
  type SocialMessage,
  type SocialProfileRow,
  type SocialRoom,
} from '@/lib/supabase/social';

interface RoomSummary {
  room: SocialRoom;
  title: string;
  avatarUrl: string | null;
  last: SocialMessage | null;
  unread: number;
}

interface ChatData {
  rooms: RoomSummary[];
  pendingRequests: number;
}

export default function ChatScreen() {
  const { t, relativeTime, direction } = useI18n();
  const theme = useTheme().theme;
  const { user } = useAuth();
  const { isOnline } = useNetwork();
  const userId = user?.id ?? null;

  const state = useAsyncData<ChatData>(
    async () => {
      const uid = userId as string;
      const [rooms, requests] = await Promise.all([
        getMyRooms(uid),
        getFriendRequestsForUser(uid).catch(() => []),
      ]);
      const pendingRequests = requests.filter(
        (req) => req.receiver_id === uid && req.status === 'pending',
      ).length;

      if (rooms.length === 0) return { rooms: [], pendingRequests };

      const roomIds = rooms.map((room) => room.id);
      const [participants, recent] = await Promise.all([
        getRoomParticipants(roomIds),
        getRecentMessagesForRooms(roomIds),
      ]);

      const otherIds = participants
        .map((participant) => participant.user_id)
        .filter((id) => id !== uid);
      const profiles = otherIds.length > 0 ? await getProfilesByIds(otherIds) : [];
      const profileById = new Map<string, SocialProfileRow>(
        profiles.map((profile) => [profile.id, profile]),
      );

      const summaries = rooms.map((room): RoomSummary => {
        const members = participants.filter((participant) => participant.room_id === room.id);
        const otherId = members.map((m) => m.user_id).find((id) => id !== uid) ?? null;
        const other = otherId ? profileById.get(otherId) ?? null : null;
        const roomMessages = recent.filter((message) => message.room_id === room.id);
        const last = roomMessages[0] ?? null;
        return {
          room,
          title: room.is_group
            ? room.name || t('chat.group')
            : other?.display_name || other?.username || t('chat.member'),
          avatarUrl: room.is_group ? null : other?.avatar_url ?? null,
          last,
          unread: roomMessages.filter(
            (message) => message.sender_id !== uid && !message.is_read,
          ).length,
        };
      });

      return { rooms: summaries, pendingRequests };
    },
    [userId, t],
    { enabled: Boolean(userId) },
  );

  const reloadRef = useRef(state.reload);
  const roomsRef = useRef<RoomSummary[]>([]);
  const labelsRef = useRef({ titleFallback: t('nav.chat'), photo: t('chat.photoLabel'), audio: t('chat.audioMessage') });

  useEffect(() => {
    reloadRef.current = state.reload;
    roomsRef.current = state.data?.rooms ?? [];
    labelsRef.current = {
      titleFallback: t('nav.chat'),
      photo: t('chat.photoLabel'),
      audio: t('chat.audioMessage'),
    };
  }, [state.data?.rooms, state.reload, t]);

  // Realtime sync + native local alerts for incoming messages on subscribed rooms.
  useEffect(() => {
    if (!userId) return undefined;
    let reloadTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleReload = () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => {
        reloadRef.current();
      }, 250);
    };

    const msgChannel = subscribeToMessages((incoming) => {
      scheduleReload();
      if (incoming.sender_id !== userId) {
        const knownRoom = roomsRef.current.find((r) => r.room.id === incoming.room_id);
        if (knownRoom) {
          const body = incoming.message_text?.trim()
            ? incoming.message_text
            : isChatImageMedia(incoming.media_url)
              ? labelsRef.current.photo
              : labelsRef.current.audio;
          void presentLocalNotification({
            id: `chat-${incoming.id}`,
            title: knownRoom.title || labelsRef.current.titleFallback,
            body,
            type: 'chat',
            channelId: R1_ANDROID_CHANNELS.messages,
            data: { room_id: incoming.room_id },
          });
        }
      }
    });
    const roomChannel = subscribeToMyChatRooms(userId, scheduleReload);

    return () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      void msgChannel.unsubscribe();
      void roomChannel.unsubscribe();
    };
  }, [userId]);

  // Re-sync when device returns online or app moves back to foreground.
  const prevOnlineRef = useRef(isOnline);
  useEffect(() => {
    if (!prevOnlineRef.current && isOnline && userId) {
      reloadRef.current();
    }
    prevOnlineRef.current = isOnline;
  }, [isOnline, userId]);

  useEffect(() => {
    if (!userId) return undefined;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        reloadRef.current();
      }
    });
    return () => sub.remove();
  }, [userId]);

  const rooms = useMemo(() => state.data?.rooms ?? [], [state.data]);
  const pendingRequests = state.data?.pendingRequests ?? 0;

  function formatPreview(message: SocialMessage | null): string {
    if (!message) return t('chat.noMessages');
    const content = message.message_text?.trim()
      ? message.message_text
      : isChatImageMedia(message.media_url)
        ? t('chat.photoLabel')
        : message.media_url
          ? t('chat.audioMessage')
          : t('chat.noMessages');
    return message.sender_id === userId ? `${t('chat.you')}: ${content}` : content;
  }

  return (
    <Screen scroll refreshing={state.refreshing} onRefresh={state.reload}>
      <View style={[styles.topBar, { flexDirection: direction.row }]}>
        <AppText variant="small" tone="muted" style={styles.subtitle}>
          {t('chat.subtitle')}
        </AppText>
        <View style={[styles.newActionWrap, { flexDirection: direction.row }]}>
          {pendingRequests > 0 ? (
            <Badge label={String(pendingRequests)} tone="accent" />
          ) : null}
          <Button
            label={t('chat.newChat')}
            icon="add-outline"
            variant="secondary"
            fullWidth={false}
            onPress={() => navigatePush(ROUTES.chatNew)}
            testID="chat-new-button"
          />
        </View>
      </View>

      {state.loading ? (
        <SkeletonList rows={5} />
      ) : state.error ? (
        <StateView kind="error" body={t(state.error.messageKey)} onRetry={state.reload} />
      ) : rooms.length === 0 ? (
        <StateView
          kind="empty"
          title={t('chat.emptyTitle')}
          body={t('chat.emptyBody')}
          action={
            <Button
              label={t('chat.newChat')}
              icon="add-outline"
              fullWidth={false}
              onPress={() => navigatePush(ROUTES.chatNew)}
            />
          }
        />
      ) : (
        <Card padded={false} style={styles.list}>
          {rooms.map((summary, index) => (
            <View key={summary.room.id}>
              {index > 0 ? <Divider inset={spacing.lg} /> : null}
              <Pressable
                onPress={() => navigatePush(`/chat/${summary.room.id}`)}
                accessibilityRole="button"
                accessibilityLabel={summary.title}
                accessibilityHint={formatPreview(summary.last)}
                style={({ pressed }) => [
                  styles.row,
                  {
                    flexDirection: direction.row,
                    backgroundColor: pressed ? theme.surfaceSunken : theme.surface,
                  },
                ]}>
                <Avatar uri={summary.avatarUrl} name={summary.title} size={42} />
                <View style={styles.rowBody}>
                  <View style={[styles.rowTop, { flexDirection: direction.row }]}>
                    <AppText variant="smallStrong" numberOfLines={1} style={styles.rowTitle}>
                      {summary.title}
                    </AppText>
                    {summary.last ? (
                      <AppText variant="caption" tone="faint">
                        {relativeTime(summary.last.created_at)}
                      </AppText>
                    ) : null}
                  </View>
                  <AppText variant="caption" tone="muted" numberOfLines={1}>
                    {formatPreview(summary.last)}
                  </AppText>
                </View>
                {summary.unread > 0 ? (
                  <View style={[styles.unreadDot, { backgroundColor: theme.accent }]} />
                ) : null}
              </Pressable>
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.lg,
    marginTop: spacing.xs,
  },
  subtitle: { flex: 1 },
  newActionWrap: { alignItems: 'center', gap: spacing.xs },
  list: { overflow: 'hidden' },
  row: {
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    minHeight: Math.max(68, hitTarget.min),
  },
  rowBody: { flex: 1, gap: spacing.xxs },
  rowTop: { alignItems: 'baseline', gap: spacing.sm },
  rowTitle: { flex: 1 },
  unreadDot: { width: 8, height: 8, borderRadius: 4 },
});
