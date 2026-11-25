/**
 * Profile tab — identity, avatar upload, inline profile editing & account hub.
 */

import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';

import { AppHeader } from '@/design/components/AppHeader';
import { AppText } from '@/design/components/AppText';
import { Button } from '@/design/components/Button';
import { Badge, Card, Divider, ListRow, SectionHeader } from '@/design/components/Surfaces';
import { Screen } from '@/design/components/Screen';
import { SkeletonList } from '@/design/components/Feedback';
import { StateView } from '@/design/components/StateView';
import { TextField } from '@/design/components/TextField';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import {
  captureImageWithCamera,
  pickImageFromLibrary,
  type PickedImageAsset,
} from '@/lib/native/media';
import {
  deleteProfileAvatar,
  fetchProfile,
  updateMyProfile,
  uploadProfileAvatar,
} from '@/lib/supabase/profile';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';
import { useI18n } from '@/lib/i18n/provider';

export default function ProfileScreen() {
  const { t, formatNumber, direction } = useI18n();
  const theme = useTheme().theme;
  const { user, signOut, profileReady } = useAuth();
  const userId = user?.id ?? null;

  const profile = useAsyncData(() => fetchProfile(userId as string), [userId], {
    enabled: Boolean(userId),
  });

  const [editing, setEditing] = useState(false);
  const [displayNameDraft, setDisplayNameDraft] = useState('');
  const [usernameDraft, setUsernameDraft] = useState('');
  const [bioDraft, setBioDraft] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  if (!user) return null;

  const activeName = profile.data?.display_name || user.displayName || user.email;
  const activeUsername = profile.data?.username || user.username;
  const activeBio = profile.data?.bio ?? user.bio ?? '';
  const activeAvatar = profile.data?.avatar_url || user.avatarUrl || '';
  const isStaff =
    user.roles.includes('teacher') ||
    user.roles.includes('admin') ||
    user.roles.includes('super_admin');

  const startEditing = () => {
    setDisplayNameDraft(activeName);
    setUsernameDraft(activeUsername);
    setBioDraft(activeBio);
    setFeedback(null);
    setEditing(true);
  };

  const saveProfileEdits = async () => {
    const cleanName = displayNameDraft.trim();
    if (!cleanName) {
      setFeedback({ tone: 'danger', text: t('auth.displayNameRequired') });
      return;
    }
    setSavingProfile(true);
    setFeedback(null);
    try {
      const result = await updateMyProfile({
        displayName: cleanName,
        username: usernameDraft.trim() || activeUsername,
        bio: bioDraft,
      });
      if (!result.ok) {
        setFeedback({
          tone: 'danger',
          text: result.reason === 'username_taken' ? t('profile.usernameTaken') : t('error.unknown'),
        });
        return;
      }
      setEditing(false);
      setFeedback({ tone: 'success', text: t('profile.editSaved') });
      profile.reload();
    } catch {
      setFeedback({ tone: 'danger', text: t('error.unknown') });
    } finally {
      setSavingProfile(false);
    }
  };

  const applyPickedAvatar = async (asset: PickedImageAsset | null) => {
    if (!asset) return;
    setUploadingPhoto(true);
    setFeedback(null);
    try {
      const publicUrl = await uploadProfileAvatar(user.id, asset.uri, asset.mimeType);
      await updateMyProfile({ avatarUrl: publicUrl });
      profile.reload();
      setFeedback({ tone: 'success', text: t('profile.editSaved') });
    } catch {
      setFeedback({ tone: 'danger', text: t('profile.photoError') });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const promptPhotoSource = () => {
    Alert.alert(t('profile.changePhoto'), undefined, [
      {
        text: t('common.camera'),
        onPress: () => void captureImageWithCamera().then(applyPickedAvatar),
      },
      {
        text: t('common.gallery'),
        onPress: () => void pickImageFromLibrary().then(applyPickedAvatar),
      },
      ...(activeAvatar
        ? [
            {
              text: t('profile.removePhoto'),
              style: 'destructive' as const,
              onPress: () => {
                setUploadingPhoto(true);
                void deleteProfileAvatar(user.id)
                  .then(() => updateMyProfile({ avatarUrl: '' }))
                  .then(() => profile.reload())
                  .catch(() => setFeedback({ tone: 'danger', text: t('profile.photoError') }))
                  .finally(() => setUploadingPhoto(false));
              },
            },
          ]
        : []),
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  };

  const confirmSignOut = () => {
    Alert.alert(t('profile.signOutConfirmTitle'), t('profile.signOutConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('auth.signOut'), style: 'destructive', onPress: () => void signOut() },
    ]);
  };

  const initials = (activeName || user.email || '?')
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase())
    .slice(0, 2)
    .join('');

  return (
    <Screen scroll keyboard refreshing={profile.refreshing} onRefresh={profile.reload}>
      <AppHeader title={t('profile.title')} subtitle={user.email} kicker={t('nav.settings')} />

      <Card style={styles.identity}>
        <View style={[styles.identityRow, { flexDirection: direction.row }]}>
          {activeAvatar ? (
            <Image source={{ uri: activeAvatar }} style={styles.avatar} contentFit="cover" />
          ) : (
            <View style={[styles.avatar, styles.initials, { backgroundColor: theme.accentSoft }]}>
              <AppText variant="heading" style={{ color: theme.accentText }}>
                {initials}
              </AppText>
            </View>
          )}
          <View style={styles.identityBody}>
            <AppText variant="subheading" numberOfLines={1}>
              {activeName}
            </AppText>
            <AppText variant="small" tone="muted" numberOfLines={1}>
              @{activeUsername}
            </AppText>
            {activeBio ? (
              <AppText variant="caption" tone="muted" numberOfLines={2}>
                {activeBio}
              </AppText>
            ) : null}
            <View style={[styles.badges, { flexDirection: direction.row }]}>
              <Badge label={user.provider} tone="neutral" />
              {profileReady
                ? user.roles.map((role) => <Badge key={role} label={role} tone="accent" />)
                : null}
            </View>
          </View>
        </View>

        <View style={[styles.identityActions, { flexDirection: direction.row }]}>
          <Button
            label={t('profile.changePhoto')}
            variant="secondary"
            icon="camera-outline"
            fullWidth={false}
            loading={uploadingPhoto}
            onPress={promptPhotoSource}
            style={styles.identityAction}
          />
          <Button
            label={editing ? t('common.cancel') : t('profile.edit')}
            variant="ghost"
            icon={editing ? 'close-outline' : 'create-outline'}
            fullWidth={false}
            onPress={() => (editing ? setEditing(false) : startEditing())}
            style={styles.identityAction}
          />
        </View>

        {feedback ? (
          <AppText variant="small" tone={feedback.tone === 'danger' ? 'danger' : 'success'}>
            {feedback.text}
          </AppText>
        ) : null}

        {editing ? (
          <View style={styles.editForm}>
            <Divider />
            <TextField
              label={t('auth.displayName')}
              value={displayNameDraft}
              onChangeText={setDisplayNameDraft}
              maxLength={80}
            />
            <TextField
              label={t('auth.username')}
              value={usernameDraft}
              onChangeText={setUsernameDraft}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={50}
            />
            <TextField
              label={t('profile.bio')}
              placeholder={t('profile.bioPlaceholder')}
              value={bioDraft}
              onChangeText={setBioDraft}
              multiline
              maxLength={300}
            />
            <Button
              label={t('profile.editSave')}
              icon="checkmark"
              loading={savingProfile}
              onPress={() => void saveProfileEdits()}
            />
          </View>
        ) : null}
      </Card>

      <SectionHeader title={t('dashboard.standing')} style={styles.section} />
      {profile.loading ? (
        <Card>
          <SkeletonList rows={2} />
        </Card>
      ) : profile.error ? (
        <Card>
          <StateView
            kind="error"
            body={t(profile.error.messageKey)}
            onRetry={profile.reload}
            style={styles.stateInCard}
          />
        </Card>
      ) : (
        <Card style={styles.statsCard}>
          <View style={[styles.statsRow, { flexDirection: direction.row }]}>
            <Stat
              label={t('common.level')}
              value={formatNumber(profile.data?.current_level ?? 1)}
            />
            <Stat
              label={t('nav.progress')}
              value={t('profile.xp', { xp: formatNumber(profile.data?.xp_total ?? 0) })}
            />
          </View>
        </Card>
      )}

      <SectionHeader title={t('profile.account')} style={styles.section} />
      <Card padded={false}>
        <ListRow
          title={t('nav.notifications')}
          leadingIcon="notifications-outline"
          onPress={() => navigatePush(ROUTES.notifications)}
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('nav.settings')}
          leadingIcon="settings-outline"
          onPress={() => navigatePush(ROUTES.settings)}
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('nav.plans')}
          leadingIcon="card-outline"
          onPress={() => navigatePush(ROUTES.plans)}
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('nav.progress')}
          leadingIcon="ribbon-outline"
          onPress={() => navigatePush(ROUTES.progress)}
        />
        {isStaff ? (
          <>
            <Divider inset={spacing.lg} />
            <ListRow
              title={t('nav.staff')}
              leadingIcon="shield-checkmark-outline"
              onPress={() => navigatePush(ROUTES.staff)}
            />
          </>
        ) : null}
        <Divider inset={spacing.lg} />
        <ListRow
          title={t('auth.updatePasswordTitle')}
          leadingIcon="key-outline"
          onPress={() => navigatePush(ROUTES.updatePassword)}
        />
      </Card>

      <Card padded={false} style={styles.signOutCard}>
        <ListRow
          title={t('auth.signOut')}
          leadingIcon="log-out-outline"
          destructive
          showChevron={false}
          onPress={confirmSignOut}
        />
      </Card>
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <AppText variant="kicker" tone="faint" style={styles.statLabel}>
        {label.toUpperCase()}
      </AppText>
      <AppText variant="heading">{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  identity: { marginTop: spacing.lg, gap: spacing.md },
  identityRow: { alignItems: 'center', gap: spacing.lg },
  avatar: { width: 64, height: 64, borderRadius: radius.pill },
  initials: { alignItems: 'center', justifyContent: 'center' },
  identityBody: { flex: 1, gap: spacing.xxs },
  badges: { flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  identityActions: { flexWrap: 'wrap', gap: spacing.sm },
  identityAction: { flexGrow: 0 },
  editForm: { gap: spacing.md, marginTop: spacing.xs },
  section: { marginTop: spacing.xxl, marginBottom: spacing.md },
  stateInCard: { paddingVertical: spacing.lg },
  statsCard: {},
  statsRow: { gap: spacing.lg },
  stat: { flex: 1, gap: spacing.xxs },
  statLabel: { letterSpacing: 1.2 },
  signOutCard: { marginTop: spacing.xxl, marginBottom: spacing.huge },
});
