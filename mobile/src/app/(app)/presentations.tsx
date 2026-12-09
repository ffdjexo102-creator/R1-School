/**
 * Presentation Studio — the deck library.
 *
 * Reads and writes the **existing** web backend (`/api/presentations`) through
 * the session-cookie transport in `src/features/shared`, so a phone account and
 * a browser account see exactly the same decks. Nothing here is local-only and
 * nothing is invented: create, rename, duplicate and delete are the same four
 * operations the web library exposes.
 *
 * Forms are inline rather than `Alert.prompt`, which is iOS-only, and rather
 * than a second navigation stack, which would fragment the flow. The library is
 * one scroll container; every action clears the 44pt touch target.
 */

import React, { useCallback, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';

import {
  AppText,
  Button,
  Card,
  Divider,
  Screen,
  SectionHeader,
  SkeletonList,
  StateView,
  TextField,
} from '@/design/components';
import { spacing } from '@/design/tokens';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { useI18n } from '@/lib/i18n/provider';
import { IS_API_ORIGIN_CONFIGURED } from '@/lib/supabase/env';
import { navigatePush } from '@/lib/routing/navigation';
import { AppError } from '@/lib/api/errors';

import {
  createDeck,
  deleteDeck,
  duplicateDeck,
  listDecks,
  saveDeck,
  type DeckSummary,
} from '@/features/presentations/deck-api';
import { MobileDeckGeneratorCard } from '@/features/presentations/components/MobileDeckGeneratorCard';
import { deckRoute, offlinePresentationRoute } from '@/features/presentations/routes';

type FormMode = 'idle' | 'creating' | 'creating-ai' | 'renaming';

function toAppError(error: unknown): AppError {
  return error instanceof AppError ? error : new AppError('unknown');
}

export default function PresentationsScreen() {
  const { t, formatDate } = useI18n();
  const { user } = useAuth();

  const decks = useAsyncData((signal) => listDecks(signal), [user?.id], {
    enabled: Boolean(user) && IS_API_ORIGIN_CONFIGURED,
  });

  const [mode, setMode] = useState<FormMode>('idle');
  const [titleDraft, setTitleDraft] = useState('');
  const [renaming, setRenaming] = useState<DeckSummary | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<AppError | null>(null);

  const list = decks.data ?? [];

  const startCreate = () => {
    setRenaming(null);
    setTitleDraft('');
    setActionError(null);
    setMode('creating');
  };

  const startRename = (deck: DeckSummary) => {
    setRenaming(deck);
    setTitleDraft(deck.title);
    setActionError(null);
    setMode('renaming');
  };

  const cancelForm = () => {
    setMode('idle');
    setRenaming(null);
    setTitleDraft('');
  };

  const submitCreate = useCallback(async () => {
    const title = titleDraft.trim();
    if (!title) return;
    setActionError(null);
    try {
      const created = await createDeck(title);
      cancelForm();
      decks.reload();
      // Land where the user was going: an empty deck is still a deck, and the
      // editor offers "add slide" rather than an empty screen.
      navigatePush(deckRoute(created.id));
    } catch (error) {
      setActionError(toAppError(error));
    }
  }, [titleDraft, decks]);

  const submitRename = useCallback(async () => {
    const title = titleDraft.trim();
    if (!title || !renaming) return;
    setActionError(null);
    try {
      await saveDeck(renaming.id, { title });
      cancelForm();
      decks.reload();
    } catch (error) {
      setActionError(toAppError(error));
    }
  }, [titleDraft, renaming, decks]);

  const ownerId = user?.id ?? '';

  const runDuplicate = useCallback(
    async (deck: DeckSummary) => {
      setActionError(null);
      setBusyId(deck.id);
      try {
        const created = await duplicateDeck(deck, ownerId);
        decks.reload();
        return created;
      } catch (error) {
        setActionError(toAppError(error));
        return null;
      } finally {
        setBusyId(null);
      }
    },
    [decks, ownerId],
  );

  const runDelete = useCallback(
    (deck: DeckSummary) => {
      Alert.alert(
        t('presentations.deleteConfirm'),
        `${deck.title}\n\n${t('presentations.deleteBody')}`,
        [
          { text: t('common.cancel'), style: 'cancel' },
          {
            text: t('presentations.delete'),
            style: 'destructive',
            onPress: () => {
              setActionError(null);
              setBusyId(deck.id);
              void deleteDeck(deck.id)
                .then(() => decks.reload())
                .catch((error: unknown) => setActionError(toAppError(error)))
                .finally(() => setBusyId(null));
            },
          },
        ],
      );
    },
    [decks, t],
  );

  // ── Honest non-content states ───────────────────────────────────────────────

  const header = <Stack.Screen options={{ title: t('presentations.title') }} />;

  if (!IS_API_ORIGIN_CONFIGURED) {
    return (
      <>
        {header}
        <Screen scroll>
          <StateView
            kind="empty"
            title={t('presentations.loadError')}
            body={`${t('settings.apiOrigin')}: ${t('settings.apiOriginUnset')}`}
          />
        </Screen>
      </>
    );
  }

  if (decks.loading) {
    return (
      <>
        {header}
        <Screen scroll>
          <SkeletonList rows={4} />
        </Screen>
      </>
    );
  }

  if (decks.error && list.length === 0) {
    return (
      <>
        {header}
        <Screen scroll>
          <StateView
            kind={decks.error.kind === 'offline' ? 'offline' : 'error'}
            title={t('presentations.loadError')}
            body={t(decks.error.messageKey)}
            onRetry={decks.reload}
          />
          <Button
            label="Open .r1pt Offline"
            variant="secondary"
            icon="folder-open-outline"
            onPress={() => navigatePush(offlinePresentationRoute())}
            style={styles.newButton}
            testID="presentations-open-r1pt-offline"
          />
        </Screen>
      </>
    );
  }

  const isBusy = (deck: DeckSummary) => busyId === deck.id;

  // ── Content ────────────────────────────────────────────────────────────────

  return (
    <>
      {header}
      <Screen scroll refreshing={decks.refreshing} onRefresh={decks.reload}>
        <AppText variant="small" tone="muted" style={styles.subtitle}>
          {t('presentations.subtitle')}
        </AppText>

        {mode === 'idle' ? (
          <View style={styles.topActions}>
            <Button
              label={t('presentations.newDeck')}
              icon="add"
              fullWidth={false}
              onPress={startCreate}
              style={styles.topActionButton}
              testID="presentations-new-deck"
            />
            <Button
              label={t('presentations.generateAi')}
              variant="secondary"
              icon="sparkles-outline"
              fullWidth={false}
              onPress={() => {
                setRenaming(null);
                setActionError(null);
                setMode('creating-ai');
              }}
              style={styles.topActionButton}
              testID="presentations-generate-ai"
            />
            <Button
              label="Open .r1pt"
              variant="ghost"
              icon="folder-open-outline"
              fullWidth={false}
              onPress={() => navigatePush(offlinePresentationRoute())}
              style={styles.topActionButton}
              testID="presentations-open-r1pt"
            />
          </View>
        ) : mode === 'creating-ai' ? (
          <MobileDeckGeneratorCard
            onCancel={cancelForm}
            onGenerated={(deckId) => {
              cancelForm();
              void decks.reload();
              navigatePush(deckRoute(deckId));
            }}
          />
        ) : (
          <Card style={styles.formCard}>
            <AppText variant="subheading">
              {mode === 'creating' ? t('presentations.newDeckTitle') : t('presentations.rename')}
            </AppText>
            <TextField
              label={t('presentations.deckTitleLabel')}
              value={titleDraft}
              onChangeText={setTitleDraft}
              autoFocus
              maxLength={120}
              returnKeyType="done"
              onSubmitEditing={() => void (mode === 'creating' ? submitCreate() : submitRename())}
            />
            {actionError ? (
              <AppText variant="small" tone="danger">
                {t(actionError.messageKey)}
              </AppText>
            ) : null}
            <View style={styles.formActions}>
              <Button
                label={t('common.cancel')}
                variant="ghost"
                fullWidth={false}
                onPress={cancelForm}
                style={styles.formButton}
              />
              <Button
                label={mode === 'creating' ? t('presentations.newDeck') : t('common.save')}
                fullWidth={false}
                disabled={!titleDraft.trim()}
                onPress={() => void (mode === 'creating' ? submitCreate() : submitRename())}
                style={styles.formButton}
              />
            </View>
          </Card>
        )}

        {actionError && mode === 'idle' ? (
          <Card style={styles.errorCard}>
            <View style={styles.errorRow}>
              <AppText variant="small" tone="danger" style={styles.errorText}>
                {t(actionError.messageKey)}
              </AppText>
            </View>
          </Card>
        ) : null}

        {list.length === 0 ? (
          <StateView
            kind="empty"
            title={t('presentations.emptyTitle')}
            body={t('presentations.emptyBody')}
          />
        ) : (
          <SectionHeader title={t('presentations.title')} style={styles.section} />
        )}

        {list.map((deck) => (
          <Card
            key={deck.id}
            style={styles.deckCard}
            onPress={() => navigatePush(deckRoute(deck.id))}
            accessibilityLabel={deck.title}>
            <View style={styles.deckHeader}>
              <AppText variant="subheading" numberOfLines={1} style={styles.deckTitle}>
                {deck.title || t('presentations.untitled')}
              </AppText>
              <AppText variant="caption" tone="faint">
                {t('presentations.versionLabel', { version: deck.version })}
              </AppText>
            </View>
            <AppText variant="small" tone="muted">
              {t('presentations.created', { date: formatDate(deck.updated_at) })}
            </AppText>

            <Divider style={styles.deckDivider} />

            <View style={styles.deckActions}>
              <Button
                label={t('presentations.rename')}
                variant="ghost"
                icon="create-outline"
                fullWidth={false}
                onPress={() => startRename(deck)}
                style={styles.deckAction}
              />
              <Button
                label={t('presentations.duplicate')}
                variant="ghost"
                icon="copy-outline"
                fullWidth={false}
                disabled={isBusy(deck)}
                loading={isBusy(deck)}
                onPress={() => void runDuplicate(deck)}
                style={styles.deckAction}
              />
              <Button
                label={t('presentations.delete')}
                variant="ghost"
                icon="trash-outline"
                fullWidth={false}
                disabled={isBusy(deck)}
                onPress={() => runDelete(deck)}
                style={styles.deckAction}
              />
            </View>
          </Card>
        ))}

        <View style={styles.tail} />
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  subtitle: { marginTop: spacing.sm },
  topActions: { marginTop: spacing.lg, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  topActionButton: { flexGrow: 1, flexShrink: 1, minWidth: 112 },
  newButton: { marginTop: spacing.lg },
  formCard: { marginTop: spacing.lg, gap: spacing.md },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm },
  formButton: { minWidth: 120 },
  errorCard: { marginTop: spacing.md, borderColor: 'transparent' },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  errorText: { flex: 1 },
  section: { marginTop: spacing.xxl, marginBottom: spacing.md },
  deckCard: { marginBottom: spacing.md, gap: spacing.xs },
  deckHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  deckTitle: { flex: 1 },
  deckDivider: { marginVertical: spacing.sm },
  deckActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  deckAction: { minWidth: 104 },
  tail: { height: spacing.huge },
});
