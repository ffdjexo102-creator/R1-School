/**
 * Checkpoints — the deck's version history.
 *
 * The server snapshots the whole document on demand and before every restore,
 * so a checkpoint is a real undo point rather than a local convenience. That
 * also makes restore safe on a phone: if a restore goes wrong, the state it
 * replaced was itself snapshotted first.
 */

import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Button, Card, Divider, SectionHeader, SkeletonList, StateView, TextField } from '@/design/components';
import { spacing } from '@/design/tokens';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { useI18n } from '@/lib/i18n/provider';
import { AppError } from '@/lib/api/errors';

import { createVersion, listVersions, restoreVersion, type DeckDocument } from '../deck-api';

export interface CheckpointsProps {
  deckId: string;
  /** Called with the document the server committed after a restore. */
  onRestored: (document: DeckDocument) => void;
}

export function Checkpoints({ deckId, onRestored }: CheckpointsProps) {
  const { t, formatDate } = useI18n();

  const versions = useAsyncData((signal) => listVersions(deckId, signal), [deckId]);

  const [label, setLabel] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<AppError | null>(null);

  const list = versions.data ?? [];

  const create = useCallback(async () => {
    setError(null);
    setBusyId('create');
    try {
      await createVersion(deckId, label.trim());
      setLabel('');
      versions.reload();
    } catch (thrown) {
      setError(thrown instanceof AppError ? thrown : new AppError('unknown'));
    } finally {
      setBusyId(null);
    }
  }, [deckId, label, versions]);

  const restore = useCallback(
    async (versionId: string) => {
      setError(null);
      setBusyId(versionId);
      try {
        const document = await restoreVersion(deckId, versionId);
        onRestored(document);
        versions.reload();
      } catch (thrown) {
        setError(thrown instanceof AppError ? thrown : new AppError('unknown'));
      } finally {
        setBusyId(null);
      }
    },
    [deckId, onRestored, versions],
  );

  return (
    <View style={styles.root}>
      <SectionHeader title={t('presentations.checkpoints')} style={styles.header} />

      <Card style={styles.createCard}>
        <TextField
          label={t('presentations.checkpointLabel')}
          value={label}
          onChangeText={setLabel}
          maxLength={200}
          returnKeyType="done"
          onSubmitEditing={() => void create()}
        />
        <Button
          label={t('presentations.createCheckpoint')}
          icon="bookmark-outline"
          fullWidth={false}
          loading={busyId === 'create'}
          onPress={() => void create()}
          style={styles.createButton}
        />
      </Card>

      {error ? (
        <AppText variant="small" tone="danger" style={styles.error}>
          {t(error.messageKey)}
        </AppText>
      ) : null}

      {versions.loading ? (
        <SkeletonList rows={2} />
      ) : versions.error && list.length === 0 ? (
        <StateView
          kind={versions.error.kind === 'offline' ? 'offline' : 'error'}
          title={t('presentations.checkpoints')}
          body={t(versions.error.messageKey)}
          onRetry={versions.reload}
        />
      ) : list.length === 0 ? (
        <StateView kind="empty" title={t('presentations.checkpointEmpty')} />
      ) : (
        <Card padded={false}>
          {list.map((version, index) => (
            <View key={version.id}>
              {index > 0 ? <Divider /> : null}
              <View style={styles.row}>
                <View style={styles.rowBody}>
                  <AppText variant="body" numberOfLines={1}>
                    {version.label || t('presentations.checkpoint')}
                  </AppText>
                  <AppText variant="caption" tone="faint">
                    {`${t('presentations.versionLabel', { version: version.version })} · ${formatDate(version.created_at)}`}
                  </AppText>
                </View>
                <Button
                  label={t('presentations.restore')}
                  variant="secondary"
                  fullWidth={false}
                  loading={busyId === version.id}
                  onPress={() => void restore(version.id)}
                  style={styles.restoreButton}
                />
              </View>
            </View>
          ))}
        </Card>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  header: { marginTop: spacing.xxl },
  createCard: { gap: spacing.md },
  createButton: { alignSelf: 'flex-start' },
  error: { marginBottom: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  rowBody: { flex: 1, gap: spacing.xxs },
  restoreButton: { minWidth: 108 },
});
