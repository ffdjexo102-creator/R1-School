/**
 * Simulation Library — offline-capable discovery over all 109 PhET STEM
 * simulations plus handoff links for the specialized desktop WebGL/WASM
 * studios (Circuit Lab, 3D CAD Studio, Physics Destruction Lab).
 */

import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

import {
  AppHeader,
  AppText,
  Badge,
  Button,
  Card,
  ChipRow,
  Icon,
  Screen,
  StateView,
  TextField,
  type ChipOption,
} from '@/design/components';
import { useTheme } from '@/design/theme';
import { hitTarget, spacing } from '@/design/tokens';
import {
  readLabFavorites,
  searchSimulations,
  toggleLabFavorite,
  type LabFilter,
  type LabSimulation,
} from '@/features/lab/catalog';
import { useI18n } from '@/lib/i18n/provider';
import { navigatePush } from '@/lib/routing/navigation';
import { labSimPath } from '@/lib/routing/routes';
import { API_ORIGIN } from '@/lib/supabase/env';

const DISCIPLINE_TONES = {
  physics: 'info',
  chemistry: 'success',
  mathematics: 'accent',
} as const;

export default function LabScreen() {
  const { t, direction } = useI18n();
  const theme = useTheme().theme;

  const [filter, setFilter] = useState<LabFilter>('all');
  const [query, setQuery] = useState('');
  const [favorites, setFavorites] = useState<string[]>([]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void readLabFavorites().then((ids) => {
        if (!cancelled) setFavorites(ids);
      });
      return () => {
        cancelled = true;
      };
    }, []),
  );

  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);

  const filtered = useMemo(
    () => searchSimulations({ query, filter, favoriteIds: favoriteSet }),
    [favoriteSet, filter, query],
  );

  const filterOptions: ChipOption<LabFilter>[] = useMemo(
    () => [
      { value: 'all', label: t('lab.filter.all') },
      { value: 'physics', label: t('lab.filter.physics') },
      { value: 'chemistry', label: t('lab.filter.chemistry') },
      { value: 'mathematics', label: t('lab.filter.mathematics') },
      { value: 'saved', label: t('lab.filter.saved') },
    ],
    [t],
  );

  const onToggleFavorite = useCallback(async (id: string) => {
    const updated = await toggleLabFavorite(id);
    setFavorites(updated);
  }, []);

  const openWebStudio = useCallback((path: string) => {
    if (!API_ORIGIN) return;
    void WebBrowser.openBrowserAsync(`${API_ORIGIN}${path}`).catch(() => undefined);
  }, []);

  const header = (
    <View style={styles.header}>
      <AppHeader
        title={t('nav.lab')}
        subtitle={t('lab.countLabel', { count: filtered.length })}
        kicker={t('nav.label')}
      />
      <View style={[styles.searchRow, { flexDirection: direction.row }]}>
        <TextField
          label={t('common.search')}
          placeholder={t('lab.searchPlaceholder')}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.searchField}
          testID="lab-search-input"
        />
        {query.length > 0 ? (
          <Pressable
            testID="lab-search-clear"
            onPress={() => setQuery('')}
            accessibilityRole="button"
            accessibilityLabel={t('lab.clearSearch')}
            style={({ pressed }) => [
              styles.clearSearchButton,
              {
                backgroundColor: theme.surfaceSunken,
                borderColor: theme.border,
                opacity: pressed ? 0.65 : 1,
              },
            ]}>
            <Icon name="close-circle" size={20} color={theme.textMuted} />
          </Pressable>
        ) : null}
      </View>
      <ChipRow options={filterOptions} value={filter} onChange={setFilter} />
    </View>
  );

  const footer = API_ORIGIN ? (
    <Card style={styles.studioCard}>
      <AppText variant="subheading">{t('lab.specializedTitle')}</AppText>
      <AppText variant="small" tone="muted">
        {t('lab.specializedBody')}
      </AppText>
      <View style={[styles.studioButtons, { flexDirection: direction.row }]}>
        <Button
          label={t('lab.circuits')}
          icon="open-outline"
          variant="secondary"
          fullWidth={false}
          onPress={() => openWebStudio('/lab/circuits')}
        />
        <Button
          label={t('lab.cad')}
          icon="open-outline"
          variant="secondary"
          fullWidth={false}
          onPress={() => openWebStudio('/lab/cad')}
        />
        <Button
          label={t('lab.destruction')}
          icon="open-outline"
          variant="secondary"
          fullWidth={false}
          onPress={() => openWebStudio('/lab/destruction')}
        />
      </View>
    </Card>
  ) : undefined;

  const renderItem = ({ item }: { item: LabSimulation }) => {
    const saved = favoriteSet.has(item.id);
    return (
      <Card padded={false} style={styles.simCard}>
        <View style={[styles.simHead, { flexDirection: direction.row }]}>
          <Pressable
            testID={`lab-sim-card-${item.id}`}
            onPress={() => navigatePush(labSimPath(item.id))}
            accessibilityRole="button"
            accessibilityLabel={item.title}
            style={({ pressed }) => [styles.simCardPress, { opacity: pressed ? 0.85 : 1 }]}>
            <View style={styles.simTitleCol}>
              <AppText variant="subheading" numberOfLines={2}>
                {item.title}
              </AppText>
              <View style={[styles.badgeRow, { flexDirection: direction.row }]}>
                <Badge label={item.discipline} tone={DISCIPLINE_TONES[item.discipline]} />
                {item.subjects.slice(0, 2).map((subject) => (
                  <Badge key={subject} label={subject} tone="neutral" />
                ))}
              </View>
              {item.description ? (
                <AppText variant="small" tone="muted" numberOfLines={2}>
                  {item.description}
                </AppText>
              ) : null}
            </View>
          </Pressable>
          <Pressable
            testID={`lab-sim-fav-${item.id}`}
            onPress={() => void onToggleFavorite(item.id)}
            accessibilityRole="button"
            accessibilityLabel={t('lab.filter.saved')}
            accessibilityState={{ selected: saved }}
            style={({ pressed }) => [styles.starHitTarget, { opacity: pressed ? 0.6 : 1 }]}>
            <Icon
              name={saved ? 'star' : 'star-outline'}
              size={22}
              color={saved ? theme.accent : theme.textMuted}
            />
          </Pressable>
        </View>
      </Card>
    );
  };

  return (
    <Screen padded={false} edges={['bottom', 'left', 'right']}>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        renderItem={renderItem}
        ListEmptyComponent={<StateView kind="empty" />}
        ListFooterComponent={footer}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.xl, paddingBottom: spacing.giant },
  header: { gap: spacing.md, marginBottom: spacing.md },
  searchRow: { alignItems: 'flex-end', gap: spacing.sm },
  searchField: { flex: 1 },
  clearSearchButton: {
    width: hitTarget.comfortable,
    height: hitTarget.comfortable,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  simCard: { marginBottom: spacing.md },
  simHead: { alignItems: 'flex-start', padding: spacing.lg, gap: spacing.sm },
  simCardPress: { flex: 1 },
  simTitleCol: { flex: 1, gap: spacing.xs },
  badgeRow: { flexWrap: 'wrap', gap: spacing.xs },
  starHitTarget: {
    width: hitTarget.min,
    height: hitTarget.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioCard: { marginTop: spacing.lg, gap: spacing.md },
  studioButtons: { flexWrap: 'wrap', gap: spacing.sm },
});
