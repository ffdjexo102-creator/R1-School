/**
 * New chat & Friends — manage friend requests, discover learners, open 1:1 DMs,
 * and create group rooms backed by the shared Supabase RPCs.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  Avatar,
  Badge,
  Button,
  Card,
  ChipRow,
  Divider,
  Icon,
  Screen,
  SectionHeader,
  SkeletonList,
  StateView,
  TextField,
  type ChipOption,
} from '@/design/components';
import { useTheme } from '@/design/theme';
import { hitTarget, spacing } from '@/design/tokens';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { useI18n } from '@/lib/i18n/provider';
import { navigateReplace } from '@/lib/routing/navigation';
import {
  createGroupRoom,
  getFriendRequestsForUser,
  getFriendsProfiles,
  getOrCreateDirectRoom,
  getProfilesByIds,
  respondToFriendRequest,
  searchProfiles,
  sendFriendRequest,
  type SocialFriendRequest,
  type SocialProfileRow,
} from '@/lib/supabase/social';

type TabMode = 'people' | 'group';

interface SocialDirectoryData {
  friends: SocialProfileRow[];
  requests: SocialFriendRequest[];
  requestProfiles: Record<string, SocialProfileRow>;
}

export default function NewChatScreen() {
  const { t, direction } = useI18n();
  const theme = useTheme().theme;
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const [tab, setTab] = useState<TabMode>('people');
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SocialProfileRow[]>([]);
  const [searching, setSearching] = useState(false);

  const [groupName, setGroupName] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const state = useAsyncData<SocialDirectoryData>(
    async () => {
      const uid = userId as string;
      const [friends, requests] = await Promise.all([
        getFriendsProfiles(uid),
        getFriendRequestsForUser(uid),
      ]);
      const otherIds = requests
        .map((req) => (req.sender_id === uid ? req.receiver_id : req.sender_id))
        .filter(Boolean);
      const profiles = otherIds.length > 0 ? await getProfilesByIds(otherIds) : [];
      const requestProfiles: Record<string, SocialProfileRow> = {};
      profiles.forEach((profile) => {
        requestProfiles[profile.id] = profile;
      });
      return { friends, requests, requestProfiles };
    },
    [userId],
    { enabled: Boolean(userId) },
  );

  const handleQueryChange = useCallback((next: string) => {
    setQuery(next);
    if (!next.trim()) {
      setSearchResults([]);
      setSearching(false);
    }
  }, []);

  // Debounced people search whenever query changes.
  useEffect(() => {
    if (!userId || tab !== 'people') return undefined;
    const trimmed = query.trim();
    if (!trimmed) return undefined;
    let cancelled = false;

    const timer = setTimeout(() => {
      if (cancelled) return;
      setSearching(true);
      void searchProfiles(trimmed, userId)
        .then((rows) => {
          if (!cancelled) setSearchResults(rows);
        })
        .catch(() => {
          if (!cancelled) setSearchResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, tab, userId]);

  const tabOptions: ChipOption<TabMode>[] = useMemo(
    () => [
      { value: 'people', label: t('chat.directTab') },
      { value: 'group', label: t('chat.groupTab') },
    ],
    [t],
  );

  const friends = useMemo(() => state.data?.friends ?? [], [state.data]);
  const friendIds = useMemo(() => new Set(friends.map((f) => f.id)), [friends]);
  const requests = useMemo(() => state.data?.requests ?? [], [state.data]);
  const incomingPending = useMemo(
    () => requests.filter((req) => req.receiver_id === userId && req.status === 'pending'),
    [requests, userId],
  );
  const outgoingPendingSet = useMemo(
    () =>
      new Set(
        requests
          .filter((req) => req.sender_id === userId && req.status === 'pending')
          .map((req) => req.receiver_id),
      ),
    [requests, userId],
  );

  const openDirectChat = useCallback(
    async (targetUserId: string) => {
      if (busyKey) return;
      setBusyKey(`dm:${targetUserId}`);
      setActionError(null);
      try {
        const roomId = await getOrCreateDirectRoom(targetUserId);
        navigateReplace(`/chat/${roomId}`);
      } catch (thrown) {
        const msg = thrown instanceof Error ? thrown.message : '';
        setActionError(msg && msg.length <= 240 ? msg : t('chat.sendError'));
      } finally {
        setBusyKey(null);
      }
    },
    [busyKey, t],
  );

  const handleRespond = useCallback(
    async (requestId: string, status: 'accepted' | 'rejected') => {
      if (busyKey) return;
      setBusyKey(`req:${requestId}`);
      setActionError(null);
      try {
        await respondToFriendRequest(requestId, status);
        state.reload();
      } catch (thrown) {
        const msg = thrown instanceof Error ? thrown.message : '';
        setActionError(msg && msg.length <= 240 ? msg : t('error.unknown'));
      } finally {
        setBusyKey(null);
      }
    },
    [busyKey, state, t],
  );

  const handleAddFriend = useCallback(
    async (receiverId: string) => {
      if (!userId || busyKey) return;
      setBusyKey(`add:${receiverId}`);
      setActionError(null);
      try {
        await sendFriendRequest(userId, receiverId);
        state.reload();
      } catch (thrown) {
        const msg = thrown instanceof Error ? thrown.message : '';
        setActionError(msg && msg.length <= 240 ? msg : t('error.unknown'));
      } finally {
        setBusyKey(null);
      }
    },
    [busyKey, state, t, userId],
  );

  const toggleGroupMember = useCallback((id: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }, []);

  const handleCreateGroup = useCallback(async () => {
    const cleanName = groupName.trim();
    if (!cleanName || selectedMemberIds.length === 0 || busyKey) return;
    setBusyKey('create-group');
    setActionError(null);
    try {
      const roomId = await createGroupRoom(cleanName, selectedMemberIds);
      navigateReplace(`/chat/${roomId}`);
    } catch (thrown) {
      const msg = thrown instanceof Error ? thrown.message : '';
      setActionError(msg && msg.length <= 240 ? msg : t('chat.sendError'));
    } finally {
      setBusyKey(null);
    }
  }, [busyKey, groupName, selectedMemberIds, t]);

  return (
    <Screen scroll keyboard refreshing={state.refreshing} onRefresh={state.reload}>
      <View style={styles.tabs}>
        <ChipRow options={tabOptions} value={tab} onChange={setTab} />
      </View>

      {actionError ? (
        <Card style={[styles.errorBanner, { backgroundColor: theme.surfaceSunken }]}>
          <AppText variant="small" tone="danger">
            {actionError}
          </AppText>
        </Card>
      ) : null}

      {state.loading ? (
        <SkeletonList rows={4} />
      ) : state.error ? (
        <StateView kind="error" body={t(state.error.messageKey)} onRetry={state.reload} />
      ) : tab === 'people' ? (
        <View style={styles.sectionStack}>
          <TextField
            label={t('common.search')}
            placeholder={t('chat.searchUsers')}
            value={query}
            onChangeText={handleQueryChange}
            autoCapitalize="none"
            autoCorrect={false}
          />

          {incomingPending.length > 0 ? (
            <View style={styles.section}>
              <SectionHeader title={`${t('chat.requests')} (${incomingPending.length})`} />
              <Card padded={false}>
                {incomingPending.map((req, index) => {
                  const sender = state.data?.requestProfiles[req.sender_id];
                  const name = sender?.display_name || sender?.username || t('chat.member');
                  const isBusy = busyKey === `req:${req.id}`;
                  return (
                    <View key={req.id}>
                      {index > 0 ? <Divider inset={spacing.lg} /> : null}
                      <View style={[styles.personRow, { flexDirection: direction.row }]}>
                        <Avatar uri={sender?.avatar_url} name={name} size={38} />
                        <View style={styles.personMeta}>
                          <AppText variant="smallStrong" numberOfLines={1}>
                            {name}
                          </AppText>
                          {sender?.username ? (
                            <AppText variant="caption" tone="muted" numberOfLines={1}>
                              @{sender.username}
                            </AppText>
                          ) : null}
                        </View>
                        <View style={[styles.inlineActions, { flexDirection: direction.row }]}>
                          <Button
                            label={t('chat.accept')}
                            fullWidth={false}
                            loading={isBusy}
                            disabled={Boolean(busyKey)}
                            onPress={() => void handleRespond(req.id, 'accepted')}
                          />
                          <Button
                            label={t('chat.decline')}
                            variant="secondary"
                            fullWidth={false}
                            disabled={Boolean(busyKey)}
                            onPress={() => void handleRespond(req.id, 'rejected')}
                          />
                        </View>
                      </View>
                    </View>
                  );
                })}
              </Card>
            </View>
          ) : null}

          {query.trim().length > 0 ? (
            <View style={styles.section}>
              <SectionHeader title={t('common.search')} />
              {searching ? (
                <SkeletonList rows={2} />
              ) : searchResults.length === 0 ? (
                <Card>
                  <AppText variant="small" tone="muted">
                    {t('chat.emptyBody')}
                  </AppText>
                </Card>
              ) : (
                <Card padded={false}>
                  {searchResults.map((person, index) => {
                    const label = person.display_name || person.username || t('chat.member');
                    const isFriend = friendIds.has(person.id);
                    const sent = outgoingPendingSet.has(person.id);
                    const incoming = incomingPending.find((r) => r.sender_id === person.id);
                    return (
                      <View key={person.id}>
                        {index > 0 ? <Divider inset={spacing.lg} /> : null}
                        <View style={[styles.personRow, { flexDirection: direction.row }]}>
                          <Avatar uri={person.avatar_url} name={label} size={38} />
                          <View style={styles.personMeta}>
                            <AppText variant="smallStrong" numberOfLines={1}>
                              {label}
                            </AppText>
                            {person.username ? (
                              <AppText variant="caption" tone="muted" numberOfLines={1}>
                                @{person.username}
                              </AppText>
                            ) : null}
                          </View>
                          {isFriend ? (
                            <Button
                              label={t('nav.chat')}
                              icon="chatbubble-outline"
                              fullWidth={false}
                              loading={busyKey === `dm:${person.id}`}
                              disabled={Boolean(busyKey)}
                              onPress={() => void openDirectChat(person.id)}
                            />
                          ) : incoming ? (
                            <Button
                              label={t('chat.accept')}
                              fullWidth={false}
                              loading={busyKey === `req:${incoming.id}`}
                              disabled={Boolean(busyKey)}
                              onPress={() => void handleRespond(incoming.id, 'accepted')}
                            />
                          ) : sent ? (
                            <Badge label={t('chat.requestSent')} tone="neutral" />
                          ) : (
                            <Button
                              label={t('chat.addFriend')}
                              variant="secondary"
                              fullWidth={false}
                              loading={busyKey === `add:${person.id}`}
                              disabled={Boolean(busyKey)}
                              onPress={() => void handleAddFriend(person.id)}
                            />
                          )}
                        </View>
                      </View>
                    );
                  })}
                </Card>
              )}
            </View>
          ) : null}

          <View style={styles.section}>
            <SectionHeader title={`${t('chat.friends')} (${friends.length})`} />
            {friends.length === 0 ? (
              <Card>
                <AppText variant="small" tone="muted">
                  {t('chat.searchUsers')}
                </AppText>
              </Card>
            ) : (
              <Card padded={false}>
                {friends.map((friend, index) => {
                  const name = friend.display_name || friend.username || t('chat.member');
                  return (
                    <View key={friend.id}>
                      {index > 0 ? <Divider inset={spacing.lg} /> : null}
                      <Pressable
                        onPress={() => void openDirectChat(friend.id)}
                        disabled={Boolean(busyKey)}
                        accessibilityRole="button"
                        accessibilityLabel={name}
                        style={({ pressed }) => [
                          styles.personRow,
                          {
                            flexDirection: direction.row,
                            backgroundColor: pressed ? theme.surfaceSunken : theme.surface,
                          },
                        ]}>
                        <Avatar uri={friend.avatar_url} name={name} size={40} />
                        <View style={styles.personMeta}>
                          <AppText variant="smallStrong" numberOfLines={1}>
                            {name}
                          </AppText>
                          {friend.username ? (
                            <AppText variant="caption" tone="muted" numberOfLines={1}>
                              @{friend.username}
                            </AppText>
                          ) : null}
                        </View>
                        <Icon name="chatbubble-ellipses-outline" size={20} color={theme.accentText} />
                      </Pressable>
                    </View>
                  );
                })}
              </Card>
            )}
          </View>
        </View>
      ) : (
        <View style={styles.sectionStack}>
          <TextField
            label={t('chat.groupName')}
            placeholder={t('chat.groupPlaceholder')}
            value={groupName}
            onChangeText={setGroupName}
            maxLength={80}
          />
          <AppText variant="caption" tone="muted">
            {t('chat.selectMembers', { count: selectedMemberIds.length })}
          </AppText>
          {friends.length === 0 ? (
            <StateView kind="empty" title={t('chat.friends')} body={t('chat.searchUsers')} />
          ) : (
            <Card padded={false}>
              {friends.map((friend, index) => {
                const name = friend.display_name || friend.username || t('chat.member');
                const selected = selectedMemberIds.includes(friend.id);
                return (
                  <View key={friend.id}>
                    {index > 0 ? <Divider inset={spacing.lg} /> : null}
                    <Pressable
                      onPress={() => toggleGroupMember(friend.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected }}
                      style={({ pressed }) => [
                        styles.personRow,
                        {
                          flexDirection: direction.row,
                          backgroundColor: pressed ? theme.surfaceSunken : theme.surface,
                        },
                      ]}>
                      <Avatar uri={friend.avatar_url} name={name} size={38} />
                      <AppText variant="smallStrong" numberOfLines={1} style={styles.personMeta}>
                        {name}
                      </AppText>
                      <Icon
                        name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                        size={22}
                        color={selected ? theme.accentText : theme.textMuted}
                      />
                    </Pressable>
                  </View>
                );
              })}
            </Card>
          )}
          <Button
            label={t('chat.createGroup')}
            icon="people-outline"
            loading={busyKey === 'create-group'}
            disabled={!groupName.trim() || selectedMemberIds.length === 0 || Boolean(busyKey)}
            onPress={() => void handleCreateGroup()}
          />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: { marginBottom: spacing.md },
  errorBanner: { marginBottom: spacing.md },
  sectionStack: { gap: spacing.lg, paddingBottom: spacing.xxl },
  section: { gap: spacing.sm },
  personRow: {
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    minHeight: Math.max(58, hitTarget.min),
  },
  personMeta: { flex: 1, gap: spacing.xxs },
  inlineActions: { gap: spacing.xs, alignItems: 'center' },
});
