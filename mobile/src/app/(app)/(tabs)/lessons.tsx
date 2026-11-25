/**
 * Lessons tab — the learner's generated lessons with instant search filtering.
 *
 * Reads the same `ai_lessons` rows the web library reads, under RLS.
 */

import React, { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import {
  AppHeader,
  AppText,
  Badge,
  Button,
  Card,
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
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';
import { getMyLessons, type AiLesson } from '@/lib/supabase/lessons';

export default function LessonsScreen() {
  const { t, formatDate } = useI18n();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [search, setSearch] = useState('');

  const lessons = useAsyncData(
    () => getMyLessons(userId as string),
    [userId],
    { enabled: Boolean(userId) },
  );

  const filtered = useMemo(() => {
    const items = lessons.data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) =>
      [item.title, item.subject, item.stage].some((field) => field.toLowerCase().includes(q)),
    );
  }, [lessons.data, search]);

  const header = (
    <View style={styles.header}>
      <AppHeader
        title={t('lessons.title')}
        subtitle={t('lessons.subtitle')}
        kicker={t('nav.label')}
      />
      <Button
        label={t('lessons.newLesson')}
        icon="add"
        onPress={() => navigatePush(ROUTES.lessonsNew)}
        style={styles.newButton}
      />
      <TextField
        label={t('common.search')}
        placeholder={t('lessons.searchPlaceholder')}
        value={search}
        onChangeText={setSearch}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <SectionHeader title={t('lessons.yourLibrary')} style={styles.section} />
    </View>
  );

  return (
    <Screen padded={false}>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        refreshControl={
          <RefreshControl
            refreshing={lessons.refreshing}
            onRefresh={lessons.reload}
            tintColor={undefined}
          />
        }
        renderItem={({ item }) => (
          <LessonCard lesson={item} onPress={() => navigatePush(`/lessons/${item.id}`)} />
        )}
        ListEmptyComponent={
          lessons.loading ? (
            <SkeletonList rows={4} />
          ) : lessons.error ? (
            <StateView
              kind="error"
              body={t(lessons.error.messageKey)}
              onRetry={lessons.reload}
            />
          ) : (
            <StateView
              kind="empty"
              title={t('lessons.emptyTitle')}
              body={t('lessons.emptyBody')}
            />
          )
        }
        ListFooterComponent={
          lessons.data && lessons.data.length > 0 ? (
            <AppText variant="caption" tone="faint" style={styles.footer}>
              {t('lessons.updated', { time: formatDate(lessons.data[0]?.updated_at ?? new Date()) })}
            </AppText>
          ) : undefined
        }
      />
    </Screen>
  );
}

function LessonCard({ lesson, onPress }: { lesson: AiLesson; onPress: () => void }) {
  const { t, direction } = useI18n();
  const planned = lesson.blueprint?.length ?? 0;
  const statusTone =
    lesson.status === 'ready' ? 'success' : lesson.status === 'new' ? 'accent' : 'warning';
  const statusLabel =
    lesson.status === 'ready'
      ? t('lessons.statusReady')
      : lesson.status === 'new'
        ? t('lessons.statusPlanned')
        : t('lessons.statusPlanning');

  return (
    <Card onPress={onPress} style={styles.card} accessibilityLabel={lesson.title}>
      <View style={[styles.cardTop, { flexDirection: direction.row }]}>
        <View style={styles.cardBody}>
          <AppText variant="subheading" numberOfLines={2}>
            {lesson.title}
          </AppText>
          <AppText variant="small" tone="muted" numberOfLines={1}>
            {lesson.subject} · {lesson.stage} · {t('common.level')} {lesson.level}
          </AppText>
        </View>
        <Badge label={statusLabel} tone={statusTone} />
      </View>
      <AppText variant="caption" tone="faint">
        {planned > 0
          ? t('lessons.partsPlanned', { count: planned })
          : t('lessons.noBlueprint')}
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.xl, paddingBottom: spacing.giant },
  header: { gap: spacing.md },
  newButton: { marginTop: spacing.xs },
  section: { marginTop: spacing.md },
  card: { gap: spacing.sm, marginBottom: spacing.md },
  cardTop: { alignItems: 'flex-start', gap: spacing.sm },
  cardBody: { flex: 1, gap: spacing.xxs },
  footer: { marginTop: spacing.xl, textAlign: 'center' },
});
