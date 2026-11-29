/**
 * Presentation Studio — the deck editor route.
 *
 * A thin shell: it fetches the deck through the shared `useAsyncData`
 * primitive, renders the honest non-content states (unconfigured, loading,
 * error, empty), validates the document payload, and mounts the editable
 * surface inside an `ErrorBoundary` keyed by deck id + version.
 */

import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';

import { Button, ErrorBoundary, Screen, SkeletonList, StateView } from '@/design/components';
import { spacing } from '@/design/tokens';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { useI18n } from '@/lib/i18n/provider';
import { IS_API_ORIGIN_CONFIGURED } from '@/lib/supabase/env';
import { navigatePush, navigateReplace } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';

import { fetchDeck, type DeckDocument } from '@/features/presentations/deck-api';
import { DeckEditor } from '@/features/presentations/components/DeckEditor';

function normalizeDocument(raw: unknown, fallbackId: string, fallbackTitle: string): DeckDocument | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Partial<DeckDocument>;
  return {
    schemaVersion: typeof record.schemaVersion === 'number' ? record.schemaVersion : 1,
    id: typeof record.id === 'string' && record.id ? record.id : fallbackId,
    title: typeof record.title === 'string' ? record.title : fallbackTitle,
    ownerId: typeof record.ownerId === 'string' ? record.ownerId : '',
    ...(record.theme && typeof record.theme === 'object' ? { theme: record.theme } : {}),
    slides: Array.isArray(record.slides) ? record.slides : [],
    ...record,
  };
}

export default function DeckEditorScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const deckId = typeof params.id === 'string' ? params.id : '';
  const { t } = useI18n();

  const deck = useAsyncData((signal) => fetchDeck(deckId, signal), [deckId], {
    enabled: Boolean(deckId) && IS_API_ORIGIN_CONFIGURED,
  });

  // Lifted above the keyed editor so selection survives a remount after save.
  const [selectedSlideId, setSelectedSlideId] = useState<string | null>(null);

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

  const normalizedDoc = deck.data
    ? normalizeDocument(deck.data.document, deck.data.id, deck.data.title)
    : null;

  if (!deck.data || !normalizedDoc) {
    return (
      <>
        <Stack.Screen options={{ title: t('presentations.title') }} />
        <Screen scroll>
          <StateView
            kind="empty"
            title={t('presentations.loadDeckError')}
            onRetry={deck.reload}
            action={
              <Button
                label={t('presentations.title')}
                variant="ghost"
                fullWidth={false}
                onPress={() => navigateReplace(ROUTES.presentations)}
                style={styles.backToList}
              />
            }
          />
        </Screen>
      </>
    );
  }

  return (
    <ErrorBoundary
      fallbackTitle={t('presentations.loadDeckError')}
      fallbackBody={t('state.errorBody')}
      retryLabel={t('common.retry')}
      backLabel={t('presentations.title')}
      onReset={deck.reload}
      onBack={() => navigateReplace(ROUTES.presentations)}>
      <Stack.Screen options={{ headerShown: false }} />
      <DeckEditor
        key={deck.data.id}
        deckId={deckId}
        serverDocument={normalizedDoc}
        version={deck.data.version}
        selectedSlideId={selectedSlideId}
        onSelectSlide={setSelectedSlideId}
        onChangedOnServer={deck.reload}
      />
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  backToList: { alignSelf: 'flex-start', marginTop: spacing.md },
});
