/**
 * Presentation Studio — the deck editor route.
 *
 * A thin shell: it fetches the deck through the shared `useAsyncData`
 * primitive, renders the honest non-content states (unconfigured, loading,
 * error, empty), and then mounts the editable surface keyed by the deck's
 * version. The key is the state model — see `DeckEditor` for why.
 */

import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';

import { Button, Screen, SkeletonList, StateView } from '@/design/components';
import { spacing } from '@/design/tokens';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { useI18n } from '@/lib/i18n/provider';
import { IS_API_ORIGIN_CONFIGURED } from '@/lib/supabase/env';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';

import { fetchDeck } from '@/features/presentations/deck-api';
import { DeckEditor } from '@/features/presentations/components/DeckEditor';

export default function DeckEditorScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const deckId = typeof params.id === 'string' ? params.id : '';
  const { t } = useI18n();

  const deck = useAsyncData((signal) => fetchDeck(deckId, signal), [deckId], {
    enabled: Boolean(deckId) && IS_API_ORIGIN_CONFIGURED,
  });

  // Lifted above the keyed editor so selection survives a remount after save.
  const [selectedSlideId, setSelectedSlideId] = useState<string | null>(null);

  // ── Honest non-content states ───────────────────────────────────────────────

  if (!IS_API_ORIGIN_CONFIGURED || !deckId) {
    return (
      <>
        <Stack.Screen options={{ title: t('presentations.title') }} />
        <Screen scroll>
          <StateView
            kind="empty"
            title={t('presentations.loadDeckError')}
            body={`${t('settings.apiOrigin')}: ${t('settings.apiOriginUnset')}`}
          />
        </Screen>
      </>
    );
  }

  if (deck.loading) {
    return (
      <>
        <Stack.Screen options={{ title: t('presentations.title') }} />
        <Screen scroll>
          <SkeletonList rows={3} />
        </Screen>
      </>
    );
  }

  if (deck.error && !deck.data) {
    return (
      <>
        <Stack.Screen options={{ title: t('presentations.title') }} />
        <Screen scroll>
          <StateView
            kind={deck.error.kind === 'offline' ? 'offline' : 'error'}
            title={t('presentations.loadDeckError')}
            body={t(deck.error.messageKey)}
            onRetry={deck.reload}
          />
          <Button
            label={t('presentations.title')}
            variant="ghost"
            fullWidth={false}
            onPress={() => navigatePush(ROUTES.presentations)}
            style={styles.backToList}
          />
        </Screen>
      </>
    );
  }

  if (!deck.data) {
    return (
      <>
        <Stack.Screen options={{ title: t('presentations.title') }} />
        <Screen scroll>
          <StateView kind="empty" title={t('presentations.emptyTitle')} onRetry={deck.reload} />
        </Screen>
      </>
    );
  }

  // ── Editable surface, remounted whenever the server copy changes ────────────

  return (
    <DeckEditor
      key={`${deck.data.id}:${deck.data.version}`}
      deckId={deckId}
      serverDocument={deck.data.document}
      version={deck.data.version}
      selectedSlideId={selectedSlideId}
      onSelectSlide={setSelectedSlideId}
      onChangedOnServer={deck.reload}
    />
  );
}

const styles = StyleSheet.create({
  backToList: { alignSelf: 'flex-start', marginTop: spacing.md },
});
